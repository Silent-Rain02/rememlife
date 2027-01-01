/**
 * dsh-rememlife — DeepSeek Harness 0.3.x plugin face.
 *
 * Exposes three tools on top of the same offline engine used by the CLI:
 *   rememlife_run      extract profile.md / relationships.json / timeline.jsonl / open_questions.md
 *   rememlife_verify   check schema, enums, verbatim quotes, banned wording
 *   rememlife_compare  diff two outputs (e.g. rules baseline vs an external agent run)
 *
 * No network, no model calls, never writes to the diary folder unless out_dir points there.
 */

import path from 'node:path'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { compareOutputs, runLens, verifyOutput } from './core.js'
import { RememLifeService, readState } from './ui-data.js'
import { syncArchiveMemory } from './memory-sync.js'
import { makeDshCaller } from './llm.js'
import { modelAdvisor } from './model-advisor.js'
import { registerBundledSkills } from './bundled-skill.js'
import { createPetLibrary } from './pet-library.js'
import { setDshCaller } from './model-router.js'

export const name = 'dsh-rememlife'
export const inject = ['tools']
export const Config = z.object({})

const REMOTE_PACKAGE = 'dsh-rememlife'
const REMOTE_NAMESPACE = 'rememlife'

/** Strict JSON codecs + descriptor table for the 0.3.x typert remote (same shape as dsh-background-compaction). */
const codec = (label, parse) => ({
  mode: 'strict',
  typeSymbol: `${REMOTE_PACKAGE}#${label}`,
  create: () => ({ parse }),
})
const jsonResult = codec('JsonResult', (value) => value)
const requestCodec = codec('RememLifeRequest', (value) => {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('request must be an object')
  return value
})
const descriptor = (method) => ({
  id: `${REMOTE_PACKAGE}#${REMOTE_NAMESPACE}/${method}`,
  service: REMOTE_NAMESPACE,
  namespace: REMOTE_NAMESPACE,
  method,
  invocation: { kind: 'direct' },
  result: jsonResult,
  parameters: [{ name: 'req', wire: 'req', source: 'json', codec: requestCodec }],
})
const REMOTE_DESCRIPTORS = Object.freeze([
  descriptor('get'),
  descriptor('demoPreview'),
  descriptor('run'),
  descriptor('configure'),
  descriptor('review'),
  descriptor('edit'),
  descriptor('timelineEdit'),
  descriptor('modelGet'),
  descriptor('modelConfigure'),
  descriptor('modelTest'),
  descriptor('modelAdvisor'),
  descriptor('personaGenerate'),
  descriptor('personaSave'),
  descriptor('recallNext'),
  descriptor('recallSave'),
  descriptor('recallPreview'), descriptor('recallStart'), descriptor('recallDrafts'), descriptor('recallReview'),
  descriptor('chatImport'),
  descriptor('chatPage'),
  descriptor('chatSearch'),
  descriptor('chatReading'), descriptor('chatReadingSource'),
  descriptor('sourceRead'),
  descriptor('searchDiary'),
  descriptor('sourceArchive'),
  descriptor('memorySync'),
  descriptor('petList'), descriptor('petImport'), descriptor('petGet'), descriptor('petDelete'), descriptor('petStudio'),
])

function mountRemote(scope, service) {
  scope.provide(REMOTE_NAMESPACE, service)
  scope.typert.register({
    package: REMOTE_PACKAGE,
    face: 'host',
    schemas: [],
    model: { services: [], events: [], objects: [] },
    invocations: REMOTE_DESCRIPTORS,
  })
}

function renderText(_args, value) {
  return [{ type: 'text', text: value }]
}

export function apply(ctx) {
  ctx.tools.register(defineTool({
    name:'rememlife_memory_sync',
    description:'Only when the user explicitly asks to sync/organize their active RememLife archive, update the local derived memory index. Never model calls or original file writes. Returns change counts, not private memory text. No arbitrary input path.',
    parameters:{},
    output:{schema:{type:'string'},render:renderText},
    async execute() {
      const st=readState(), r=syncArchiveMemory(st,{diaryDir:st.diaryDir})
      return r.ok ? JSON.stringify({ok:true,changes:r.changes,partial:r.partial,statement:'本地记忆同步完成；没有返回档案正文。'}) : JSON.stringify({ok:false,message:r.message})
    },
  }))

  ctx.tools.register(defineTool({
    name: 'rememlife_run',
    description:
      'Offline RememLife: read a folder of diary Markdown notes and write an extractive self-portrait (profile.md, tagged 事实/推断/待确认 with verbatim quotes), relationships.json (schema rememlife/v1), timeline.jsonl, open_questions.md and run_meta.md. No model calls, no diagnosis, source files are read-only.',
    parameters: {
      diary_dir: { type: 'string', required: true, description: 'Diary folder (raw/*.md + optional manifest.json)' },
      out_dir: { type: 'string', description: 'Output folder (default <diary_dir>/output-rules)' },
      config: { type: 'string', description: 'Optional rememlife.config.json with confirmed people/edges' },
    },
    output: { schema: { type: 'string' }, render: renderText },
    async execute(args) {
      const diaryDir = path.resolve(String(args.diary_dir || ''))
      const outDir = path.resolve(String(args.out_dir || path.join(diaryDir, 'output-rules')))
      const configPath = args.config ? path.resolve(String(args.config)) : null
      const r = runLens({ diaryDir, outDir, configPath, write: true })
      const lines = [
        `rememlife run ok | out=${outDir}`,
        `notes=${r.notes.length} chars=${r.meta.totalChars} people=${r.people.length} edges=${r.meta.edges} timeline=${r.timeline.length} open_questions=${r.openQuestions.length}`,
        `verify=${r.verify.ok ? 'pass' : 'FAIL'} quotes_checked=${r.verify.stats.quotesChecked || 0} failures=${r.verify.stats.quoteFailures || 0}`,
        `files: profile.md relationships.json timeline.jsonl open_questions.md run_meta.md`,
      ]
      if (!r.verify.ok) lines.push('errors:', ...r.verify.errors.slice(0, 10).map((e) => `  - ${e}`))
      if (r.unconfirmedNames.length) {
        lines.push(`unconfirmed name candidates: ${r.unconfirmedNames.map((c) => c.name).join(', ')} (see open_questions.md)`)
      }
      return lines.join('\n')
    },
  }))

  ctx.tools.register(defineTool({
    name: 'rememlife_verify',
    description:
      'Verify a rememlife output folder against the source diary: required files, schema rememlife/v1, enum values, every quote must exist verbatim in the cited file, and no clinical labels or imperative advice wording.',
    parameters: {
      out_dir: { type: 'string', required: true, description: 'Output folder produced by rememlife_run or an external agent' },
      diary_dir: { type: 'string', required: true, description: 'Source diary folder' },
    },
    output: { schema: { type: 'string' }, render: renderText },
    async execute(args) {
      const report = verifyOutput({ outputDir: path.resolve(String(args.out_dir)), diaryDir: path.resolve(String(args.diary_dir)) })
      const lines = [
        `rememlife verify ${report.ok ? 'PASS' : 'FAIL'} | errors=${report.errors.length} warnings=${report.warnings.length}`,
        `stats: ${JSON.stringify(report.stats)}`,
      ]
      for (const e of report.errors.slice(0, 30)) lines.push(`  x ${e}`)
      for (const w of report.warnings.slice(0, 15)) lines.push(`  ! ${w}`)
      return lines.join('\n')
    },
  }))

  ctx.tools.register(defineTool({
    name: 'rememlife_compare',
    description:
      'Compare two rememlife output folders (A: rules baseline, B: another agent run): file presence, quote integrity, people overlap and relation agreement, timeline type histogram, profile section coverage.',
    parameters: {
      a_dir: { type: 'string', required: true, description: 'Output folder A' },
      b_dir: { type: 'string', required: true, description: 'Output folder B' },
      diary_dir: { type: 'string', description: 'Source diary folder (enables quote verification)' },
    },
    output: { schema: { type: 'string' }, render: renderText },
    async execute(args) {
      const out = compareOutputs({
        aDir: path.resolve(String(args.a_dir)),
        bDir: path.resolve(String(args.b_dir)),
        diaryDir: args.diary_dir ? path.resolve(String(args.diary_dir)) : null,
      })
      return out.markdown
    },
  }))

  for (const [name,description,parameters,call] of [
    ['rememlife_model_inspect','Use on explicit RememLife model setup requests. Read bounded DSH host resources and loopback model catalogs only. No model call, archive access, install, or configuration change.',{},()=>modelAdvisor.inspect()],
    ['rememlife_model_propose','Propose a previously inspected candidate in the RememLife model settings UI. Cannot test, apply, send archive content or save settings.',{candidateKey:{type:'string',required:true,description:'Opaque candidate key from rememlife_model_inspect'}},args=>modelAdvisor.propose(args.candidateKey)],
  ]) ctx.tools.register(defineTool({name,description,parameters,output:{schema:{type:'string'},render:renderText},async execute(args){return JSON.stringify(await call(args))}}))
  if (typeof ctx.inject==='function') ctx.inject(['skills'], registerBundledSkills)

  // Routing defaults to off. Only the per-run, route-bound action can send material.
  setDshCaller(null)
  try {
    ctx.inject(['llm', 'agentDefaultModel'], (scope) => {
      setDshCaller(makeDshCaller(scope))
    })
  } catch { /* Offline-only hosts keep working. */ }

  // Web panel transport (optional: only hosts exposing the typert gateway get the browser surface).
  const service = Object.assign(new RememLifeService(),createPetLibrary())
  // Deliberately register only the in-memory proposal, never the review/save RPC as a model tool.
  ctx.tools.register(defineTool({
    name: 'rememlife_recall_propose',
    description: 'Only when the person requests a RememLife recall summary, stage one editable draft. This does not save to the archive. No history lookup, no filesystem destination.',
    parameters: {
      token:{type:'string',required:true,description:'The exact capability from this recall conversation starter'},
      title:{type:'string',required:true,description:'Short neutral title'},
      events:{type:'string',required:true,description:'What the person recounted, with attribution and uncertain dates preserved, not independently established truth'},
      feelings:{type:'string',description:'Only feelings expressed by the person; leave empty when absent, never infer'}
    },
    output:{schema:{type:'string'},render:renderText},
    async execute(args){return service.recallAgent.propose(args).message}
  }))
  try {
    ctx.inject(['typert'], (scope) => {
      mountRemote(scope, service)
    })
  } catch {
    // Headless host: tools stay available, no browser face.
  }
}

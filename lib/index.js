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
import { RememLifeService, setLlmCaller } from './ui-data.js'
import { getDirectLlm, makeDshCaller } from './llm.js'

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
  descriptor('personaGenerate'),
  descriptor('personaSave'),
  descriptor('recallNext'),
  descriptor('recallSave'),
  descriptor('chatImport'),
  descriptor('sourceArchive'),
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

  // Persona generation: a free OpenAI-compatible model when llm.json is present
  // ($DSH_HOME/rememlife/llm.json, or PARATERA_API_KEY); otherwise the model
  // configured inside dsh (ctx.llm + default model). No caller → rule drafts.
  const direct = getDirectLlm()
  let dshCaller = null
  const refreshLlm = () => {
    if (direct && direct.mode !== 'dsh' && typeof direct.call === 'function') setLlmCaller(direct)
    else setLlmCaller(dshCaller)
  }
  refreshLlm()
  try {
    ctx.inject(['llm', 'agentDefaultModel'], (scope) => {
      try { dshCaller = makeDshCaller(scope) } catch { dshCaller = null }
      refreshLlm()
    })
  } catch {
    // A host without the LLM service still works: personas fall back to rule drafts.
  }

  // Web panel transport (optional: only hosts exposing the typert gateway get the browser surface).
  const service = new RememLifeService()
  try {
    ctx.inject(['typert'], (scope) => {
      mountRemote(scope, service)
    })
  } catch {
    // Headless host: tools stay available, no browser face.
  }
}

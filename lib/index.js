/**
 * dsh-diary-lens — DeepSeek Harness 0.3.x plugin face.
 *
 * Exposes three tools on top of the same offline engine used by the CLI:
 *   diary_lens_run      extract profile.md / relationships.json / timeline.jsonl / open_questions.md
 *   diary_lens_verify   check schema, enums, verbatim quotes, banned wording
 *   diary_lens_compare  diff two outputs (e.g. rules baseline vs an external agent run)
 *
 * No network, no model calls, never writes to the diary folder unless out_dir points there.
 */

import path from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { compareOutputs, runLens, verifyOutput } from './core.js'

export const name = 'dsh-diary-lens'
export const inject = ['tools']

function renderText(_args, value) {
  return [{ type: 'text', text: value }]
}

export function apply(ctx) {
  ctx.tools.register(defineTool({
    name: 'diary_lens_run',
    description:
      'Offline diary lens: read a folder of diary Markdown notes and write an extractive self-portrait (profile.md, tagged 事实/推断/待确认 with verbatim quotes), relationships.json (schema diary-lens/v1), timeline.jsonl, open_questions.md and run_meta.md. No model calls, no diagnosis, source files are read-only.',
    parameters: {
      diary_dir: { type: 'string', required: true, description: 'Diary folder (raw/*.md + optional manifest.json)' },
      out_dir: { type: 'string', description: 'Output folder (default <diary_dir>/output-rules)' },
      config: { type: 'string', description: 'Optional diary-lens.config.json with confirmed people/edges' },
    },
    output: { schema: { type: 'string' }, render: renderText },
    async execute(args) {
      const diaryDir = path.resolve(String(args.diary_dir || ''))
      const outDir = path.resolve(String(args.out_dir || path.join(diaryDir, 'output-rules')))
      const configPath = args.config ? path.resolve(String(args.config)) : null
      const r = runLens({ diaryDir, outDir, configPath, write: true })
      const lines = [
        `diary-lens run ok | out=${outDir}`,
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
    name: 'diary_lens_verify',
    description:
      'Verify a diary-lens output folder against the source diary: required files, schema diary-lens/v1, enum values, every quote must exist verbatim in the cited file, and no clinical labels or imperative advice wording.',
    parameters: {
      out_dir: { type: 'string', required: true, description: 'Output folder produced by diary_lens_run or an external agent' },
      diary_dir: { type: 'string', required: true, description: 'Source diary folder' },
    },
    output: { schema: { type: 'string' }, render: renderText },
    async execute(args) {
      const report = verifyOutput({ outputDir: path.resolve(String(args.out_dir)), diaryDir: path.resolve(String(args.diary_dir)) })
      const lines = [
        `diary-lens verify ${report.ok ? 'PASS' : 'FAIL'} | errors=${report.errors.length} warnings=${report.warnings.length}`,
        `stats: ${JSON.stringify(report.stats)}`,
      ]
      for (const e of report.errors.slice(0, 30)) lines.push(`  x ${e}`)
      for (const w of report.warnings.slice(0, 15)) lines.push(`  ! ${w}`)
      return lines.join('\n')
    },
  }))

  ctx.tools.register(defineTool({
    name: 'diary_lens_compare',
    description:
      'Compare two diary-lens output folders (A: rules baseline, B: another agent run): file presence, quote integrity, people overlap and relation agreement, timeline type histogram, profile section coverage.',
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
}

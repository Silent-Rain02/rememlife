#!/usr/bin/env node
/**
 * diary-lens CLI — works in any agent or shell (zero runtime dependencies).
 *
 *   diary-lens init    --in <diaryDir> [--out <config.json>] [--force]
 *   diary-lens run     --in <diaryDir> [--out <outDir>] [--config <config.json>]
 *   diary-lens verify  --out <outDir> --in <diaryDir> [--json]
 *   diary-lens compare --a <outDirA> --b <outDirB> [--in <diaryDir>] [--out <compare.md>] [--json]
 *
 * Exit codes: 0 ok, 1 verification failed / usage error.
 */

import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { compareOutputs, initConfig, runLens, verifyOutput } from './core.js'
import { ENGINE_VERSION } from './lexicons.js'

const HELP = `diary-lens ${ENGINE_VERSION}

用法:
  diary-lens init    --in <日记目录> [--out <config.json>] [--force]
      扫描日记，生成人物候选配置（diary-lens.config.json），人工确认后供 run 使用。
  diary-lens run     --in <日记目录> [--out <输出目录>] [--config <config.json>]
      离线规则抽取，输出 profile.md / relationships.json / timeline.jsonl /
      open_questions.md / run_meta.md。默认输出到 <日记目录>/output-rules。
  diary-lens verify  --out <输出目录> --in <日记目录> [--json]
      校验结构、枚举、逐字引文、禁用词（命令式措辞 / 临床标签）。
  diary-lens compare --a <输出A> --b <输出B> [--in <日记目录>] [--out <compare.md>] [--json]
      对照两份输出（例如规则版 vs 外部 Agent 版）：人物、时间线、分节、引文完整性。

选项:
  --json     以 JSON 输出结果
  -h, --help 显示本帮助
  --version  显示版本
`

function parseArgs(argv) {
  const flags = {}
  const pos = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '-h' || a === '--help') flags.help = true
    else if (a === '--version') flags.version = true
    else if (a === '--json') flags.json = true
    else if (a === '--force') flags.force = true
    else if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true
      } else {
        flags[key] = next
        i++
      }
    } else pos.push(a)
  }
  return { flags, pos }
}

function fail(msg) {
  console.error(`diary-lens: ${msg}`)
  process.exitCode = 1
}

function main() {
  const argv = process.argv.slice(2)
  const { flags, pos } = parseArgs(argv)
  const cmd = pos[0]

  if (flags.help || !cmd) {
    console.log(HELP)
    return
  }
  if (flags.version) {
    console.log(ENGINE_VERSION)
    return
  }

  if (cmd === 'init') {
    if (!flags.in) return fail('init 需要 --in <日记目录>')
    const diaryDir = path.resolve(flags.in)
    const outPath = path.resolve(flags.out || path.join(diaryDir, 'diary-lens.config.json'))
    if (fs.existsSync(outPath) && !flags.force) return fail(`配置文件已存在：${outPath}（加 --force 覆盖）`)
    const cfg = initConfig(diaryDir)
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8')
    console.log(`已生成候选配置：${outPath}`)
    console.log(`人物候选 ${cfg.people.length} 个：${cfg.people.map((p) => `${p.name}(${p.relation})`).join('、') || '无'}`)
    console.log('请人工确认 relation / aliases / edges 后再运行 run --config。')
    return
  }

  if (cmd === 'run') {
    if (!flags.in) return fail('run 需要 --in <日记目录>')
    const diaryDir = path.resolve(flags.in)
    const outDir = path.resolve(flags.out || path.join(diaryDir, 'output-rules'))
    const configPath = flags.config ? path.resolve(flags.config) : null
    const result = runLens({ diaryDir, outDir, configPath, write: true })
    if (flags.json) {
      console.log(JSON.stringify({ outDir, meta: result.meta, verify: result.verify }, null, 2))
      return
    }
    console.log(`输出目录：${outDir}`)
    console.log(`人物 ${result.people.length} 个 / 边 ${result.meta.edges} 条 / 时间线 ${result.timeline.length} 条 / 待确认 ${result.openQuestions.length} 条`)
    console.log(`校验：${result.verify.ok ? '通过' : '未通过'}（引文核对 ${result.verify.stats.quotesChecked || 0} 条，失败 ${result.verify.stats.quoteFailures || 0}）`)
    for (const e of result.verify.errors.slice(0, 10)) console.log(`  ✗ ${e}`)
    if (result.unconfirmedNames.length) {
      console.log(`提示：还有 ${result.unconfirmedNames.length} 个未确认的姓名候选（${result.unconfirmedNames.map((c) => c.name).join('、')}），见 open_questions.md`)
    }
    return
  }

  if (cmd === 'verify') {
    if (!flags.out) return fail('verify 需要 --out <输出目录>')
    if (!flags.in) return fail('verify 需要 --in <日记目录>')
    const report = verifyOutput({ outputDir: path.resolve(flags.out), diaryDir: path.resolve(flags.in) })
    if (flags.json) {
      console.log(JSON.stringify(report, null, 2))
    } else {
      console.log(`校验：${report.ok ? '通过' : '未通过'}（错误 ${report.errors.length}，警告 ${report.warnings.length}）`)
      console.log(`统计：${JSON.stringify(report.stats)}`)
      for (const e of report.errors) console.log(`  ✗ ${e}`)
      for (const w of report.warnings) console.log(`  ! ${w}`)
    }
    if (!report.ok) process.exitCode = 1
    return
  }

  if (cmd === 'compare') {
    if (!flags.a || !flags.b) return fail('compare 需要 --a 与 --b')
    const out = compareOutputs({
      aDir: path.resolve(flags.a),
      bDir: path.resolve(flags.b),
      diaryDir: flags.in ? path.resolve(flags.in) : null,
    })
    if (flags.out) {
      const p = path.resolve(flags.out)
      fs.mkdirSync(path.dirname(p), { recursive: true })
      fs.writeFileSync(p, out.markdown, 'utf8')
      if (!flags.json) console.log(`对照报告：${p}`)
    }
    if (flags.json) console.log(JSON.stringify(out.metrics, null, 2))
    else if (!flags.out) console.log(out.markdown)
    return
  }

  fail(`未知命令：${cmd}\n\n${HELP}`)
}

main()

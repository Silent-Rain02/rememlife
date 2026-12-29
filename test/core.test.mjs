import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildTimeline, compareOutputs, detectNameCandidates, loadDiary, parseDateFromText, runLens, verifyOutput } from '../lib/core.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(ROOT, 'demo')
const CONFIG = path.join(DEMO, 'rememlife.config.json')

function tmpDir(prefix = 'rememlife-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const f of fs.readdirSync(src)) {
    const s = path.join(src, f)
    const d = path.join(dst, f)
    if (fs.statSync(s).isDirectory()) copyDir(s, d)
    else fs.copyFileSync(s, d)
  }
}

test('parseDateFromText handles the common Chinese diary filename formats', () => {
  assert.equal(parseDateFromText('01_12月25日，圣诞节', 2026).date, '2026-12-25')
  assert.equal(parseDateFromText('03_2026.11.23', 2026).date, '2026-11-23')
  assert.equal(parseDateFromText('15_2026年6月6日 夜', 2026).date, '2026-06-06')
  assert.equal(parseDateFromText('12_20260720', 2026).date, '2026-07-20')
  const month = parseDateFromText('09_2026.08｜终于到达这一步了', 2026)
  assert.equal(month.date, '2026-08-01')
  assert.equal(month.confidence, 'approx')
  assert.equal(parseDateFromText('18_回看考研', 2026), null)
})

test('loadDiary reads demo notes in chronological order with exact dates', () => {
  const loaded = loadDiary(DEMO)
  assert.equal(loaded.notes.length, 4)
  assert.deepEqual(
    loaded.notes.map((n) => n.date),
    ['2026-09-12', '2026-10-05', '2026-11-08', '2026-12-20'],
  )
  assert.ok(loaded.notes.every((n) => n.dateConfidence === 'exact'))
  assert.ok(loaded.notes.every((n) => n.file.startsWith('raw/')))
})

test('undated notes inherit the nearest known date and are marked approx/inferred', () => {
  const dir = tmpDir()
  fs.mkdirSync(path.join(dir, 'raw'))
  fs.writeFileSync(path.join(dir, 'raw', '01_2026.09.01.md'), '# 2026.09.01\n\n今天去实验室整理数据，晚上跑了步。\n')
  fs.writeFileSync(path.join(dir, 'raw', '02_随记.md'), '# 随记\n\n没有写日期的一篇，只是随手记下今天的一点想法。\n')
  const loaded = loadDiary(dir)
  const second = loaded.notes.find((n) => n.basename === '02_随记.md')
  assert.equal(second.date, '2026-09-01')
  assert.equal(second.dateConfidence, 'approx')
  assert.equal(second.dateSource, 'inferred')
})

test('detectNameCandidates finds the fictional name and drops stopwords', () => {
  const text = loadDiary(DEMO).notes.map((n) => n.raw).join('\n')
  const names = detectNameCandidates(text, { limit: 5 }).map((c) => c.name)
  assert.ok(names.includes('林夏'), `expected 林夏 in ${JSON.stringify(names)}`)
  assert.ok(!names.includes('后来'))
  assert.ok(!names.includes('时候'))
})

test('runLens writes five files that pass verification', () => {
  const out = tmpDir()
  const r = runLens({ diaryDir: DEMO, outDir: out, configPath: CONFIG, write: true })
  assert.equal(r.verify.ok, true, JSON.stringify(r.verify.errors, null, 2))
  assert.equal(r.verify.stats.quoteFailures || 0, 0)
  assert.equal(r.people.length, 5)
  assert.ok(r.timeline.length >= 3)
  for (const t of r.timeline) {
    assert.ok(['move', 'milestone', 'conflict', 'decision', 'relationship', 'other'].includes(t.type), `major type expected, got ${t.type}`)
    assert.equal(t.major, true)
    assert.ok(t.title && t.title.length <= 20)
    assert.match(t.period, /^(\d{4}-\d{2}(?:\.\.\d{4}-\d{2})?)?$/)
    assert.ok(t.summary && t.summary.length <= 90)
  }
  const fight = r.timeline.find((t) => t.type === 'conflict')
  assert.ok(fight && /林夏/.test(fight.title))
  assert.match(fight.why || '', /周末安排/)
  assert.ok(r.timeline.some((t) => t.type === 'milestone'))
  for (const f of ['profile.md', 'relationships.json', 'timeline.jsonl', 'open_questions.md', 'run_meta.md']) {
    assert.ok(fs.existsSync(path.join(out, f)), `missing ${f}`)
  }
  const rel = JSON.parse(fs.readFileSync(path.join(out, 'relationships.json'), 'utf8'))
  assert.equal(rel.schema, 'rememlife/v1')
  assert.ok(rel.people.every((p) => p.evidence.length >= 1))
  assert.ok(rel.edges.some((e) => e.source === 'user' && e.type === 'partner'))
  const lines = fs.readFileSync(path.join(out, 'timeline.jsonl'), 'utf8').trim().split('\n')
  assert.ok(lines.every((l) => JSON.parse(l).date.match(/^\d{4}-\d{2}-\d{2}$/)))
  const profile = fs.readFileSync(path.join(out, 'profile.md'), 'utf8')
  assert.equal((profile.match(/^## \d+\. /gm) || []).length, 10)
  assert.ok(profile.includes('【推断】'))
  const oq = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.ok(oq.stats.openQuestions >= 8)
})

test('verifyOutput rejects a fabricated quote, a clinical label and an imperative phrase', () => {
  const out = tmpDir()
  runLens({ diaryDir: DEMO, outDir: out, configPath: CONFIG, write: true })
  const profilePath = path.join(out, 'profile.md')
  const original = fs.readFileSync(profilePath, 'utf8')

  fs.writeFileSync(profilePath, original.replace(/—「([^」]+)」— `raw\/04/, '—「这句话原文里绝对没有」— `raw/04'))
  let report = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.equal(report.ok, false)
  assert.ok(report.errors.some((e) => e.includes('未在原文逐字找到')))

  fs.writeFileSync(profilePath, original + '\n- 【推断】你患有抑郁症，你应该马上调整。\n')
  report = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.equal(report.ok, false)
  assert.ok(report.errors.some((e) => e.includes('临床标签')))
  assert.ok(report.errors.some((e) => e.includes('命令式')))

  fs.writeFileSync(profilePath, original)
})

test('verifyOutput rejects an invalid enum and schema mismatch', () => {
  const out = tmpDir()
  runLens({ diaryDir: DEMO, outDir: out, configPath: CONFIG, write: true })
  const relPath = path.join(out, 'relationships.json')
  const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'))
  rel.schema = 'something/v9'
  rel.people[0].relation = 'soulmate'
  fs.writeFileSync(relPath, JSON.stringify(rel))
  const tlPath = path.join(out, 'timeline.jsonl')
  const first = JSON.parse(fs.readFileSync(tlPath, 'utf8').split('\n')[0])
  first.type = 'epiphany'
  first.date_confidence = 'guess'
  fs.writeFileSync(tlPath, JSON.stringify(first) + '\n')
  const report = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.equal(report.ok, false)
  assert.ok(report.errors.some((e) => e.includes('schema')))
  assert.ok(report.errors.some((e) => e.includes('relation 非法')))
  assert.ok(report.errors.some((e) => e.includes('type 非法')))
  assert.ok(report.errors.some((e) => e.includes('date_confidence 非法')))
})

test('compareOutputs reports overlap, relation agreement and quote integrity', () => {
  const a = tmpDir()
  const b = tmpDir()
  runLens({ diaryDir: DEMO, outDir: a, configPath: CONFIG, write: true })
  copyDir(a, b)

  const relPath = path.join(b, 'relationships.json')
  const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'))
  const mentor = rel.people.find((p) => p.name === '导师')
  mentor.name = '陌生人'
  mentor.aliases = ['陌生人']
  const partner = rel.people.find((p) => p.name === '林夏')
  partner.relation = 'friend'
  fs.writeFileSync(relPath, JSON.stringify(rel, null, 2))

  const out = compareOutputs({ aDir: a, bDir: b, diaryDir: DEMO })
  const m = out.metrics
  assert.equal(m.verify.a.ok, true)
  assert.equal(m.verify.b.ok, true)
  assert.equal(m.people.matched.length, 4)
  assert.deepEqual(m.people.aOnly, ['导师'])
  assert.deepEqual(m.people.bOnly, ['陌生人'])
  const lm = m.people.matched.find((x) => x.a === '林夏')
  assert.equal(lm.relationAgree, false)
  assert.ok(out.markdown.includes('关系不一致'))
  assert.equal(m.quoteIntegrity.aFailed, 0)
})

test('kinship aliases preceded by 她/他 are not attributed to the user\'s relative', () => {
  const dir = tmpDir()
  fs.mkdirSync(path.join(dir, 'raw'))
  fs.writeFileSync(
    path.join(dir, 'raw', '01_2026.12.01.md'),
    '# 2026.12.01\n\n她妈妈昨天来了一趟，我妈妈今天打电话说周末包饺子。\n',
  )
  const cfg = path.join(dir, 'cfg.json')
  fs.writeFileSync(cfg, JSON.stringify({
    schema: 'rememlife-config/v1',
    defaultYear: 2026,
    people: [{ name: '妈妈', aliases: ['妈妈'], relation: 'family' }],
  }))
  const r = runLens({ diaryDir: dir, outDir: path.join(dir, 'out'), configPath: cfg, write: true })
  assert.equal(r.people.length, 1)
  assert.match(r.people[0].summary, /提及 1 次/)
})

test('verifyOutput accepts null dates as "unknown" and heading-numbered open questions', () => {
  const out = tmpDir()
  runLens({ diaryDir: DEMO, outDir: out, configPath: CONFIG, write: true })

  const relPath = path.join(out, 'relationships.json')
  const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'))
  rel.people[0].first_seen = null
  rel.people[0].last_seen = null
  fs.writeFileSync(relPath, JSON.stringify(rel))
  let report = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.equal(report.ok, true, JSON.stringify(report.errors))
  assert.ok(report.warnings.some((w) => w.includes('日期不可考')))

  rel.people[0].first_seen = '2026/09/12'
  fs.writeFileSync(relPath, JSON.stringify(rel))
  report = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.equal(report.ok, false)
  assert.ok(report.errors.some((e) => e.includes('first_seen 非法')))

  rel.people[0].first_seen = '2026-09-12'
  rel.people[0].last_seen = '2026-12-20'
  fs.writeFileSync(relPath, JSON.stringify(rel))

  const oqPath = path.join(out, 'open_questions.md')
  const headingQuestions = [
    '# 不确定与待确认', '',
    ...Array.from({ length: 8 }, (_, i) =>
      i === 0
        ? '## 01. 这一天到底发生了什么？\n\n可确认 —「今天是冬至，实验室的人难得凑齐」— `raw/01_2026.12.20｜冬至.md`\n'
        : `## 0${i + 1}. 第 ${i + 1} 个待确认问题？\n\n可确认：无需引文。\n`,
    ),
  ].join('\n')
  fs.writeFileSync(oqPath, headingQuestions)
  report = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.equal(report.stats.openQuestions, 8)
  assert.equal(report.ok, true, JSON.stringify(report.errors))

  fs.writeFileSync(oqPath, headingQuestions.replace('今天是冬至', '这句话原文里绝对没有'))
  report = verifyOutput({ outputDir: out, diaryDir: DEMO })
  assert.equal(report.ok, false)
  assert.ok(report.errors.some((e) => e.includes('open_questions.md 引用未在')))
})

test('compareOutputs does not merge names by substring, but lists them as hints', () => {
  const a = tmpDir()
  const b = tmpDir()
  runLens({ diaryDir: DEMO, outDir: a, configPath: CONFIG, write: true })
  copyDir(a, b)
  const relPath = path.join(b, 'relationships.json')
  const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'))
  const person = rel.people.find((p) => p.name === '林夏')
  person.name = '林夏的朋友'
  person.aliases = ['林夏的朋友']
  fs.writeFileSync(relPath, JSON.stringify(rel, null, 2))
  const m = compareOutputs({ aDir: a, bDir: b, diaryDir: DEMO }).metrics
  assert.ok(!m.people.matched.some((x) => x.a === '林夏'))
  assert.ok(m.people.bOnly.includes('林夏的朋友'))
  assert.deepEqual(m.people.containmentHints, [['林夏', '林夏的朋友']])
})

test('CLI verify exits 0 for a fresh run and 1 for a tampered output folder', () => {
  const out = tmpDir()
  const cli = path.join(ROOT, 'lib', 'cli.js')
  execFileSync(process.execPath, [cli, 'run', '--in', DEMO, '--out', out, '--config', CONFIG], { encoding: 'utf8' })
  const okOut = execFileSync(process.execPath, [cli, 'verify', '--in', DEMO, '--out', out], { encoding: 'utf8' })
  assert.match(okOut, /校验：通过/)
  fs.writeFileSync(path.join(out, 'timeline.jsonl'), '{"date":"2026-09-12","type":"nonsense"}\n')
  let failed = false
  try {
    execFileSync(process.execPath, [cli, 'verify', '--in', DEMO, '--out', out], { encoding: 'utf8', stdio: 'pipe' })
  } catch (e) {
    failed = e.status === 1
  }
  assert.equal(failed, true)
})


test('buildTimeline keeps only major events: move with period span, conflict reason, no emotion/routine', () => {
  const dir = tmpDir()
  fs.mkdirSync(path.join(dir, 'raw'))
  fs.writeFileSync(
    path.join(dir, 'raw', '01_2026.06.10.md'),
    '# 2026.06.10\n\n六月中旬我从深圳搬到了北京，住进了新租的房子。\n\n6月到8月，我们因为钱的事吵了很多次，后来和好了。\n\n今天有点难过，晚上一个人去跑步，跑了三公里。\n\n我意识到自己总是把事情拖到最后一刻。\n',
  )
  fs.writeFileSync(path.join(dir, 'raw', '02_随记.md'), '# 随记\n\n后来我被录取了，去了北京读研。\n')
  const loaded = loadDiary(dir)
  const timeline = buildTimeline(loaded.notes, [])
  assert.ok(!timeline.some((t) => ['emotion', 'routine', 'reflection', 'event'].includes(t.type)))
  const move = timeline.find((t) => t.type === 'move')
  assert.ok(move, 'move event expected')
  assert.match(move.title, /深圳/)
  assert.match(move.title, /北京/)
  const fight = timeline.find((t) => t.type === 'conflict')
  assert.ok(fight, 'conflict expected')
  assert.equal(fight.period, '2026-06..2026-08')
  assert.match(fight.why, /钱/)
  assert.match(fight.summary, /后来和好了/)
  const undated = timeline.find((t) => t.undated)
  assert.ok(undated, 'undated retrospective expected')
  assert.equal(undated.period, '')
  assert.equal(undated.type, 'milestone')
})

test('relationship dynamics carry concrete evidence instead of mention counts', () => {
  const dir = tmpDir('rememlife-dyn-')
  try {
    copyDir(DEMO, dir)
    const r = runLens({ diaryDir: dir, outDir: path.join(dir, 'output-rules'), configPath: CONFIG, write: false })
    const rel = JSON.parse(r.files['relationships.json'])
    assert.ok(rel.edges.length)
    for (const e of rel.edges) {
      assert.doesNotMatch(e.dynamic, /提及\s*\d+\s*次|覆盖\s*\d+\s*篇|文中同时出现/)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runLens } from '../lib/core.js'
import { fmtChatTime, parseChat } from '../lib/chat.js'
import { buildSnapshot, importChat, saveState } from '../lib/ui-data.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(ROOT, 'demo')

function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rememlife-chat-'))
  const home = path.join(tmp, 'dsh-home')
  const diary = path.join(tmp, 'diary')
  fs.mkdirSync(home, { recursive: true })
  fs.cpSync(DEMO, diary, { recursive: true })
  process.env.DSH_HOME = home
  const outDir = path.join(diary, 'output-rules')
  const configPath = path.join(diary, 'rememlife.config.json')
  runLens({ diaryDir: diary, outDir, configPath, write: true })
  saveState({ diaryDir: diary, outDir, configPath })
  return { tmp, home, diary, outDir }
}

test('txt chat: time+speaker header with following lines, inline colon, speaker-first', () => {
  const txt = [
    '2023-05-01 12:30:22 张三',
    '今天天气不错',
    '2023-05-01 12:31:05 李四: 要不要去吃面',
    '张三 2023-05-01 12:32:00',
    '好啊',
    '2023-05-01 12:33:00 王五：收到',
  ].join('\n')
  const r = parseChat(txt)
  assert.equal(r.ok, true)
  assert.equal(r.format, 'txt')
  assert.equal(r.messages.length, 4)
  assert.deepEqual(r.messages[0], { time: '2023-05-01 12:30', speaker: '张三', text: '今天天气不错' })
  assert.equal(r.messages[1].speaker, '李四')
  assert.equal(r.messages[1].text, '要不要去吃面')
  assert.equal(r.messages[2].speaker, '张三')
  assert.equal(r.messages[2].text, '好啊')
  assert.equal(r.messages[3].speaker, '王五')
  assert.equal(r.messages[3].text, '收到')
  assert.equal(r.range.start, '2023-05-01')
  assert.equal(r.speakers[0].name, '张三')
  assert.equal(r.speakers[0].count, 2)
})

test('csv and json chat exports normalise to the same shape', () => {
  const csv = 'time,speaker,text\n2023-05-01 12:30:00,张三,"你好, 在吗"\n2023-05-01 12:31:00,李四,在的\n'
  const c = parseChat(csv)
  assert.equal(c.ok, true)
  assert.equal(c.format, 'csv')
  assert.equal(c.messages.length, 2)
  assert.equal(c.messages[0].text, '你好, 在吗')
  assert.equal(c.messages[1].speaker, '李四')

  const wechatCsv = '"CreateTime","StrTalker","StrContent"\n"1682915400","张三","晚点聊"\n'
  const w = parseChat(wechatCsv)
  assert.equal(w.ok, true)
  assert.equal(w.messages.length, 1)
  assert.equal(w.messages[0].speaker, '张三')
  assert.equal(w.messages[0].text, '晚点聊')
  assert.match(w.messages[0].time, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)

  const json = JSON.stringify([
    { time: '2023-05-01 12:30', sender: '张三', content: '在吗' },
    { timestamp: 1682915400000, from: { name: '李四' }, message: '在的' },
  ])
  const j = parseChat(json)
  assert.equal(j.ok, true)
  assert.equal(j.format, 'json')
  assert.equal(j.messages.length, 2)
  assert.equal(j.messages[1].speaker, '李四')
  assert.equal(j.messages[1].text, '在的')

  assert.equal(parseChat('').ok, false)
  assert.equal(parseChat('{bad json').ok, false)
  assert.equal(parseChat('[{"foo":1}]').ok, false)
  assert.equal(fmtChatTime('2023/5/1 9:05'), '2023-05-01 09:05')
})

test('chatImport writes chat/ notes, enters the lens, and reports matched people', () => {
  const { diary } = setup()
  const before = buildSnapshot()
  const notesBefore = before.stats.notes
  const known = before.people[0].name

  const txt = [
    `2026-10-01 20:00:00 ${known}`,
    '周末出来吃个饭吗？',
    '2026-10-01 20:02:00 我',
    '好啊，老地方',
    `2026-10-02 09:00:00 ${known}: 那就周六见`,
  ].join('\n')
  const r = importChat({ text: txt, fileName: '十月聊天.txt' })
  assert.equal(r.ok, true)
  assert.match(r.file, /^chat\/2026-10-02-.+\.md$/)
  const text = fs.readFileSync(path.join(diary, r.file), 'utf8')
  assert.match(text, /source: chat/)
  assert.match(text, /messages: 3/)
  assert.match(text, /2026-10-01 20:00 .*：周末出来吃个饭吗？/)
  assert.equal(r.count, 3)
  assert.ok(r.matchedPeople.includes(known))
  assert.ok(r.snapshot.sources.some((s) => s.file === r.file && s.kind === 'chat'))
  assert.ok(r.snapshot.stats.notes >= notesBefore + 1)
  assert.equal(r.snapshot.verify.ok, true)

  // Re-run keeps the imported note and the snapshot source.
  runLens({ diaryDir: diary, outDir: path.join(diary, 'output-rules'), configPath: path.join(diary, 'rememlife.config.json') })
  const again = buildSnapshot()
  assert.ok(again.sources.some((s) => s.file === r.file))
  assert.ok(fs.existsSync(path.join(diary, r.file)))

  // Garbage input is rejected without writing anything.
  const bad = importChat({ text: '   ' })
  assert.equal(bad.ok, false)
  const bad2 = importChat({ text: '随便写点没有结构的文字\n第二行' })
  assert.equal(bad2.ok, false)
})

test('chat can be imported from a local path and from an uploaded file name only', () => {
  const { diary, tmp } = setup()
  const file = path.join(tmp, '导出聊天.txt')
  fs.writeFileSync(file, '张三 2026-01-02 08:00\n早安\n', 'utf8')
  const r = importChat({ path: file })
  assert.equal(r.ok, true)
  assert.match(r.file, /^chat\/2026-01-02-/)
  assert.equal(r.count, 1)
  assert.equal(r.speakers[0].name, '张三')
  const missing = importChat({ path: path.join(tmp, 'nope.txt') })
  assert.equal(missing.ok, false)
})

test('WeChat desktop export headers and non-text placeholders are ignored', () => {
  const sample = [
    '会话：小满💨',
    '聊天对象：小满💨',
    '导出时间：2026-12-29 10:00:00',
    '====================',
    '[2026-12-18 09:10:00] 我：今天去超市了',
    '[2026-12-18 09:11:00] 我：[图片]',
    '[2026-12-18 09:12:00] 小满💨：好，我晚点过去',
    '[2026-12-18 09:13:00] 小满💨：你撤回了一条消息',
    '[2026-12-18 09:14:00] 小满💨：gh_abc123@app：复制并打开拼多多口令',
  ].join('\n')
  const r = parseChat(sample)
  assert.equal(r.ok, true)
  assert.equal(r.messages.length, 2)
  assert.equal(r.messages[0].text, '今天去超市了')
  assert.equal(r.messages[1].text, '好，我晚点过去')
})

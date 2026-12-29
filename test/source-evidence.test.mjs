import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { writeChatNote } from '../lib/chat.js'
import { writeRecallNote } from '../lib/recall.js'
import { runLens } from '../lib/core.js'

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rememlife-perspective-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'raw'))
  function analyze(config = {}) {
    const r = runLens({ diaryDir: dir, outDir: path.join(dir,'out'), config })
    const events = r.files['timeline.jsonl'].split('\n').filter(Boolean).map(JSON.parse)
    assert.equal(r.verify.ok, true, JSON.stringify(r.verify.errors))
    return { events, profile: r.files['profile.md'] }
  }
  function chat(text) {
    const r = writeChatNote(dir,{text})
    assert.equal(r.ok,true,r.message)
    return r
  }
  function recall(q, a) {
    const r = writeRecallNote(dir,{topicId:'custom', date:'2026-12-25', answers:[{q,a}]})
    assert.equal(r.ok,true,r.message)
    return r
  }
  return {dir,analyze,chat,recall}
}

test('cross-year chat: another speaker’s offer is not mine; original unchanged', t=>{
  const {chat,analyze}=setup(t)
  const r=chat('2025-03-10 08:05 林夏：我今天收到了春风公司的offer。\n2026-11-11 09:15 我：替你高兴呀，你后来喜欢那里吗？')
  const before=fs.readFileSync(r.abs)
  assert.deepEqual(analyze().events,[])
  assert.deepEqual(fs.readFileSync(r.abs),before)
})
test('cross-year chat: my completed event belongs to the date of my message', t=>{
  const {chat,analyze}=setup(t)
  chat('2025-03-10 08:05 我：我今天收到了春风公司的offer。\n2026-11-11 09:15 林夏：替你高兴呀，你后来喜欢那里吗？')
  const {events}=analyze()
  assert.equal(events.length,1)
  assert.equal(events[0].date,'2025-03-10')
  assert.equal(events[0].date_confidence,'exact')
  assert.match(events[0].evidence[0].quote,/我今天收到了春风公司的offer/)
})
test('unknown speakers stay out unless explicitly identified; date-less speech is undated', t=>{
  const {chat,analyze}=setup(t)
  chat('梧桐：我今天收到了春风公司的offer。')
  assert.deepEqual(analyze().events,[])
  const {events}=analyze({selfChatSpeakers:['梧桐']})
  assert.equal(events.length,1)
  assert.equal(events[0].date_confidence,'approx')
  assert.equal(events[0].undated,true)
})
test('interview question not assertion; positive answer produces an undated memory', t=>{
  const {recall,analyze}=setup(t)
  recall('刚收到远河公司的offer了吗？','还不知道。')
  assert.deepEqual(analyze().events,[])
  recall('后来发生了什么？','当时我拿到了海舟公司的offer。')
  const {events}=analyze()
  assert.equal(events.length,1)
  assert.equal(events[0].undated,true)
  assert.equal(events[0].date_confidence,'approx')
  assert.match(events[0].evidence[0].quote,/当时我拿到了海舟公司的offer/)
})
test('questions, prospective plans, negated results and other people’s achievements are not my completed events', t=>{
  const {chat,recall,analyze}=setup(t)
  chat([
    '2026-12-25 08:00 我：我拿到远河公司的offer了吗？',
    '2026-12-25 08:01 我：我希望下个月搬到北京住。',
    '2026-12-25 08:02 我：我还没收到远河公司的offer。',
    '2026-12-25 08:03 我：林夏已经收到了远河公司的offer。',
    '2026-12-25 08:04 我：我朋友林夏收到了远河公司的offer。',
    '2026-12-25 08:05 我：我的妈妈收到了远河公司的offer。',
  ].join('\n'))
  recall('当年离开前有什么想法？','我计划先搬到杭州住。')
  assert.deepEqual(analyze().events,[])
})
test('own conflict never borrows another speaker’s reason or reconciliation', t=>{
  const {chat,analyze}=setup(t)
  chat('2026-12-25 08:00 我：我和林夏昨天吵了一架。\n2026-12-25 08:01 周禾：因为我的预算没说清。后来我们和好了。')
  const {events}=analyze({people:[{name:'林夏',aliases:['林夏'],relation:'friend'}]})
  const c=events.find(x=>x.type==='conflict')
  assert.ok(c)
  assert.equal(c.why,undefined)
  assert.doesNotMatch(c.summary,/和好/)
})
test('self profile does not use interview questions or others’ emotional self-reports as own quotes', t=>{
  const {chat,recall,analyze}=setup(t)
  chat('2026-12-25 08:00 林夏：每次遇到压力我都会因为独自加班而害怕孤独。\n2026-12-25 08:01 我：谢谢你告诉我这些。')
  recall('你是不是因为独自加班而非常焦虑？','我不能确定。')
  const {profile}=analyze()
  assert.doesNotMatch(profile,/每次遇到压力我都会|你是不是因为独自加班/)
})

test('multiline serialized chat: indented fake speaker headers keep the original speaker', t=>{
  const {chat,analyze}=setup(t)
  const r=chat(JSON.stringify([
    {time:'2025-03-10 08:05',speaker:'林夏',text:'给你发个例句：\n我：我今天收到了春风公司的offer。\n2025-05-05 12:00 我：我正式入职了。'},
    {time:'2026-11-11 09:15',speaker:'我',text:'明白了，谢谢你。'},
  ]))
  const before=fs.readFileSync(r.abs)
  assert.match(before.toString(),/    我：我今天收到了春风公司的offer/)
  assert.deepEqual(analyze().events,[])
  assert.deepEqual(fs.readFileSync(r.abs),before)
})
test('multiline serialized chat: my continuation keeps message date and verbatim evidence', t=>{
  const {chat,analyze}=setup(t)
  const r=chat(JSON.stringify([
    {time:'2025-03-10 08:05',speaker:'我',text:'还有一件事情要记下。\n我今天收到了春风公司的offer。'},
    {time:'2026-11-11 09:15',speaker:'林夏',text:'祝贺你呀。'}
  ]))
  const before=fs.readFileSync(r.abs)
  assert.match(before.toString(),/    我今天收到了春风公司的offer/)
  const {events}=analyze()
  assert.equal(events.length,1)
  assert.equal(events[0].date,'2025-03-10')
  assert.equal(events[0].date_confidence,'exact')
  assert.match(events[0].evidence[0].quote,/我今天收到了春风公司的offer/)
  assert.deepEqual(fs.readFileSync(r.abs),before)
})
test('conditional or tentative chat lines are not promoted into completed events', t=>{
  const {chat,analyze}=setup(t)
  chat(JSON.stringify([
    {time:'2026-04-23 08:05',speaker:'我',text:'拿到 offer 再说。'},
    {time:'2026-04-23 08:06',speaker:'我',text:'我先去吵架了。'}
  ]))
  assert.deepEqual(analyze().events,[])
})

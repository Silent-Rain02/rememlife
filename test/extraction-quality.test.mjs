import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildRelationships, buildTimeline, findPeopleInText, runLens } from '../lib/core.js'
import { fileURLToPath } from 'node:url'

const people = ['林夏', '周予安'].map(name => ({ id: name, name, aliases: [name] }))
const note = (body, date = '2026-01-01', file = 'raw/test.md') =>
  ({ body, raw: body, date, file, index: 1, dateConfidence: 'exact', dateSource: 'full' })
const extract = text => buildTimeline([note(text)], people)

test('demo: separate the day of writing, cause and follow-up from the event itself', () => {
  const r = runLens({
    diaryDir: fileURLToPath(new URL('../demo/', import.meta.url)),
    configPath: fileURLToPath(new URL('../demo/rememlife.config.json', import.meta.url)),
    write: false,
  })
  const conflict = r.timeline.find(t => t.type === 'conflict')
  assert.equal(conflict.date, '2026-11-07')
  assert.equal(conflict.evidence.length, 3)
  assert.ok(conflict.evidence.some(e => e.quote.includes(conflict.why)))
  assert.ok(conflict.evidence.some(e => e.quote.includes('和好')))
  assert.ok(!r.timeline.some(t => t.title.includes('答辩')))
  assert.equal(r.timeline.find(t => t.title === '投递实习申请').date_confidence, 'approx')
})

test('event time handles year boundaries, leap days and unknown dates', () => {
  const [conflict] = extract('昨天我和林夏吵架了。')
  assert.equal(conflict.date, '2025-12-31')
  assert.equal(conflict.period, '2025-12')
  const [leap] = buildTimeline([note('昨晚和林夏吵架了。', '2024-03-01')], people)
  assert.equal(leap.date, '2024-02-29')
  const [unknown] = buildTimeline([{ ...note('昨天我和林夏吵架了。'), dateSource: 'inferred' }], people)
  assert.equal(unknown.undated, true)
  assert.equal(unknown.period, '')
  assert.equal(extract('2023年8月2日我和林夏吵架了。')[0].date, '2023-08-02')
})

test('hypothetical, negated, third-party and competition-only claims stay off the timeline', () => {
  for (const text of ['我还没有拿到 offer。', '如果我顺利毕业了，就出去旅行。', '论文尚未被接收。',
    '林夏和周予安吵架了。', '我参加了这场比赛。', '周予安说上次答辩通过还没请客。']) {
    assert.deepEqual(extract(text), [], text)
  }
  const [t] = extract('我和林夏吵架了。周予安和朋友和好了。')
  assert.doesNotMatch(t.summary, /和好/)
  assert.deepEqual(t.people, ['林夏'])
})

test('chat time follows the speaker’s line and recall answers require explicit confirmation', () => {
  const chat = note('2025-02-01 12:30 林夏：我正式入职了。\n2025-03-01 10:05 我：昨天我终于毕业了。', '2026-01-01', 'chat/test.md')
  const recall = note('**问：哪天开学了？**\n答：我今天正式入职了。', '2026-01-01', 'interviews/test.md')
  const events = buildTimeline([chat, recall], people)
  assert.equal(events.length, 1)
  assert.equal(events[0].date, '2025-02-28')
  assert.equal(events[0].period, '2025-02')
  assert.deepEqual(buildTimeline([note('小明：我正式入职了。', undefined, 'chat/test.md')], people), [])
})

test('distinct school years remain separate, while repeated nearby mentions merge', () => {
  const notes = ['2025-09-01', '2025-09-02', '2026-09-01'].map(d => note('今天又开学了。', d, 'raw/' + d + '.md'))
  assert.equal(buildTimeline(notes, people).length, 2)
})

test('aliases resolve once, including names inside longer names and English words', () => {
  const names = ['林夏', '林夏雨', 'Ann'].map(name => ({ name, aliases: [name], id: name }))
  assert.deepEqual(findPeopleInText('林夏雨和Anna去散步了。', names), ['林夏雨'])
  const result = buildRelationships([note('今天我和林夏雨见了一面。')], { people: names })
  assert.deepEqual(result.relationships.people.map(p => p.name), ['林夏雨'])
})

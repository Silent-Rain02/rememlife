import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTimeline } from '../lib/core.js'

// Invented diary passages; never use an owner's diary as a test fixture.
const note = (body, day = '2026-06-02', name = 'entry') => ({
  body, raw: body, date: day, file: 'raw/' + name + '.md',
  dateConfidence: 'exact', dateSource: 'full', index: 1, order: 1
})
const timeline = body => buildTimeline([note(body)], [])
const titles = body => timeline(body).map(x => x.title)

test('dream scene does not make milestones, including the following sentence', () => {
  assert.deepEqual(titles('昨晚我做了一个很长的梦。我们沿着河岸走进校园，一起考上了本科。醒来以后，我今天正式入职了。'), ['入职'])
})
test('explicit return to real life in the same sentence keeps the real assertion', () => {
  assert.deepEqual(titles('我梦见自己拿到了奖学金，醒来后我真的收到了出版社的 offer。'), ['拿到 offer'])
})
test('an aspiration from the past is not an admission; an actual result remains', () => {
  assert.deepEqual(titles('曾经我总盼着有一天能考上研究生。'), [])
  assert.ok(titles('今天我收到了研究生录取通知书。').includes('考研录取'))
})
test('a possible conversion or letter of intent is not a completed conversion', () => {
  assert.deepEqual(titles('我已经拿到了编辑部的转正机会。'), [])
  assert.deepEqual(titles('我今天收到通知，拿到了公司的转正意向。'), [])
  assert.ok(titles('我今天通过了公司的转正。').includes('转正'))
})
test('noticing a scheduled defense is not attending it', () => {
  assert.deepEqual(titles('我昨天才发现，自己把毕业答辩的时间记错了。'), [])
  assert.ok(titles('我今天准时参加了毕业答辩。').includes('毕业答辩'))
})
test('an intended move is not an actual move, but an explicit decision may remain', () => {
  assert.ok(!timeline('我计划等领到薪水后，再搬到广州住。').some(x => x.type === 'move'))
  assert.ok(!timeline('我决定下个月搬到杭州住。').some(x => x.type === 'move'))
  assert.ok(timeline('今天我从北京搬到广州，住进新租的小房子。').some(x => x.type === 'move'))
  assert.ok(timeline('今天我按照原计划从北京搬到广州住。').some(x => x.type === 'move'))
})
test('vague time does not become the note date, even when mentioned after the event', () => {
  for (const text of ['前几天我获得了奖学金。', '我回到上海已经有几天了，住在新租的公寓。', '过了一周，我们才搬到杭州住。']) {
    const [ev] = timeline(text)
    assert.ok(ev, text)
    assert.equal(ev.date_confidence, 'approx', text)
    assert.equal(ev.undated, true, text)
    assert.equal(ev.period, '', text)
  }
  const [current] = timeline('前几天我还在等消息，今天果然拿到了奖学金。')
  assert.equal(current.date, '2026-06-02')
  assert.equal(current.date_confidence, 'exact')
})
test('dates of reading and remembering are not the dates of the remembered events', () => {
  const [r] = timeline('昨天我翻到旧相册，想起当时从南京搬到杭州的事。')
  assert.ok(!r || r.date_confidence !== 'exact')
})
test('two distinct acceptances in separate entries remain separate', () => {
  const notes = [note('今天我收到了山城画室的 offer。','2026-06-01','a'),note('今天我收到了森林剧社的 offer。','2026-06-02','b')]
  assert.equal(buildTimeline(notes,[]).filter(x => x.title === '拿到 offer').length, 2)
})

test('an admission quote must support the educational level before labelling it', () => {
  assert.deepEqual(titles('今天我考上了心仪的本科。'), ['本科录取'])
  assert.deepEqual(titles('今天我收到了录取通知书。'), ['录取'])
  assert.deepEqual(titles('我今天终于考研上岸了。'), ['考研录取'])
})
test('a later explicit day cue overrides an earlier background date', () => {
  const [ev] = timeline('2023年8月2日我还在写论文，今天终于拿到了奖学金。')
  assert.equal(ev.date, '2026-06-02')
})

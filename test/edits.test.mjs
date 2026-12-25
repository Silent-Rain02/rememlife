import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runLens } from '../lib/core.js'
import { buildSnapshot, editsFilePath, normalizePeriod, readEdits, savePersonEdit, saveState, saveTimelineEdit } from '../lib/ui-data.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(ROOT, 'demo')

function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-lens-edits-'))
  const home = path.join(tmp, 'dsh-home')
  const diary = path.join(tmp, 'diary')
  fs.mkdirSync(home, { recursive: true })
  fs.cpSync(DEMO, diary, { recursive: true })
  process.env.DSH_HOME = home
  const outDir = path.join(diary, 'output-rules')
  const configPath = path.join(diary, 'diary-lens.config.json')
  runLens({ diaryDir: diary, outDir, configPath, write: true })
  saveState({ diaryDir: diary, outDir, configPath })
  return { tmp, home, diary, outDir, configPath }
}

test('person edits override rule output, survive a re-run, and live in the diary folder', () => {
  const { diary } = setup()
  const before = buildSnapshot()
  assert.equal(before.ok, true)
  assert.ok(before.people.length > 0)
  const id = before.people[0].id
  const originalName = before.people[0].name

  const saved = savePersonEdit({
    id,
    patch: {
      name: '测试改名',
      relation: 'friend',
      tagline: '一句话说清 TA 是谁',
      tags: '靠谱、嘴硬心软',
      impression: '说话直，但每次都会来。',
      relationNote: '不用客气，有事直接说。',
      basics: { gender: '男', school: '清华', metWhen: '2023.07', metHow: '朋友介绍', unknownKey: 'x' },
      events: [
        { period: '2026.10', title: '一起吃了顿饭', detail: '聊到很晚' },
        { period: '', title: '', detail: '' },
      ],
    },
  })
  assert.equal(saved.ok, true)
  assert.equal(saved.snapshot.people.find((p) => p.id === id).name, '测试改名')
  assert.equal(saved.snapshot.people.find((p) => p.id === id).edited, true)

  const p = buildSnapshot().people.find((x) => x.id === id)
  assert.equal(p.name, '测试改名')
  assert.equal(p.relation, 'friend')
  assert.equal(p.relationLabel, '朋友')
  assert.deepEqual(p.tags, ['靠谱', '嘴硬心软'])
  assert.equal(p.tagline, '一句话说清 TA 是谁')
  assert.equal(p.impression, '说话直，但每次都会来。')
  assert.equal(p.relationNote, '不用客气，有事直接说。')
  assert.deepEqual(p.events, [{ id: 'e1', period: '2026.10', title: '一起吃了顿饭', detail: '聊到很晚' }])
  const basics = Object.fromEntries(p.basics.map((b) => [b.key, b.value]))
  assert.equal(basics.gender, '男')
  assert.equal(basics.school, '清华')
  assert.equal(basics.metWhen, '2023.07')
  assert.equal(basics.unknownKey, undefined)
  assert.ok(fs.existsSync(editsFilePath(diary)))
  assert.equal(readEdits(diary).people[id].source, 'user')

  // Re-run the rule engine: the output is regenerated, edits must remain.
  runLens({ diaryDir: diary, outDir: path.join(diary, 'output-rules'), configPath: path.join(diary, 'diary-lens.config.json'), write: true })
  const again = buildSnapshot().people.find((x) => x.id === id)
  assert.equal(again.name, '测试改名')
  assert.equal(again.tagline, '一句话说清 TA 是谁')
  assert.equal(again.events.length, 1)

  // Clearing a field with an explicit empty string overrides the fallback.
  savePersonEdit({ id, patch: { tagline: '' } })
  assert.equal(buildSnapshot().people.find((x) => x.id === id).tagline, '')
  assert.equal(buildSnapshot().people.find((x) => x.id === id).name, '测试改名')

  // Unknown relation is ignored; missing id reports failure.
  savePersonEdit({ id, patch: { relation: 'boss' } })
  assert.equal(buildSnapshot().people.find((x) => x.id === id).relation, 'friend')
  assert.equal(savePersonEdit({ id: '', patch: {} }).ok, false)
})


test('timeline edits: edit, persist across re-run and person saves, add and hide user events', () => {
  const { diary, outDir, configPath } = setup()
  assert.equal(normalizePeriod('2026.6'), '2026-06')
  assert.equal(normalizePeriod('2026.06~2026.08'), '2026-06..2026-08')
  const before = buildSnapshot()
  const items = before.timeline
  assert.ok(items.length >= 3)
  assert.ok(items.every((t) => t.typeLabel && t.typeLabel !== t.type && t.major === true))
  assert.ok(!items.some((t) => ['emotion', 'reflection', 'routine', 'event'].includes(t.type)))

  const target = items[0]
  const saved = saveTimelineEdit({ id: target.id, patch: { title: '改过的标题', period: '2026.6', why: '一句原因' } })
  assert.equal(saved.ok, true)
  let cur = buildSnapshot().timeline.find((t) => t.id === target.id)
  assert.equal(cur.title, '改过的标题')
  assert.equal(cur.period, '2026-06')
  assert.equal(cur.why, '一句原因')
  assert.equal(cur.edited, true)

  // Re-running the rule engine must not wipe timeline edits.
  runLens({ diaryDir: diary, outDir, configPath, write: true })
  assert.equal(buildSnapshot().timeline.find((t) => t.id === target.id).title, '改过的标题')

  // Saving a person edit must not wipe timeline edits.
  const pid = before.people[0].id
  savePersonEdit({ id: pid, patch: { tagline: '一句话' } })
  assert.equal(readEdits(diary).timeline[target.id].title, '改过的标题')

  const created = saveTimelineEdit({ create: { title: '从深圳搬到北京', type: 'move', period: '2026.06..2026.08', people: [pid] } })
  assert.equal(created.ok, true)
  assert.equal(created.created, true)
  const added = buildSnapshot().timeline.find((t) => t.id === created.id)
  assert.equal(added.title, '从深圳搬到北京')
  assert.equal(added.typeLabel, '迁徙')
  assert.equal(added.period, '2026-06..2026-08')
  assert.equal(added.custom, true)
  assert.deepEqual(added.peopleNames, [before.people[0].name])

  saveTimelineEdit({ id: created.id, patch: { hidden: true } })
  assert.equal(buildSnapshot().timeline.some((t) => t.id === created.id), false)
  saveTimelineEdit({ id: target.id, patch: { hidden: true } })
  const afterHide = buildSnapshot()
  assert.equal(afterHide.timeline.some((t) => t.id === target.id), false)
  assert.equal(afterHide.stats.timeline, afterHide.timeline.length)

  assert.equal(saveTimelineEdit({ create: { title: '' } }).ok, false)
  assert.equal(saveTimelineEdit({ id: 'nope', patch: { title: 'x' } }).ok, false)
})

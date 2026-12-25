import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runLens } from '../lib/core.js'
import { buildSnapshot, editsFilePath, readEdits, savePersonEdit, saveState } from '../lib/ui-data.js'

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

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runLens } from '../lib/core.js'
import {
  buildSnapshot, generatePersonPersona, savePersona, savePersonEdit, saveState,
  saveTimelineEdit, setLlmCaller,
} from '../lib/ui-data.js'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rememlife-identity-'))
  const prev = process.env.DSH_HOME
  process.env.DSH_HOME = path.join(root, 'home')
  t.after(() => {
    setLlmCaller(null)
    if (prev === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prev
    fs.rmSync(root, { recursive: true, force: true })
  })
  const diaryDir = path.join(root, 'diary')
  const outDir = path.join(root, 'results')
  const demo = fileURLToPath(new URL('../demo/', import.meta.url))
  fs.cpSync(path.join(demo, 'raw'), path.join(diaryDir, 'raw'), { recursive: true })
  const config = JSON.parse(fs.readFileSync(path.join(demo, 'rememlife.config.json')))
  saveState({ diaryDir, outDir })
  const run = () => {
    const result = runLens({ diaryDir, outDir, config })
    assert.deepEqual(result.verify.errors, [])
    return buildSnapshot()
  }
  return { diaryDir, outDir, config, run, initial: run() }
}

for (const legacy of [false, true]) {
  test(`edits, personas and references survive reorder and earlier events (legacy=${legacy})`, t => {
    const { diaryDir, outDir, config, run, initial } = fixture(t)
    if (legacy) {
      const relFile = path.join(outDir, 'relationships.json')
      const rel = JSON.parse(fs.readFileSync(relFile))
      const map = new Map(rel.people.map((p, i) => [p.id, 'p' + (i + 1)]))
      const lookup = id => map.get(id) || id
      for (const p of rel.people) p.id = lookup(p.id)
      for (const e of rel.edges) { e.source = lookup(e.source); e.target = lookup(e.target) }
      fs.writeFileSync(relFile, JSON.stringify(rel))
      const tlFile = path.join(outDir, 'timeline.jsonl')
      const lines = fs.readFileSync(tlFile, 'utf8').trim().split('\n').map(line => {
        const row = JSON.parse(line)
        delete row.id
        row.people = row.people.map(lookup)
        return JSON.stringify(row)
      })
      fs.writeFileSync(tlFile, lines.join('\n'))
    }
    const before = legacy ? buildSnapshot() : initial
    const person = before.people.find(p => p.name === '林夏')
    const event = before.timeline.find(item => item.type === 'conflict')
    assert.match(person.id, legacy ? /^p1$/ : /^p-[a-f0-9]{24}$/)
    assert.match(event.id, legacy ? /^t\d+$/ : /^t-[a-f0-9]{24}$/)
    assert.ok(savePersonEdit({ id: person.id, patch: { name: '小夏' } }).ok)
    assert.ok(savePersona({ target: 'person', id: person.id, patch: { body: '我写的印象' } }).ok)
    assert.ok(saveTimelineEdit({ id: event.id, patch: { title: '重新谈开' } }).ok)
    const added = saveTimelineEdit({ create: { title: '登山', period: '那年秋天', people: [person.id] } })
    const saved = fs.readFileSync(path.join(diaryDir, 'rememlife-edits.json'))
    fs.writeFileSync(path.join(diaryDir, 'raw', '2025-01-12.md'), '今天我终于毕业了，拿到了毕业证。')
    config.people.reverse()
    const after = run()
    assert.notEqual(after.people[0].id, person.id)
    assert.notEqual(after.timeline.findIndex(e => e.id === event.id), before.timeline.indexOf(event))
    assert.equal(after.people.find(p => p.id === person.id).name, '小夏')
    assert.equal(after.personas.people[person.id].body, '我写的印象')
    const changed = after.timeline.find(e => e.id === event.id)
    assert.equal(changed.title, '重新谈开')
    assert.ok(changed.peopleNames.includes('小夏'))
    assert.deepEqual(after.timeline.find(e => e.id === added.id).peopleNames, ['小夏'])
    assert.equal(after.timeline.find(e => e.id === added.id).date, '')
    assert.equal(after.unmatchedEdits, 0)
    assert.deepEqual(fs.readFileSync(path.join(diaryDir, 'rememlife-edits.json')), saved)
    config.people = config.people.filter(p => p.name !== '林夏')
    const fewer = run()
    assert.equal(fewer.people.some(p => p.name === '小夏'), false)
    assert.equal(fewer.personas.people[person.id], undefined)
    assert.ok(fewer.unmatchedEdits >= 2)
    assert.equal(savePersonEdit({ id: person.id, patch: { name: '过期请求' } }).ok, false)
  })
}

test('a late model response cannot erase a manual edit, or edits to other cards', async t => {
  const { initial } = fixture(t)
  const [first, second] = initial.people
  let release
  setLlmCaller({ call: () => new Promise(resolve => { release = resolve }) })
  const generate = () => generatePersonPersona({ id: first.id, allowModel: true, answers: [{ q: '印象', a: '爱读书' }] })
  const response = { text: JSON.stringify({ body: '我印象里，有时会和我聊最近读过的书。' }) }
  const slow = generate()
  savePersona({ target: 'person', id: second.id, patch: { body: '第二张卡' } })
  release(response)
  assert.equal((await slow).ok, true)
  assert.equal(buildSnapshot().personas.people[second.id].body, '第二张卡')
  const next = generate()
  savePersona({ target: 'person', id: first.id, patch: { body: '新修改' } })
  release(response)
  assert.equal((await next).ok, false)
  assert.equal((await generatePersonPersona({ id: first.id, force: 'false' })).needConfirm, true)
  setLlmCaller({ call: async () => { throw new Error('private exception') } })
  const failed = await generatePersonPersona({ id: first.id, force: true, allowModel: true })
  assert.equal(failed.ok, false)
  assert.doesNotMatch(JSON.stringify(failed), /private exception/)
  assert.equal(buildSnapshot().personas.people[first.id].body, '新修改')
})

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runLens } from '../lib/core.js'
import { findForbidden, personasFilePath, readPersonas } from '../lib/personas.js'
import {
  buildSnapshot, generatePersonPersona, generateSelfPersona, savePersona, saveState, setLlmCaller,
} from '../lib/ui-data.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(ROOT, 'demo')

function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rememlife-personas-'))
  const home = path.join(tmp, 'dsh-home')
  const diary = path.join(tmp, 'diary')
  fs.mkdirSync(home, { recursive: true })
  fs.cpSync(DEMO, diary, { recursive: true })
  process.env.DSH_HOME = home
  const outDir = path.join(diary, 'output-rules')
  const configPath = path.join(diary, 'rememlife.config.json')
  runLens({ diaryDir: diary, outDir, configPath, write: true })
  saveState({ diaryDir: diary, outDir, configPath })
  return { tmp, home, diary, outDir, configPath }
}

const SIX = ['我是谁（眼下的坐标）', '我在关系里的样子', '什么在推着我', '遇到事情时，我怎么解释', '我身上的几股拉力', '眼下的路怎么走']
const modelSelf = () => ({
  sections: SIX.map((title) => ({ title, body: `${title}——这一段来自模型，写得像人话。` })),
  questions: ['如果不用向任何人解释，你眼下最想改的是哪件小事？', '这半年里，哪件事你还会不时想起？'],
  decisions: [{ title: '要不要把话说开', body: '问自己：我想要的是对方认错，还是想让对方知道我的感受？' }],
})

const fakeLlm = (text, model = 'GLM-test') => ({
  mode: 'openai', provider: 'fake', model,
  call: async () => ({ text: typeof text === 'function' ? text() : text, model }),
})

test('self persona: rule draft works offline, lands in rememlife-personas.json, no diagnosis/advice wording', async () => {
  const { diary } = setup()
  setLlmCaller(null)
  const snap0 = buildSnapshot()
  assert.equal(snap0.personas.self, null)
  assert.equal(snap0.personasFile, personasFilePath(diary))
  assert.deepEqual(snap0.personaQuestions.self, [])
  assert.deepEqual(snap0.personaQuestions.person, [])

  const res = await generateSelfPersona({})
  assert.equal(res.ok, true)
  assert.equal(res.source, 'rule')
  assert.equal(res.provider, '')
  assert.ok(res.persona.sections.length >= 2, 'rule draft has sections')
  assert.deepEqual(res.persona.questions, [])
  assert.deepEqual(res.persona.decisions, [])
  for (const s of res.persona.sections) {
    assert.ok(s.title && s.body)
    assert.equal(findForbidden(s.title + s.body), '', 'rule draft must not contain diagnosis or imperative wording')
  }
  for (const q of res.persona.questions) assert.equal(findForbidden(q), '')
  // persisted in the diary folder, not in output-rules
  assert.ok(fs.existsSync(path.join(diary, 'rememlife-personas.json')))
  assert.equal(fs.existsSync(path.join(diary, 'output-rules', 'rememlife-personas.json')), false)
  const onDisk = readPersonas(diary)
  assert.equal(onDisk.schema, 'rememlife-personas/v1')
  assert.equal(onDisk.self.source, 'rule')
  // snapshot exposes it
  const snap = buildSnapshot()
  assert.equal(snap.personas.self.sections.length, res.persona.sections.length)
  assert.equal(snap.stats.selfPersona, true)
  assert.equal(snap.stats.personas, 1)
})

test('self persona: model path, answers folded in, user edit wins, regeneration needs confirmation', async () => {
  const { diary } = setup()
  try {
    setLlmCaller(fakeLlm(() => JSON.stringify(modelSelf())))
    const answers = [{ q: '做重要决定时，你更常靠什么？', a: '先自己消化再问人' }, { q: '跳过的一题', a: '' }]
    const res = await generateSelfPersona({ answers, allowModel:true })
    assert.equal(res.ok, true)
    assert.equal(res.source, 'model')
    assert.equal(res.provider, 'fake / GLM-test')
    assert.equal(res.persona.sections.length, 6)
    assert.equal(res.persona.sections[0].title, SIX[0])
    assert.equal(res.persona.extras.length, 1)
    assert.equal(res.persona.extras[0].a, '先自己消化再问人')
    assert.equal(res.persona.edited, false)

    // user edits -> edited=true, source stays model
    const saved = savePersona({ target: 'self', patch: { sections: [{ title: '我自己写的', body: '这是我自己写的一段。' }], questions: ['我自己留的问题？'], decisions: [{ title: '我加的一条', body: '问自己：现在最在意什么？' }] } })
    assert.equal(saved.ok, true)
    assert.equal(saved.persona.edited, true)
    assert.equal(saved.persona.source, 'model')
    assert.equal(saved.persona.sections.length, 1)
    assert.equal(readPersonas(diary).self.sections[0].title, '我自己写的')

    // regenerate without force -> needConfirm, nothing overwritten
    const block = await generateSelfPersona({})
    assert.equal(block.needConfirm, true)
    assert.equal(readPersonas(diary).self.sections[0].title, '我自己写的')

    // with force -> replaced; answers default to the ones stored earlier
    const forced = await generateSelfPersona({ force: true, allowModel:true })
    assert.equal(forced.ok, true)
    assert.equal(forced.source, 'model')
    assert.equal(forced.persona.edited, false)
    assert.equal(forced.persona.sections.length, 6)
    assert.equal(forced.persona.extras[0].a, '先自己消化再问人')

    // re-running the rule engine does not touch personas
    runLens({ diaryDir: diary, outDir: path.join(diary, 'output-rules'), configPath: path.join(diary, 'rememlife.config.json'), write: true })
    assert.equal(readPersonas(diary).self.sections[0].title, SIX[0])
  } finally {
    setLlmCaller(null)
  }
})

test('self persona: model output hitting red lines falls back to rule draft and reports the error', async () => {
  setup()
  try {
    setLlmCaller(fakeLlm(() => JSON.stringify({
      sections: [{ title: '我是谁', body: '你是典型的焦虑型依恋，你应该学会放下。' }], questions: [], decisions: [],
    })))
    const res = await generateSelfPersona({allowModel:true})
    assert.equal(res.ok, true)
    assert.equal(res.source, 'rule')
    assert.match(res.modelError, /红线/)
    assert.ok(res.persona.sections.length >= 2)
  } finally {
    setLlmCaller(null)
  }
})

test('person persona: optional generation, model or rule, edits persist, bad id rejected', async () => {
  const { diary } = setup()
  try {
    const snap = buildSnapshot()
    const person = snap.people[0]
    assert.ok(person)
    assert.equal(snap.personas.people[person.id], undefined)

    // no model -> rule draft
    setLlmCaller(null)
    const r1 = await generatePersonPersona({ id: person.id })
    assert.equal(r1.ok, true)
    assert.equal(r1.source, 'rule')
    assert.ok(r1.persona.body.includes(person.name))
    assert.ok(r1.persona.body.length > 10)
    assert.equal(buildSnapshot().personas.people[person.id].body, r1.persona.body)

    // unknown id
    const bad = await generatePersonPersona({ id: 'p999' })
    assert.equal(bad.ok, false)

    // model path + answers
    setLlmCaller(fakeLlm(() => JSON.stringify({ body: `档案中有关于「${person.name}」的记录，目前不足以形成更多具体描述。`, howToGetAlong: '有分歧时，过一会儿再找 TA 聊，通常比当场争清楚更顺。' })))
    const r2 = await generatePersonPersona({ id: person.id, answers: [{ q: '你们更多是哪种相处？', a: '能说心里话' }], force: true, allowModel:true })
    assert.equal(r2.ok, true)
    assert.equal(r2.source, 'model')
    assert.equal(r2.persona.body, `档案中有关于「${person.name}」的记录，目前不足以形成更多具体描述。`)
    assert.equal(r2.persona.howToGetAlong, '')
    assert.equal(r2.persona.extras.length, 1)

    // user edit wins, regenerate blocked until confirmed
    const saved = savePersona({ target: 'person', id: person.id, patch: { body: '我自己写的一段。', howToGetAlong: '多听 TA 说。' } })
    assert.equal(saved.ok, true)
    assert.equal(saved.persona.edited, true)
    const blocked = await generatePersonPersona({ id: person.id })
    assert.equal(blocked.needConfirm, true)
    assert.equal(readPersonas(diary).people[person.id].body, '我自己写的一段。')
    const forced = await generatePersonPersona({ id: person.id, force: true, allowModel:true })
    assert.equal(forced.persona.edited, false)
    assert.equal(forced.persona.source, 'model')
  } finally {
    setLlmCaller(null)
  }
})

test('both persona requests stay local unless model use is explicitly requested', async()=>{
  setup()
  let calls=0
  try {
    setLlmCaller(fakeLlm(()=>{calls++;throw new Error('not expected')}))
    assert.equal((await generateSelfPersona({})).source,'rule')
    const p=buildSnapshot().people[0]
    assert.equal((await generatePersonPersona({id:p.id,allowModel:'true'})).source,'rule')
    assert.equal(calls,0)
  } finally {setLlmCaller(null)}
})

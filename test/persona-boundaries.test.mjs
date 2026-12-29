import assert from 'node:assert/strict'
import {test} from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {ruleSelfPersona,rulePersonPersona,buildSelfMaterial,buildPersonMaterial,selfPersonaPrompts,personPersonaPrompts,validateSelfModel,validatePersonModel,writePersonas,readPersonas,cleanSelfEdit,cleanPersonEdit,PERSONA_FORMAT_VERSION} from '../lib/personas.js'

function fixture() {
  const p={id:'p1',name:'小禾',relationLabel:'朋友',impression:'我想下次还和她去看展。'}
  const snapshot={people:[p],notes:[{file:'raw/demo.md',date:'2026-02-11',dateConfidence:'approx',dateSource:'inferred'}],
    timeline:[{title:'错误的猜测标题',type:'milestone',date:'2026-02-11',undated:true,period:'',dateConfidence:'approx',people:['p1'],evidence:[{file:'raw/demo.md',quote:'去年我们一起去看展。'}]}],
    profile:{sections:[
      {title:'支持网络与社会资本',items:[{tag:'推断',text:'共同出现说明对方提供了支持',quotes:[{file:'raw/demo.md',quote:'小禾同我说过话'}]}]},
      {title:'动机',items:[{tag:'推断',text:'焦虑依恋倾向，应该注意',quotes:[{file:'raw/demo.md',quote:'我还想继续做这个项目吗？'}]}]}
    ]}}
  return {p,snapshot}
}
test('rule draft retains concrete records and does not promote technical or psychological claims',()=>{
  const {p,snapshot}=fixture()
  const self=ruleSelfPersona(snapshot,[])
  const person=rulePersonPersona(p,snapshot,[])
  const text=JSON.stringify([self,person])
  assert.match(text,/去年我们一起去看展/)
  assert.match(text,/时间未定/)
  assert.doesNotMatch(text,/2026-02|错误的猜测标题|共同出现说明|支持网络|焦虑依恋倾向/)
  assert.match(text,/日记原句：「我还想继续做这个项目吗？」/)
  assert.deepEqual(self.questions,[])
  assert.deepEqual(self.decisions,[])
  assert.equal(person.howToGetAlong,'')
  assert.deepEqual(ruleSelfPersona({},[]).sections,[{title:'已有记录',body:'目前还没有足够的可核对记录。'}])
  assert.doesNotMatch(JSON.stringify(rulePersonPersona({name:'小禾'}, {},[])),/[？?]|建议|可以先/)
})
test('prompt rejects open questions and advice, leaves unknown time and legacy compatibility fields empty',()=>{
  const {p,snapshot}=fixture()
  for(const prompt of [selfPersonaPrompts(snapshot,[]),personPersonaPrompts(p,snapshot,[])]) {
    assert.match(prompt.system,/不主动提问/)
    assert.match(prompt.system,/不主动提供建议/)
    assert.match(prompt.system,/不因共现/)
    assert.match(prompt.system,/时间未定/)
    assert.doesNotMatch(prompt.user,/共同出现说明|焦虑依恋倾向/)
  }
})
test('bad model paragraphs rejected or dropped; compatible automatic followups are ignored',()=>{
  const {snapshot}=fixture(), material=buildSelfMaterial(snapshot,[])
  const out=validateSelfModel({sections:[
    {title:'记录',body:'日记原句：「去年我们一起去看展。」'},
    {title:'要不要沟通',body:'你要不要再认真想想？'},
    {title:'建议',body:'也许可以试试先冷静一下。'},
    {title:'关系',body:'你明显缺乏安全感。'},
    {title:'材料伪造',body:'日记写道：「你应该和她分开。」'},
  ],questions:['最近你为什么焦虑？'],decisions:[{title:'建议',body:'先尝试改变自己。'}]},material)
  assert.deepEqual(out.sections,[{title:'记录',body:'日记原句：「去年我们一起去看展。」'}])
  assert.deepEqual(out.questions,[])
  assert.deepEqual(out.decisions,[])
  assert.throws(()=>validatePersonModel({body:'不妨先试着接受自己的情绪。'}),/红线/)
  assert.throws(()=>validatePersonModel({body:'你最想从这段关系中得到什么？'}),/红线/)
  assert.throws(()=>validatePersonModel({body:'你是典型的焦虑型依恋。'}),/红线/)
  assert.deepEqual(validatePersonModel({body:'目前仅有一条记录。',howToGetAlong:'也许可以多给对方一些空间。'}),{body:'目前仅有一条记录。',howToGetAlong:''})
})
test('verbatim source questions survive with attribution; guessed and third-party quotes do not',()=>{
  const {snapshot}=fixture(), material=buildSelfMaterial(snapshot,[{q:'问题',a:'我究竟想做什么？'}])
  for(const body of ['日记原句：「我还想继续做这个项目吗？」','补充记录：「我究竟想做什么？」']){
    assert.equal(validateSelfModel({sections:[{title:'自述',body}]},material).sections[0].body,body)
  }
  for(const body of ['日记原句：「我是不是缺乏安全感？」','你补充：「我还想继续做这个项目吗？」','你究竟想做什么？']){
    assert.throws(()=>validateSelfModel({sections:[{title:'自述',body}]},material),/红线/)
  }
})
test('legacy content remains on disk and edited content including questions survives unchanged',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'respectful-legacy-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const old={self:{source:'rule',sections:[{title:'旧',body:'你应该学习放下。'}],questions:['怎么过日子？'],decisions:[{title:'旧',body:'你应该反思。'}]},people:{p1:{body:'旧关系画像',howToGetAlong:'也许可以聊聊。'}}}
  writePersonas(dir,old)
  const before=fs.readFileSync(path.join(dir,'rememlife-personas.json'))
  const saved=readPersonas(dir)
  assert.equal(saved.self.formatVersion,'')
  assert.equal(saved.self.questions[0],old.self.questions[0])
  assert.equal(saved.people.p1.howToGetAlong,old.people.p1.howToGetAlong)
  assert.deepEqual(fs.readFileSync(path.join(dir,'rememlife-personas.json')),before)
  saved.self=cleanSelfEdit({sections:[{title:'手写',body:'我是否还想继续？'}],questions:['我为什么在意？']},saved.self)
  saved.people.p1=cleanPersonEdit({body:'我可以先怎样了解她？',howToGetAlong:'这是我自己的建议。'},saved.people.p1)
  writePersonas(dir,saved)
  const next=readPersonas(dir)
  assert.equal(next.self.edited,true)
  assert.equal(next.self.sections[0].body,'我是否还想继续？')
  assert.equal(next.self.questions[0],'我为什么在意？')
  assert.equal(next.people.p1.body,'我可以先怎样了解她？')
  assert.equal(next.people.p1.howToGetAlong,'这是我自己的建议。')
  next.self.formatVersion=PERSONA_FORMAT_VERSION
  writePersonas(dir,next)
  assert.equal(readPersonas(dir).self.formatVersion,'respectful-records/v1')
})

test('material canonicalizes known aliases and validation rejects unnormalized names', () => {
  const person = { id: 'p5', name: '林夏', aliases: ['林夏', '林厦'], relationLabel: '朋友', impression: '' }
  const snapshot = { people: [person], notes: [], sources: [], timeline: [], profile: { sections: [] }, edges: [] }
  const raw = buildPersonMaterial(person, snapshot, [])
  assert.doesNotMatch(JSON.stringify(JSON.parse(raw).records), /林厦/)
  assert.match(raw, /林夏/)
  assert.deepEqual(JSON.parse(raw).canonicalNames, [{ alias: '林厦', name: '林夏' }])
  const withRef = { id: 'p14', name: '女友的哥哥', aliases: ['女友的哥哥', '她哥哥'], relationLabel: '其他', impression: '' }
  const refPacket = JSON.parse(buildPersonMaterial(withRef, { ...snapshot, people: [withRef] }, []))
  assert.deepEqual(refPacket.canonicalNames, [])
  const material = buildSelfMaterial(snapshot, [])
  assert.throws(() => validatePersonModel({ body: '她交了一个叫林厦的朋友。' }, material), /红线/)
  assert.equal(validatePersonModel({ body: '她交了一个叫林夏的朋友。' }, material).body, '她交了一个叫林夏的朋友。')
})

test('validation rejects reconciliation moved from one conflict to another', () => {
  const material = JSON.stringify({
    schema: 'rememlife-persona-material/v2',
    records: [{ kind: 'event_candidate', title: '和女朋友冷战', description: '后来和好了', evidence: [
      { kind: 'diary_excerpt', excerpt: '项目结束之后，我跟女朋友冷战了一个星期，后来她来找我，我们也就和好了' },
    ] }],
  })
  const ok = '冷战了一个星期后，她来找你，你们和好了。'
  assert.equal(validatePersonModel({ body: ok }, material).body, ok)
  assert.throws(() => validatePersonModel({ body: '因为周末安排又发生了争执，之后她主动来找你，你们和好了。' }, material), /红线/)
})

test('validation allows superlative descriptions but rejects empty references', () => {
  const material = JSON.stringify({ schema: 'rememlife-persona-material/v2', records: [], canonicalNames: [] })
  const ok = '许晴是你女朋友在外地时最好的闺蜜。'
  assert.equal(validatePersonModel({ body: ok }, material).body, ok)
  for (const body of ['她发现了沈宁的一个有趣特点。', '你们曾因某件事争执，具体原因不明。', '最好先别提这件事。']) {
    assert.throws(() => validatePersonModel({ body }, material), /红线/)
  }
})

test('material drops evidence that never states a concrete detail', () => {
  const person = { id: 'p1', name: '沈宁', aliases: ['沈宁'], relationLabel: '朋友', impression: '' }
  const snapshot = {
    people: [person],
    notes: [{ file: 'raw/a.md', date: '2026-12-25', dateConfidence: 'exact' }],
    sources: [],
    timeline: [],
    profile: { sections: [] },
    edges: [{ source: 'user', target: 'p1', type: 'friend', dynamic: '',
      evidence: [{ file: 'raw/a.md', quote: '一起出门的时候发现沈宁有一个很有意思的特点，当然这个特点最开始是我女朋友发现的' }] }],
  }
  const raw = buildPersonMaterial(person, snapshot, [])
  assert.doesNotMatch(raw, /很有意思的特点/)
})

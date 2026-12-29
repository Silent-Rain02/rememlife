import assert from 'node:assert/strict'
import {test} from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {ruleSelfPersona,rulePersonPersona,buildSelfMaterial,selfPersonaPrompts,personPersonaPrompts,validateSelfModel,validatePersonModel,writePersonas,readPersonas,cleanSelfEdit,cleanPersonEdit,PERSONA_FORMAT_VERSION} from '../lib/personas.js'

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

import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import { parseOpenQuestions } from '../lib/ui-data.js'

const client=fs.readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
function helper(name,end) {return vm.runInNewContext(client.slice(client.indexOf('function '+name+'('),client.indexOf('function '+end+'('))+'\n'+name)}
const reviewCards=helper('reviewCards','ReviewTab')
const homeEvent=helper('homeEvent','ArchiveFront')
const legacyPersona=helper('legacyPersona','PersonaSource')
const sourceLabel=vm.runInNewContext(client.slice(client.indexOf('function visibleDiaryTitle('),client.indexOf('function SourceLink('))+'\nsourceLabel')

test('archival organization maps parsed questions to real records, not generic technical prompts',()=>{
  const parsed=parseOpenQuestions('1. **「顾枫」是否始终指同一个人？关系归为「朋友」是否准确？**\n   - 依据：样例\n2. **规则检测到可能的姓名「洛洛」，是否要纳入人物列表？**\n3. **《那天的回忆》只有月份（2026-04-01），具体写作日是哪天？**\n4. **第 6 节规则命中条数是否不足？**\n5. **文中出现需要留意的表达：建议留意，需本人确认。**')
  const snap={openQuestions:parsed,people:[{id:'p1',name:'顾枫'}],notes:[{file:'raw/story.md',title:'那天的回忆'}]}
  const cards=reviewCards(snap)
  assert.equal(cards.length,3)
  assert.equal(cards[0].person.id,'p1')
  assert.equal(cards[1].kind,'candidate')
  assert.equal(cards[2].source.file,'raw/story.md')
  assert.ok(!cards.some(c=>c.detail.includes('规则')))
  assert.equal(reviewCards({...snap,people:[{id:'p1',name:'顾枫'},{id:'p2',name:'顾枫'}]}).length,2)
})
test('homepage does not offer conflict or distressing milestones for unsolicited reflection',()=>{
  assert.ok(homeEvent({type:'milestone',title:'项目完成'}))
  assert.ok(!homeEvent({type:'conflict',title:'一次争吵'}))
  assert.ok(!homeEvent({type:'milestone',title:'家人逝世'}))
  assert.ok(!homeEvent({type:'move',title:'搬到新城市',summary:'因为失业'}))
})
test('legacy unedited machine text is identified, hand-edited and respectful records preserved',()=>{
  assert.equal(legacyPersona({edited:false,source:'rule'}),true)
  assert.equal(legacyPersona({edited:true,source:'rule'}),false)
  assert.equal(legacyPersona({edited:false,source:'model',formatVersion:'respectful-records/v1'}),false)
  assert.match(client,/patch:\s*\{\s*sections:\s*sections\s*\}/)
  assert.match(client,/patch:\s*\{\s*body:\s*pform\.body\s*\}/)
  assert.match(client,/function LegacyNotes\(/)
  const wizard=client.slice(client.indexOf('function PersonaWizard('),client.indexOf('function ProfileTab('))
  assert.match(wizard,/onSubmit\(\[\],/)
  assert.doesNotMatch(wizard,/props\.questions|setAnswers|prevExtras/)
})
test('provenance captions use visible metadata and never display raw paths',()=>{
  assert.equal(sourceLabel({file:'raw/private.md',noteTitle:'周末',noteDate:'2026-04-08'}),'日记 · 2026-04-08 · 周末')
  assert.equal(sourceLabel({file:'raw/private.md',noteTitle:'2026.04.08｜周末',noteDate:'2026-04-08'}),'日记 · 2026-04-08 · 周末')
  assert.equal(sourceLabel({file:'raw/private.md',noteTitle:'2026.04.09｜周末',noteDate:'2026-04-08'}),'日记 · 2026-04-08 · 2026.04.09｜周末')
  assert.equal(sourceLabel({file:'raw/private.md',noteTitle:'raw/private.md'}),'日记')
  assert.equal(sourceLabel({file:'chat/log.md',noteTitle:'周末聊天'}),'聊天 · 周末聊天')
  assert.doesNotMatch(client,/['"]查看原文出处['"]/)
  assert.match(client,/descriptor\('sourceRead'\)/)
  assert.match(client,/descriptor\('searchDiary'\)/)
  assert.match(client,/role:'dialog','aria-modal':'true','aria-label':'阅读记录'/)
})

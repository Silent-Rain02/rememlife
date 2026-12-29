import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { RememLifeService } from '../lib/ui-data.js'
import {buildRecallNote} from '../lib/recall.js'

function archive(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rememlife-product-'))
  const old = process.env.DSH_HOME, oldArchive = process.env.DIARY_LENS_DIR
  process.env.DSH_HOME = path.join(tmp,'home')
  delete process.env.DIARY_LENS_DIR
  const a = path.join(tmp,'a'), b = path.join(tmp,'b')
  fs.mkdirSync(a); fs.mkdirSync(b)
  t.after(()=>{
    if(old===undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = old
    if(oldArchive===undefined) delete process.env.DIARY_LENS_DIR; else process.env.DIARY_LENS_DIR=oldArchive
    fs.rmSync(tmp,{recursive:true,force:true})
  })
  let api = new RememLifeService()
  api.configure({ diaryDir:a })
  return {api,a,b}
}
test('chat reading retains long text and exposes the 121st stored message through bounded pagination', t=>{
  const {api,a,b}=archive(t)
  const long='长'.repeat(900)
  const speaker='甲'.repeat(29)
  const messages=Array.from({length:141},(_,i)=>({time:'2026-11-01 12:00',speaker,text:i===0?long:'虚构消息 '+(i+1)}))
  const imported=api.chatImport({format:'json',text:JSON.stringify(messages),fileName:'sample.json'})
  assert.equal(imported.ok,true,JSON.stringify(imported).slice(0,100))
  const source=imported.snapshot.sources.find(s=>s.file===imported.file)
  assert.equal(source.items[0].text,long)
  assert.equal(source.items[0].speaker,speaker)
  assert.equal(source.items.length,120)
  assert.equal(source.count,141)
  const req={diaryDir:a,file:source.file,sourceRevision:source.sourceRevision,offset:120}
  const before=fs.readFileSync(path.join(a,source.file),'utf8')
  const result=api.chatPage(req)
  assert.equal(result.ok,true)
  assert.equal(result.items.length,20)
  assert.equal(result.items[0].text,'虚构消息 121')
  assert.equal(api.chatPage({...req,offset:140}).items[0].text,'虚构消息 141')
  assert.equal(api.chatPage({...req,offset:141}).ok,false)
  assert.equal(api.chatPage({...req,offset:-1}).ok,false)
  assert.equal(api.chatPage({...req,file:'../chat.md'}).ok,false)
  assert.equal(api.chatPage({...req,sourceRevision:'stale'}).ok,false)
  assert.equal(fs.readFileSync(path.join(a,source.file),'utf8'),before)
  api.configure({diaryDir:b})
  assert.equal(api.chatPage(req).ok,false)
})
test('recall reader preserves continuation lines and multiple answers', t=>{
  const {api,a}=archive(t)
  fs.mkdirSync(path.join(a,'interviews'))
  const one='第一段。\n\n第二段。\n答：补充的原话。'
  const two='末尾段落。'
  const md=buildRecallNote({topic:'demo',title:'虚构回忆',date:'2026-11-01',answers:[{q:'第一问',a:one},{q:'第二问',a:two}]})
  fs.writeFileSync(path.join(a,'interviews','example.md'),md)
  const source=api.get().sources[0]
  assert.deepEqual(source.turns,[{q:'第一问',a:one},{q:'第二问',a:two}])
})
test('timeline links track actual selected participant IDs after reassignment', t=>{
  const {api,a}=archive(t)
  const first=api.edit({create:{name:'同名示例',relation:'friend'}})
  const other=api.edit({create:{name:'同名示例',relation:'other'}})
  assert.notEqual(first.id,other.id)
  // Output generation is not needed for user-created people and events.
  const event=api.timelineEdit({create:{title:'虚构事件',people:[first.id],period:'2026-10',type:'other'}})
  assert.ok(event.ok)
  let snap=api.get()
  assert.ok(snap.people.find(p=>p.id===first.id).timelineIds.includes(event.id))
  assert.ok(!snap.people.find(p=>p.id===other.id).timelineIds.includes(event.id))
  assert.ok(api.timelineEdit({id:event.id,patch:{people:[other.id]}}).ok)
  snap=api.get()
  assert.ok(!snap.people.find(p=>p.id===first.id).timelineIds.includes(event.id))
  assert.ok(snap.people.find(p=>p.id===other.id).timelineIds.includes(event.id))
})
test('TXT inline and plain headers keep following lines and do not invent empty messages', t=>{
  const {api}=archive(t)
  const r=api.chatImport({text:'2026-06-01 10:00 顾枫：第一行内容。\n这个是第二行。\n2026-06-01 10:01 我：下一条。'})
  assert.ok(r.ok)
  const s=r.snapshot.sources.find(s=>s.file===r.file)
  assert.equal(s.items.length,2)
  assert.equal(s.items[0].text,'第一行内容。\n这个是第二行。')
  const plain=api.chatImport({text:'甲：前一句。\n乙：\n丙：后一句。\n补充一行。'})
  assert.ok(plain.ok)
  assert.deepEqual(plain.snapshot.sources.find(s=>s.file===plain.file).items.map(m=>m.text),['前一句。','后一句。\n补充一行。'])
})
test('whole archive chat search finds a late long-line hit, keeps tokens in one message and rejects stale archive',t=>{
  const {api,a,b}=archive(t)
  const messages=Array.from({length:151},(_,i)=>({speaker:i===0?'顾枫':'我',text:i===150?'长'.repeat(1000)+'独特木桥':'普通内容 '+(i+1)}))
  const r=api.chatImport({format:'json',text:JSON.stringify(messages)})
  assert.ok(r.ok)
  const result=api.chatSearch({diaryDir:a,query:'我 木桥'})
  assert.equal(result.total,1)
  assert.equal(result.items[0].line,150)
  assert.ok(result.items[0].detail.includes('木桥'))
  assert.equal(api.chatSearch({diaryDir:a,query:'顾枫 木桥'}).total,0)
  const match=result.items[0]
  assert.ok(api.chatPage({diaryDir:a,file:match.id,sourceRevision:match.sourceRevision,offset:140}).items[10].text.endsWith('独特木桥'))
  assert.equal(api.chatSearch({diaryDir:a,query:r.file}).total,0)
  api.configure({diaryDir:b})
  assert.equal(api.chatSearch({diaryDir:a,query:'木桥'}).ok,false)
  assert.equal(api.chatSearch({diaryDir:b,query:'木桥'}).total,0)
})

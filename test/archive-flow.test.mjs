import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {test} from 'node:test'
import {RememLifeService,buildSnapshot,previewBundledDemo,readState,runFromState,saveState} from '../lib/ui-data.js'

const demo=fileURLToPath(new URL('../demo/',import.meta.url))
function fixture(t) {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rememlife-flow-'))
  const prev=process.env.DSH_HOME, prevEnv=process.env.DIARY_LENS_DIR
  process.env.DSH_HOME=path.join(tmp,'home')
  delete process.env.DIARY_LENS_DIR
  t.after(()=>{
    if(prev===undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME=prev
    if(prevEnv===undefined) delete process.env.DIARY_LENS_DIR; else process.env.DIARY_LENS_DIR=prevEnv
    fs.rmSync(tmp,{force:true,recursive:true})
  })
  const a=path.join(tmp,'A'), b=path.join(tmp,'B')
  fs.cpSync(demo,a,{recursive:true});fs.mkdirSync(b)
  return {tmp,a,b,api:new RememLifeService()}
}
test('first-use fictional preview reads only bundled inputs and leaves profile and archive untouched',t=>{
  const {tmp}=fixture(t), before=fs.readdirSync(tmp)
  const r=previewBundledDemo()
  assert.equal(r.ok,true)
  assert.ok(r.title && r.evidence.length && r.evidence[0].quote)
  assert.ok(fs.readFileSync(path.join(demo,r.evidence[0].file),'utf8').includes(r.evidence[0].quote))
  assert.deepEqual(fs.readdirSync(tmp),before)
  assert.equal(readState().diaryDir,'')
})
test('switching archives recomputes defaults; invalid paths preserve the active archive',t=>{
  const {tmp,a,b,api}=fixture(t)
  const oldOut=path.join(tmp,'custom-A')
  const original=runFromState({diaryDir:a,outDir:oldOut})
  assert.equal(original.ok,true)
  const before=fs.readFileSync(path.join(oldOut,'relationships.json'),'utf8')
  assert.throws(()=>api.configure({diaryDir:path.join(tmp,'missing')}),/不存在/)
  assert.equal(readState().diaryDir,a)
  assert.equal(readState().outDir,oldOut)
  const blank=api.configure({diaryDir:b,outDir:'',configPath:''})
  assert.equal(blank.ok,true);assert.equal(blank.outputExists,false)
  assert.deepEqual(blank.notes,[])
  assert.equal(blank.state.outDir,path.join(b,'output-rules'))
  assert.equal(blank.state.configPath,path.join(b,'rememlife.config.json'))
  assert.equal(blank.people.length,0)
  assert.equal(fs.readFileSync(path.join(oldOut,'relationships.json'),'utf8'),before)
})
test('empty archive accepts first chat and hiding the last source does not display stale derived history',t=>{
  const {b,api}=fixture(t)
  api.configure({diaryDir:b})
  const write=api.chatImport({text:'2026-10-01 20:00 阿禾：周末一起走走吗？\n2026-10-01 20:02 我：好，公园门口见。'})
  assert.equal(write.ok,true);assert.equal(write.snapshot.outputExists,true)
  assert.ok(write.snapshot.sources.some(s=>s.file===write.file))
  const back=api.sourceArchive({file:write.file})
  assert.equal(back.ok,true);assert.equal(back.snapshot.outputExists,false)
  assert.deepEqual(back.snapshot.sources,[]);assert.deepEqual(back.snapshot.timeline,[])
})
test('review status follows the question on reorder and never leaks into a second archive',t=>{
  const {a,b,api}=fixture(t)
  runFromState({diaryDir:a})
  const set=(dir,md)=>fs.writeFileSync(path.join(dir,'output-rules','open_questions.md'),md)
  set(a,'1. 第一个问题\n2. 第二个问题\n')
  const first=buildSnapshot().openQuestions[0].key
  api.review({key:first,status:'confirmed'})
  set(a,'1. 第二个问题\n2. 第一个问题\n')
  const reordered=buildSnapshot()
  assert.equal(reordered.openQuestions[1].key,first)
  assert.equal(reordered.reviews[first].status,'confirmed')
  assert.equal(reordered.reviews[reordered.openQuestions[0].key],undefined)
  fs.cpSync(demo,b,{recursive:true});runFromState({diaryDir:b})
  set(b,'1. 第一个问题\n')
  assert.equal(buildSnapshot().reviews[first],undefined)
  saveState({diaryDir:a})
  assert.equal(buildSnapshot().reviews[first].status,'confirmed')
})
test('legacy review marks are mapped to current question text before changing archives',t=>{
  const {a,b}=fixture(t)
  runFromState({diaryDir:a})
  const st=readState(), cfg=JSON.parse(fs.readFileSync(st.stateFile,'utf8'))
  delete cfg.reviewScopes
  fs.writeFileSync(st.stateFile,JSON.stringify(cfg),'utf8')
  fs.writeFileSync(path.join(st.outDir,'open_questions.md'),'1. 先前核对的问题\n','utf8')
  fs.writeFileSync(path.join(path.dirname(st.stateFile),'reviews.json'),JSON.stringify({'q-1':{status:'confirmed'}}))
  let snap=buildSnapshot(), key=snap.openQuestions[0].key
  assert.equal(snap.reviews[key].status,'confirmed')
  saveState({diaryDir:b});assert.equal(buildSnapshot().reviews[key],undefined)
  saveState({diaryDir:a});assert.equal(buildSnapshot().reviews[key].status,'confirmed')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import vm from 'node:vm'
import {createRecallAgent} from '../lib/recall-agent.js'
import {buildSnapshot,saveState} from '../lib/ui-data.js'
import {personalEvidenceNotes} from '../lib/source-evidence.js'
import {loadDiary} from '../lib/core.js'
import {canSymlink} from './_symlink.mjs'
const dir=()=>fs.mkdtempSync(path.join(os.tmpdir(),'rl-chat-'))
function make(){
 const root=dir(),other=dir();process.env.DSH_HOME=dir();let st={diaryDir:root},stamp=0,time=100;const calls=[]
 const host=createRecallAgent({readState:()=>st,now:()=>time,readContext:async(s,{files})=>{calls.push(files);return {ok:true,partial:false,items:files.map(f=>({kind:'diary',file:f,title:'花园',recordedAt:'2020-05',observations:[{quote:'我种了一株桂花。',attribution:'本人'},{quote:'never_send_hidden'}]})),contextRevision:String(stamp)}}})
 return {root,other,calls,host,swap:()=>{st={diaryDir:other}},rev:()=>stamp++,advance:()=>time+=5*3600000}
}
async function open(f,files=[]){const req={expectedDiaryDir:f.root,files},p=await f.host.preview(req);assert.equal(p.ok,true);const r=await f.host.start({...req,revision:p.revision});return {r,token:r.prompt.match(/）：([0-9a-f]{40})/)[1],p}}
test('consent limits exact sent text, no unscoped history read, stale excerpt refused',async()=>{
 const f=make(),a=await open(f);assert.deepEqual(f.calls,[]);assert.doesNotMatch(a.r.prompt,/桂花/)
 const b=await open(f,['raw/花.md']);assert.match(b.r.prompt,/我种了一株桂花。/);assert.doesNotMatch(b.r.prompt,/never_send_hidden|raw\//);assert.equal(b.p.snippets.length,1)
 f.rev();assert.equal((await f.host.start({expectedDiaryDir:f.root,files:['raw/花.md'],revision:b.p.revision})).ok,false)
 assert.equal((await f.host.preview({expectedDiaryDir:f.root,files:['../outside']})).ok,false)
 assert.deepEqual(fs.readdirSync(f.root),[])
})
test('model cannot save even with claimed consent; user reviews distinct summaries; saved note readable; no duplicate promotion',async()=>{
 const f=make(),{token,r}=await open(f)
 assert.equal(f.host.propose({token,title:'花园',events:'看到了花',feelings:'我说闻到香味很开心',confirmed:true,action:'save'}).ok,true)
 assert.deepEqual(fs.readdirSync(f.root),[])
 const [first]=f.host.drafts().drafts
 assert.equal(first.id,r.id);assert.ok(!JSON.stringify(first).includes(token))
 f.host.propose({token,title:'新版',events:'见到花',feelings:''})
 assert.equal(f.host.review({...first,action:'save'}).ok,false)
 const [latest]=f.host.drafts().drafts
 const saved=f.host.review({...latest,title:'花香',events:'我记得那天见到了花。',feelings:'我说我有些开心。',action:'save'});assert.equal(saved.ok,true);assert.equal(f.host.review({...latest,action:'save'}).ok,false)
 saveState({diaryDir:f.root})
 const snap=buildSnapshot();assert.equal(snap.sources.length,1);assert.equal(snap.sources[0].agentReviewed,true)
 assert.deepEqual(snap.sources[0].turns.map(x=>x.q),['聊到的事','当时的感受'])
 assert.equal(snap.sources[0].turns[1].a,'我说我有些开心。')
 assert.deepEqual(personalEvidenceNotes(loadDiary(f.root).notes),[])
})
test('wrong token/archive, symlink, expiry, discarded and replayed proposals never write',async()=>{
 const f=make(),{token}=await open(f)
 assert.equal(f.host.propose({token:'bad',events:'x'}).ok,false)
 assert.equal(f.host.propose({token,events:'x'}).ok,true)
 const d=f.host.drafts().drafts[0]
 if (canSymlink(f.root)) {
  fs.symlinkSync(f.other,path.join(f.root,'interviews'),'dir');assert.equal(f.host.review({...d,action:'save'}).ok,false);assert.deepEqual(fs.readdirSync(f.other),[])
 }
 f.swap();assert.deepEqual(f.host.drafts().drafts,[]);assert.equal(f.host.propose({token,events:'x'}).ok,false)
 const g=make(),t=await open(g);g.host.propose({token:t.token,events:'临时'});assert.ok(g.host.review({...g.host.drafts().drafts[0],action:'discard'}).ok);assert.equal(g.host.propose({token:t.token,events:'再发'}).ok,false)
 const h=make(),j=await open(h);h.advance();assert.equal(h.host.propose({token:j.token,events:'过期'}).ok,false)
})
test('native bridge targets active workspace without inspecting content, refuses retained drafts, never sends',async()=>{
 const str=fs.readFileSync(new URL('../lib/client.js',import.meta.url),'utf8'),src=str.slice(str.indexOf('    async function openRememlifeAgentDraft'),str.indexOf('    function RecallAgentLaunch'))
 const bridge=vm.runInNewContext('('+src.trim()+')')
 const history=[],write=(result)=>({get:(key)=>({uiWorkspace:{openWorkspace:async(id,f)=>{history.push(id);f('blank')}},workspaces:{list:{getSnapshot:()=>({items:[{workspaceId:'other',sessionIds:['old']},{workspaceId:'main',sessionIds:['active']}]})}},sessions:{retainInfo:id=>({getSnapshot:()=>({retainedBy:id==='active'?{mainView:1}:{}})}),binding:id=>({id})},conversation:{input:{requestDraftInitialization:(b,opt)=>{history.push([b.id,opt.prompt,opt.whenDraftExists]);return result}}}})[key]})
 assert.equal((await bridge(write('applied'),'hello')).ok,true);assert.deepEqual(history,['main',['blank','hello','keep']]);assert.equal((await bridge(write('preserved'),'new')).ok,false)
})

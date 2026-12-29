import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {refreshMemoryIndex,selectMemoryContext,readSelectedMemoryContext,resolveMemoryEvidence} from '../lib/memory-index.js'
import {canSymlink} from './_symlink.mjs'
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rememlife-summaries-')),root=path.join(dir,'archive'),home=path.join(dir,'dsh-home'),old=process.env.DSH_HOME
 process.env.DSH_HOME=home
 t.after(()=>{if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old;fs.rmSync(dir,{recursive:true,force:true})})
 for(const folder of ['raw','interviews','chat'])fs.mkdirSync(path.join(root,folder),{recursive:true})
 const put=(f,txt)=>fs.writeFileSync(path.join(root,f),txt),state={diaryDir:root}
 const sync=()=>{const r=refreshMemoryIndex(state,state);assert.equal(r.ok,true,r.message);return r}
 const sel=(files,extra={})=>readSelectedMemoryContext(state,{...state,files,...extra})
 return {dir,root,home,put,state,sync,sel}
}
test('hash each file; reuse unmoved content, detect same-size corrections, purge removed records, preserve raw, resolve versions',t=>{
 const {root,home,put,state,sync,sel}=fixture(t),file='raw/2026-02-03.md',before='# 那天\r\n我们一起去了河边。\r\n我有点开心。',after=before.replace('河边','山上')
 put(file,before);put('raw/second.md','# 另一天\n我们在小镇散步。')
 const a=sync();assert.equal(a.changes.added,2);assert.equal(a.index.entries[file].section.recordedAt,'2026-02-03');assert.equal(a.index.entries['raw/second.md'].section.recordedAt,'')
 assert.equal(a.index.entries[file].section.feelings.length,1)
 const e=a.index.entries[file].section.observations[0]
 assert.equal(before.replace(/\r\n/g,'\n').slice(e.start,e.end),e.quote)
 assert.equal(resolveMemoryEvidence(state,{...state,file,id:e.id,sourceRevision:a.index.entries[file].section.sourceRevision}).ok,true)
 assert.equal(fs.readFileSync(path.join(root,file),'utf8'),before)
 const b=sync();assert.equal(b.changes.reused,2);assert.equal(b.written,false)
 const ctx=sel([file]);const st=fs.statSync(path.join(root,file));put(file,after);fs.utimesSync(path.join(root,file),st.atime,st.mtime)
 const c=sync();assert.equal(c.changes.updated,1);assert.equal(c.changes.reused,1)
 assert.notEqual(sel([file]).contextRevision,ctx.contextRevision)
 assert.equal(resolveMemoryEvidence(state,{...state,file,id:e.id,sourceRevision:a.index.entries[file].section.sourceRevision}).ok,false)
 fs.unlinkSync(path.join(root,file));const d=sync()
 assert.equal(d.changes.removed,1);assert.equal(d.index.entries[file],undefined)
 const persisted=fs.readFileSync(path.join(home,'rememlife','summary-cache',d.index.archiveKey,'index.json'),'utf8')
 assert.doesNotMatch(persisted,/河边|山上|有点开心/)
 const gone=sel([file]);assert.equal(gone.partial,true);assert.equal(gone.items.length,0)
})
test('preserve chat speakers and recall answers; owner aliases explicit; quotes, questions and dreams are not narrator feelings',t=>{
 const {put,state,sync,sel}=fixture(t)
 put('chat/a.md','---\nsource: chat\ndate: 2026-05-03\n---\n# 聊天\n2026-05-03 09:20 阿木：我很难过。\n    我：我很开心。\n2026-05-03 09:21 小榆：我很紧张。\n我：我很兴奋。')
 put('interviews/a.md','---\nsource: recall\ndate: 2026-06-01\n---\n# 回忆\n**问：你是否已经搬家了？**\n答：我还没搬家。\n**问：你觉得很难受吗？**\n答：我很放松。')
 put('raw/q.md','# 引述\n她说：“我很失落。”\n她告诉我：\n我很委屈。\n如果我很烦，就走一走。')
 let a=sync();assert.equal(a.index.entries['chat/a.md'].section.feelings.length,0)
 put('rememlife.config.json',JSON.stringify({selfChatSpeakers:['小榆']}))
 a=sync();assert.equal(a.changes.updated,1);const chat=a.index.entries['chat/a.md'].section
 assert.deepEqual(chat.feelings.map(e=>[e.quote,e.speaker,e.attribution,e.messageDate]),[['我很紧张。','小榆','owner_chat_declared','2026-05-03']])
 assert.ok(chat.observations.every(e=>e.attribution==='named_chat_speaker'))
 assert.ok(chat.observations.filter(e=>e.quote.includes('开心')).every(e=>e.speaker==='阿木'))
 assert.match(JSON.stringify(a.index.entries['interviews/a.md']),/我还没搬家/);assert.doesNotMatch(JSON.stringify(a.index.entries['interviews/a.md']),/已经搬家|难受吗/)
 assert.deepEqual(a.index.entries['interviews/a.md'].section.feelings.map(e=>e.attribution),['owner_recall_answer'])
 assert.equal(a.index.entries['raw/q.md'].section.feelings.length,0)
 assert.doesNotMatch(sel(['chat/a.md']).overview.text,/我很放松/)
 assert.notEqual(sel(['chat/a.md']).contextRevision,sel(['interviews/a.md']).contextRevision)
})
test('bounded context and stable preview: empty selection means none; disallowed and retracted sources never contribute',t=>{
 const {root,put,state,sel,sync}=fixture(t)
 for(let i=0;i<8;i++)put('raw/2026-01-0'+(i+1)+'.md','# 合成日记'+i+'\n今天我们一起完成了第'+i+'项小任务。\n我有点紧张。')
 put('raw/disjoint.md','# 特别来源\n专属于其余档案的不可见标记。')
 assert.equal(sel([]).items.length,0)
 const files=['raw/2026-01-01.md','raw/2026-01-02.md'];const scoped=sel(files)
 put('raw/disjoint.md','# 不相关变化\n不应动摇所选来源的许可版本。')
 assert.equal(sel(files).contextRevision,scoped.contextRevision)
 assert.equal(sel(files,{kinds:['chat']}).items.length,0)
 assert.equal(sel(['../../private.md']).ok,false);assert.equal(sel(['raw/../a.md']).ok,false)
 const all=sync();const cap=selectMemoryContext(all.index,{maxChars:650,maxSources:16})
 assert.ok(JSON.stringify(cap).length<=650);assert.doesNotMatch(JSON.stringify(scoped),/特别来源|不可见标记/)
 assert.equal(readSelectedMemoryContext(state,{diaryDir:path.join(root,'other'),files}).ok,false)
 assert.equal(refreshMemoryIndex(state,{...state,files}).ok,false)
})
test('unsafe or unreadable revision withheld instead of stale, generated files ignored; cache corruption rebuilt, archive A/B isolated',t=>{
 const {dir,root,home,put,state,sync,sel}=fixture(t)
 put('raw/n.md','# 当前原文\n今天我们一起上山看日出。')
 put('raw/AGENTS.md','# 不是来源');put('raw/profile.md','# 不是来源')
 put('chat/generated.md','# not a chat import\nGenerated event must not enter the summary')
 const a=sync();assert.equal(a.index.partial,true);assert.deepEqual(Object.keys(a.index.entries),['raw/n.md'])
 const cache=path.join(home,'rememlife','summary-cache',a.index.archiveKey,'index.json')
 fs.writeFileSync(cache,'{bad cache');const b=sync();assert.equal(b.recovered,true)
 fs.writeFileSync(path.join(root,'raw/n.md'),Buffer.from([0xfe,0xff,0,0]));const c=sync();assert.equal(c.changes.withheld,1);assert.deepEqual(c.index.entries,{})
 assert.doesNotMatch(fs.readFileSync(cache,'utf8'),/看日出/)
 fs.writeFileSync(path.join(dir,'private.md'),'# outside\n不得出现的东西。')
 const blocked=[]
 if (canSymlink(root)) { fs.symlinkSync(path.join(dir,'private.md'),path.join(root,'raw/link.md'));blocked.push('raw/link.md') }
 try { fs.linkSync(path.join(dir,'private.md'),path.join(root,'raw/hardlink.md'));blocked.push('raw/hardlink.md') } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e }
 assert.equal(sel(blocked).items.length,0)
 const other=path.join(dir,'archiveB');fs.mkdirSync(other);fs.writeFileSync(path.join(other,'n.md'),'# 完全不同的档案\n今天去了另一片海边。')
 const bs={diaryDir:other},second=refreshMemoryIndex(bs,bs)
 assert.equal(second.ok,true);assert.notEqual(a.index.archiveKey,second.index.archiveKey);assert.match(JSON.stringify(second.index),/另一片海边/)
 assert.doesNotMatch(JSON.stringify(second.index),/看日出|不得出现/)
 fs.writeFileSync(path.join(path.dirname(cache),'refresh.lock'),'held');assert.equal(refreshMemoryIndex(state,state).ok,false);assert.equal(fs.existsSync(cache),true)
})
test('CLI uses explicit archive only, local concise whole digest, zero write to archive',t=>{
 const {root,home,put}=fixture(t);put('raw/s.md','# 旅行\n我们一起参加了社区春游。')
 const original=fs.readFileSync(path.join(root,'raw/s.md'))
 const run=spawnSync(process.execPath,[fileURLToPath(new URL('../lib/memory-index-cli.js',import.meta.url)),'--archive',root],{encoding:'utf8',env:{...process.env,DSH_HOME:home}})
 assert.equal(run.status,0,run.stderr);const v=JSON.parse(run.stdout);assert.match(v.overview.text,/参加了社区春游/)
 assert.equal(v.changes.added,1);assert.deepEqual(fs.readFileSync(path.join(root,'raw/s.md')),original)
})
test('reviewed agent-recollection quotes the two reviewed sections only, never claims direct speech',t=>{
 const {put,sel}=fixture(t),file='interviews/review.md'
 put(file,'---\nsource: recall\nrecord_type: agent-recollection\n---\n# 四季\n## 聊到的事\n两人在河边碰面。\n## 当时的感受\n回忆里提到当时有些不自在。\n## 线索来源\n答：不是本人原话，不应复制进摘要。\n## 其他段落\n不要把未经审阅的提示语当记录。')
 const p=sel([file]);assert.equal(p.items[0].observations[0].attribution,'reviewed_recollection_events')
 assert.equal(p.items[0].feelings[0].attribution,'reviewed_recollection_feelings');assert.equal(p.overview.links[1].channel,'reviewed_feeling')
 assert.match(p.overview.text,/已审阅回忆摘要/);assert.doesNotMatch(JSON.stringify(p),/第一人称感受|不应复制|未经审阅/)
})

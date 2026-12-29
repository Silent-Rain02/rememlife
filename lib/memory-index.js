/**
 * Opt-in local two-level memory: versioned source extracts + cross-source digest.
 * Never calls a provider. No automatic rebuilds, no hidden-corpus retrieval.
 * No "world state" or historical replay claims. Offsets are UTF-16 into LF text.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash,randomUUID } from 'node:crypto'
import { parseDateFromText, parseFrontMatter } from './core.js'
import { assertArchiveDir,readArchiveRegular,isDiaryBasename } from './archive-reader.js'

const VERSION='extractive-memory/2', MAX_FILES=3000, MAX_CHARS=64*1024*1024
const KINDS=['diary','chat','recall']
const hash=s=>createHash('sha256').update(s).digest('hex')
const safeErr=message=>({ok:false,message})
const emotion=/^(?:今天|刚才|当时|现在|那天)?[，, ]*我(?:觉得|感到|感觉|心里|自己)?(?:很|挺|有点|有些|特别|十分|非常|真|真的|太|有些许|不太|不)?(?:开心|高兴|难过|伤心|生气|紧张|焦虑|担心|害怕|害羞|失落|孤独|疲惫|委屈|兴奋|轻松|安心|放松|感动|累|烦|压力很大)/
const reported=/[「」『』“”"‘’<>]|(?:他说|她说|对方说|朋友说|听说|据说|梦到|梦见|假如|假设|如果|转述|发来|写道|告诉我)/
const event=/一起|完成|见面|见到|参加|练习|搬到|收到|谈到|决定|告别|回到|去了|来到|开始|做完|学会|分享|看完|吃饭|散步|做了|聊了/
const sensitive=/(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?86[- ]?)?1[3-9](?:[- ]?\d){9}(?!\d)|(?:收件地址|家庭住址|收货地址|手机号|身份证|银行卡|验证码|密钥|转账金额|支付密码|微信号)|(?:\d+号楼|\d+单元|\d{2,5}室)|sk-[a-z0-9_-]{12,})/iu
const validDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s
function recorded(fm,name) {
  if(validDay(fm.date))return fm.date
  if(/^20\d\d-(?:0[1-9]|1[0-2])$/.test(fm.date||''))return fm.date
  // Only an explicit year; no inferred year or sorting date for unknown records.
  const p=parseDateFromText(name,2000)
  return !p||p.source==='monthday'?'':p.confidence==='approx'?p.date.slice(0,7):p.date
}
const fold=s=>String(s||'').normalize('NFKC').toLowerCase()
function hexKey(value){return hash(value).slice(0,32)}
function sourceRoot(state,req) {
  if(!state?.diaryDir||req?.diaryDir!==state.diaryDir||!path.isAbsolute(state.diaryDir))throw Error('archive mismatch')
  const declared=path.resolve(state.diaryDir),ds=fs.lstatSync(declared)
  if(ds.isSymbolicLink()||!ds.isDirectory())throw Error('unsafe root')
  const root=fs.realpathSync.native(declared),st=assertArchiveDir(root)
  return {root,key:hexKey(JSON.stringify([root,st.dev,st.ino]))}
}
function optStat(loc){try{return fs.lstatSync(loc)}catch(e){if(e.code==='ENOENT')return null;throw e}}
function fileList(state,req,selected) {
  const {root,key}=sourceRoot(state,req),files=[],issues=[]
  const rawPresent=!!optStat(path.join(root,'raw'))
  const scopes=[[rawPresent?'raw':'','diary'],['chat','chat'],['interviews','recall']]
  const selectedSet=selected?new Set(selected):null
  for(const [folder,kind] of scopes){
    if(selectedSet&&Array.isArray(req.kinds)&&!req.kinds.includes(kind))continue
    const prefix=folder?folder+'/':''
    if(selectedSet&&![...selectedSet].some(f=>f.startsWith(prefix)&&!f.slice(prefix.length).includes('/'))) continue
    const dir=path.join(root,folder)
    try{
      if(!optStat(dir))continue
      assertArchiveDir(dir)
      const names=fs.readdirSync(dir).sort()
      for(const name of names){
        const file=prefix+name
        if(!isDiaryBasename(name)||selectedSet&&!selectedSet.has(file))continue
        if(state.configPath && path.resolve(state.configPath)===path.join(dir,name))continue
        files.push({file,dir,name,kind})
      }
    }catch{issues.push({kind,reason:'unreadable-directory'})}
  }
  return {root,key,files,issues}
}
function speakerPolicy(root) {
  // Explicitly declared aliases only. A label "我" in an import does not prove identity.
  try{const v=JSON.parse(readArchiveRegular(root,'rememlife.config.json',1024*1024)).selfChatSpeakers
    return [...new Set((Array.isArray(v)?v:[]).filter(x=>typeof x==='string'&&x.trim()&&x.length<=48).map(x=>fold(x.trim())))].sort().slice(0,32)
  }catch{return []}
}
function titleOf(text,name){
  const title=text.match(/^#{1,3}\s+(.{1,180})$/m)?.[1]||path.basename(name,path.extname(name))
  return title.slice(0,100)
}
function *segments(line,base) {
  // Keep propositions whole. Long single sentences are omitted rather than clipped across a negation.
  for(const m of line.matchAll(/[^。！？!?\n]+[。！？!?]*/gu)){
    const q=m[0].trim();if(q.length<4||q.length>220||sensitive.test(q))continue
    yield {quote:q,start:base+m.index+m[0].indexOf(q),end:base+m.index+m[0].indexOf(q)+q.length}
  }
}
function choose(candidates,limit,totalChars){
  const picked=[],seen=new Set()
  let n=0
  // Rotate across the document rather than always selecting the first lines.
  for(let band=0;band<4;band++){
    const pool=candidates.filter(c=>Math.min(3,Math.floor(c.start*4/Math.max(totalChars,1)))===band).sort((a,b)=>b.score-a.score||a.start-b.start)
    for(const c of pool){
      const k=c.attribution+'|'+c.speaker+'|'+c.quote
      if(!seen.has(k)){seen.add(k);picked.push(c);n++;break}
    }
    if(n===limit)break
  }
  for(const c of [...candidates].sort((a,b)=>b.score-a.score||a.start-b.start)){
    if(picked.length>=limit)break
    const k=c.attribution+'|'+c.speaker+'|'+c.quote
    if(!seen.has(k)){seen.add(k);picked.push(c)}
  }
  return picked.sort((a,b)=>a.start-b.start).map(({score,...e})=>e)
}
function summarize(file,kind,text,revision,aliases) {
  const {data,body}=parseFrontMatter(text)
  if(kind==='diary'&&(/^(chat|recall|model|rule|rules|generated)$/i.test(data.source||'')||/^rememlife(?:-|\/)/i.test(data.schema||'')))throw Error('not raw')
  if(kind!=='diary'&&data.source!==kind)throw Error('not supported import')
  const offset=text.length-body.length,title=titleOf(body,file)
  let speaker='',attribution='',reportedOnPrevious=false,chatTime=''
  const reviewed=kind==='recall'&&data.record_type==='agent-recollection'
  let reviewSection=''
  const observations=[],feelings=[]
  // Bounded reservoir per region: a long file cannot crowd out its end or exhaust memory.
  const pools=[[],[],[],[]],moods=[[],[],[],[]]
  const retain=(bins,c)=>{
    const bin=bins[Math.min(3,Math.floor(c.start*4/Math.max(1,text.length)))]
    if(bin.length<24)bin.push(c)
    else{let worst=0;for(let i=1;i<bin.length;i++)if(bin[i].score<bin[worst].score)worst=i
      if(c.score>bin[worst].score)bin[worst]=c}
  }
  for(const raw of body.matchAll(/[^\n]+|\n/g)){
    if(raw[0]==='\n')continue
    let line=raw[0],base=offset+raw.index,explicit=false
    if(reviewed&&/^\s*#/.test(line)){
      const label=/^##\s+(聊到的事|当时的感受)\s*$/.exec(line)
      reviewSection=label?.[1]||'';continue
    }
    if(!line.trim()||/^\s*(?:#|>|---|\x60\x60\x60)/.test(line))continue
    if(kind==='chat'){
      if(line.startsWith('    ')){if(!speaker)continue;base+=4;line=line.slice(4)}
      else{
        const m=/^(?:(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\s+)?([^\s：:][^：:\n]{0,45})[：:]\s*/.exec(line)
        if(!m){speaker='';continue}
        speaker=m[2].trim();chatTime=validDay(m[1])?m[1]:''
        attribution=aliases.includes(fold(speaker))?'owner_chat_declared':'named_chat_speaker'
        base+=m[0].length;line=line.slice(m[0].length)
      }
      explicit=attribution==='owner_chat_declared'
    }else if(reviewed){
      if(!reviewSection)continue
      attribution=reviewSection==='当时的感受'?'reviewed_recollection_feelings':'reviewed_recollection_events'
      speaker='';explicit=false
    }else if(kind==='recall'){
      // Generated recap formats have no "答：" unless they reproduce a user answer.
      // Don't ingest questions, assistant interpretations or prose following the answer.
      const m=/^答[：:]\s*/.exec(line);if(!m)continue
      base+=m[0].length;line=line.slice(m[0].length);attribution='owner_recall_answer';speaker='本人';explicit=true
    }else{attribution='diary_narration';speaker='';explicit=!reportedOnPrevious}
    const direct=explicit&&!reported.test(line),pieces=segments(line,base)
    for(const e of pieces){
      const selfMood=reviewed?reviewSection==='当时的感受':direct&&emotion.test(e.quote)
      const c={...e,id:hexKey(JSON.stringify([file,revision,e.start,e.end])),attribution,speaker,
        ...(kind==='chat'&&chatTime?{messageDate:chatTime}:{}),score:(event.test(e.quote)?5:0)+(e.quote.length>=12?2:0)+(e.quote.length<=110?1:0)}
      if(selfMood)retain(moods,c);else retain(pools,c)
    }
    reportedOnPrevious=/(?:他说|她说|告诉我|写道|转述|说)[：:]?\s*$/.test(line)
  }
  observations.push(...choose(pools.flat(),4,text.length));feelings.push(...choose(moods.flat(),2,text.length))
  return {file,kind,title,sourceRevision:revision,recordedAt:recorded(data,file),observations,feelings}
}
function validCached(old,raw,identity){
  if(!old||old.key!==identity||!old.section||old.digest!==hash(JSON.stringify(old.section))||!Array.isArray(old.section.observations)||!Array.isArray(old.section.feelings))return false
  return [...old.section.observations,...old.section.feelings].every(x=>Number.isSafeInteger(x.start)&&Number.isSafeInteger(x.end)&&x.start>=0&&x.end>=x.start&&raw.slice(x.start,x.end)===x.quote)
}
function scan(state,req,old={},selected=null){
  const {root,key,files,issues}=fileList(state,req,selected)
  const aliases=speakerPolicy(root),entries={},changes={added:0,updated:0,reused:0,removed:0,withheld:0},oldFiles=new Set(Object.keys(old))
  let chars=0
  for(let i=0;i<files.length;i++){
    const f=files[i]
    if(i>=MAX_FILES||chars>=MAX_CHARS){issues.push({reason:'scan-budget',remaining:files.length-i});break}
    oldFiles.delete(f.file)
    try{
      const text=readArchiveRegular(f.dir,f.name);chars+=text.length
      const rev=hash(f.file+'\0'+text),identity=hash(JSON.stringify([VERSION,rev,f.kind,f.kind==='chat'?aliases:[]]))
      const prev=Object.hasOwn(old,f.file)?old[f.file]:null
      if(validCached(prev,text,identity)&&prev.section.sourceRevision===rev&&prev.section.file===f.file&&prev.section.kind===f.kind){entries[f.file]=prev;changes.reused++;continue}
      const section=summarize(f.file,f.kind,text,rev,aliases)
      entries[f.file]={key:identity,section,digest:hash(JSON.stringify(section))}
      changes[prev?'updated':'added']++
    }catch{issues.push({file:f.file,reason:'source-unavailable'});if(Object.hasOwn(old,f.file))changes.withheld++}
  }
  // A source not present in a complete enumeration has disappeared; never retain its former text.
  // If enumeration was truncated/failed, evictions are withheld, not certified deletions.
  changes[issues.some(i=>i.reason==='scan-budget'||i.reason==='unreadable-directory')?'withheld':'removed']+=oldFiles.size
  if(selected)for(const f of selected)if((!Array.isArray(req.kinds)||req.kinds.includes(f.startsWith('chat/')?'chat':f.startsWith('interviews/')?'recall':'diary'))&&!Object.hasOwn(entries,f)&&!issues.some(e=>e.file===f))issues.push({file:f,reason:'source-not-selected-or-gone'})
  return {index:{schema:VERSION,archiveKey:key,entries,partial:!!issues.length,issues},changes}
}
function checkDir(loc){fs.mkdirSync(loc,{recursive:true,mode:0o700});return assertArchiveDir(fs.realpathSync.native(loc))}
function cacheHome(root,key){
  const base=path.resolve(process.env.DSH_HOME||path.join(os.homedir(),'.dsh'))
  const target=path.join(base,'rememlife','summary-cache',key),rel=path.relative(root,target)
  if(rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)))throw Error('cache inside archive')
  checkDir(base);const real=fs.realpathSync.native(base)
  if(real!==base)throw Error('unsafe cache root')
  let loc=base
  for(const part of ['rememlife','summary-cache',key]){loc=path.join(loc,part);if(!optStat(loc))try{fs.mkdirSync(loc,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}assertArchiveDir(loc)}
  return loc
}
export function refreshMemoryIndex(state,req={}){
  let fd,lock,dir,tmp
  if(req.files!==undefined||req.kinds!==undefined)return safeErr('全档案更新不接受局部授权；请使用所选来源预览。')
  try{
    const {root,key}=sourceRoot(state,req)
    dir=cacheHome(root,key);lock=path.join(dir,'refresh.lock')
    fd=fs.openSync(lock,'wx',0o600);fs.writeFileSync(fd,String(process.pid))
    let old={},recovered=false
    if(optStat(path.join(dir,'index.json')))try{
      const prev=JSON.parse(readArchiveRegular(dir,'index.json',32*1024*1024))
      if(prev.schema===VERSION&&prev.archiveKey===key&&prev.entries&&typeof prev.entries==='object'&&!Array.isArray(prev.entries))old=prev.entries;else recovered=true
    }catch{recovered=true}
    const result=scan(state,req,old)
    const output=JSON.stringify(result.index)
    if(Buffer.byteLength(output)>32*1024*1024)return safeErr('索引超过本版单档案容量；未写入，请缩小档案。')
    // No rewrite if content, evidence, and error/coverage status are unchanged.
    let identical=false
    if(!recovered&&Object.keys(old).length)try{identical=readArchiveRegular(dir,'index.json',32*1024*1024)===output}catch{}
    if(!identical){
      tmp=path.join(dir,'index-'+randomUUID()+'.tmp')
      fs.writeFileSync(tmp,output,{flag:'wx',mode:0o600});fs.renameSync(tmp,path.join(dir,'index.json'));tmp=null
    }
    return {ok:true,...result,recovered,written:!identical}
  }catch(e){
    if(e.code==='EEXIST')return safeErr('已有档案摘要更新进行中；请稍后重试。')
    return safeErr('档案或本地摘要缓存不可安全访问，本次没有可用摘要。')
  }finally{if(tmp)try{fs.unlinkSync(tmp)}catch{};if(fd!==undefined){try{fs.closeSync(fd)}catch{};try{fs.unlinkSync(lock)}catch{}}}
}

function intOpt(v,def,min,max){return Number.isInteger(v)?Math.max(min,Math.min(max,v)):def}
function pickRange(rows,n){
  if(rows.length<=n)return rows
  if(n===1)return rows.slice(-1)
  return Array.from({length:n},(_,i)=>rows[Math.round(i*(rows.length-1)/(n-1))])
}
function cite(row,e){return [row.recordedAt||'记录时间未标注',row.kind==='chat'?'聊天 · '+(e.speaker||'未署名'):e.attribution.startsWith('reviewed_recollection_')?'已审阅回忆摘要':row.kind==='recall'?'口述':'日记'].join(' · ')}
function overviewOf(items){
  const links=[],lines=[]
  for(const r of items){
    const obs=r.observations?.[0],feeling=r.feelings?.[0]
    if(obs){lines.push(cite(r,obs)+'：「'+obs.quote+'」');links.push({file:r.file,evidenceId:obs.id,channel:'observation'})}
    if(feeling){lines.push(cite(r,feeling)+(feeling.attribution==='reviewed_recollection_feelings'?' · 摘要所记感受（非原话）：「':' · 第一人称感受：「')+feeling.quote+'」');links.push({file:r.file,evidenceId:feeling.id,channel:feeling.attribution==='reviewed_recollection_feelings'?'reviewed_feeling':'self_report'})}
  }
  return {text:lines.join('\n')||(items.length?'所选来源暂时没有适合摘录的原句。':'没有选中的可用来源。'),links}
}
export function selectMemoryContext(index,req={}) {
  if(index?.schema!==VERSION||!index.entries||typeof index.entries!=='object')return safeErr('摘要索引不可用。')
  for(const k of ['files','kinds'])if(Object.hasOwn(req,k)&&(!Array.isArray(req[k])||req[k].some(x=>typeof x!=='string')))return safeErr('来源范围无效。')
  const files=Array.isArray(req.files)?new Set(req.files):null,kinds=Array.isArray(req.kinds)?new Set(req.kinds):null
  if(kinds&&[...kinds].some(k=>!KINDS.includes(k)))return safeErr('来源类型无效。')
  const maxSources=intOpt(req.maxSources,6,1,16),maxChars=intOpt(req.maxChars,6500,600,16000)
  const terms=[...new Set(fold(req.query).trim().slice(0,100).split(/\s+/).filter(Boolean))]
  const all=Object.values(index.entries).filter(r=>(!files||files.has(r.section.file))&&(!kinds||kinds.has(r.section.kind)))
  const sorted=all.map(({section:s})=>s).sort((a,b)=>a.recordedAt.localeCompare(b.recordedAt)||a.file.localeCompare(b.file))
  const rank=r=>terms.reduce((s,t)=>s+(fold(r.title).includes(t)?3:0)+([...r.observations,...r.feelings].some(e=>fold(e.quote).includes(t))?1:0),0)
  const matched=terms.length?sorted.map((s,i)=>({s,i,n:rank(s)})).filter(x=>x.n).sort((a,b)=>b.n-a.n||b.i-a.i).map(x=>x.s):sorted
  const chosen=terms.length?matched.slice(0,maxSources):pickRange(matched,maxSources)
  const scopedIssues=(index.issues||[]).filter(e=>!e.file||!files||files.has(e.file))
  const revision=hash(JSON.stringify([VERSION,index.archiveKey,all.map(r=>[r.section.file,r.key]).sort(),[...(files||[])].sort(),[...(kinds||[])].sort(),terms,scopedIssues,maxSources,maxChars]))
  const packet={ok:true,contextRevision:revision,partial:!!scopedIssues.length,coverage:{available:all.length,matched:matched.length,included:0,omitted:matched.length},items:[],overview:overviewOf([])}
  const seal=()=>{packet.overview=overviewOf(packet.items);packet.coverage.included=packet.items.length;packet.coverage.omitted=matched.length-packet.items.length}
  // Keep at least a small, verifiable excerpt for as many sources as fit.
  for(const r of chosen){
    const mini={...r,observations:r.observations.slice(0,1),feelings:r.feelings.slice(0,1)}
    packet.items.push(mini);seal()
    if(JSON.stringify(packet).length>maxChars){
      if(mini.observations.length&&mini.feelings.length){mini.feelings=[];seal()}
      if(JSON.stringify(packet).length>maxChars){packet.items.pop();seal()}
    }
  }
  for(const mini of packet.items){
    const r=chosen.find(x=>x.file===mini.file)
    for(const which of ['observations','feelings'])for(const e of r[which].slice(mini[which].length)){
      mini[which].push(e);seal()
      if(JSON.stringify(packet).length>maxChars){mini[which].pop();seal();break}
    }
  }
  return packet
}
/** Strict consent boundary: inspect current selected source content only; no disk cache. */
export function readSelectedMemoryContext(state,req={}){
  if(req.kinds!==undefined&&(!Array.isArray(req.kinds)||req.kinds.some(k=>!KINDS.includes(k))))return safeErr('来源类型无效。')
  if(!Array.isArray(req.files)||req.files.length>32||req.files.some(x=>typeof x!=='string'||!x||x.length>320||x.startsWith('/')||x.split('/').includes('..')||x.includes('\\')))return safeErr('请明确选择至多 32 个档案内来源。')
  try{return selectMemoryContext(scan(state,req,{},[...new Set(req.files)]).index,req)}catch{return safeErr('档案已切换或不可安全读取。')}
}
/** Re-resolve an excerpt against this source version. Do not trust data from an old preview. */
export function resolveMemoryEvidence(state,req={}){
  if(typeof req.file!=='string'||typeof req.sourceRevision!=='string'||typeof req.id!=='string')return safeErr('缺少来源或版本。')
  try{
    const {index}=scan(state,req,{},[req.file])
    const s=index.entries[req.file]?.section
    if(!s||s.sourceRevision!==req.sourceRevision)return safeErr('来源已变更或撤回。')
    const e=[...s.observations,...s.feelings].find(e=>e.id===req.id)
    return e?{ok:true,file:s.file,title:s.title,sourceRevision:s.sourceRevision,...e}:safeErr('当前原文中没有这条摘录。')
  }catch{return safeErr('来源不可安全访问。')}
}

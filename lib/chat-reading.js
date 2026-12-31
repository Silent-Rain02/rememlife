/** Local, read-only projection of a deliberately exported chat memory package.
 * Raw diary/old timeline/portraits remain untouched. No model calls or writes.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { assertArchiveDir, readArchiveRegular, readDiarySource } from './archive-reader.js'

const SCHEMA = 'rememlife/chat-reading-v1'
const DIR = 'chat-memory', NAME = 'reading.json'
const MAX = 8 * 1024 * 1024
const LIMIT_EVENTS = 2000, LIMIT_MESSAGES = 20000
const MODES = new Set(['stated','intended','attributed','uncertain','opinion'])
const nonempty = (v,n=2000) => typeof v==='string' && v.trim().length>0 && v.length<=n && !v.includes('\0')
const idValid = v => nonempty(v,160) && !/[\u0000-\u001f]/.test(v)
const dateValid = v => v == null || nonempty(v,120)
const array = v => Array.isArray(v)
function conversationLabel(value) {
  const name=String(value||'').split('|').at(-1)
  return /[\\/]/.test(name)||(/^[0-9a-f-]{12,}$/i.test(name))||(/^source[_:-]/i.test(name))?'聊天记录':name||'聊天记录'
}
const unique = v => new Set(v).size===v.length
const require = (yes) => { if (!yes) throw new Error('invalid reading package') }

function readPackage(state,req) {
  require(state?.diaryDir && path.isAbsolute(state.diaryDir) && req?.diaryDir===state.diaryDir)
  const root=path.resolve(state.diaryDir)
  assertArchiveDir(root)
  const dir=path.join(root,DIR)
  let st
  try { st=fs.lstatSync(dir) } catch (err) { if(err.code==='ENOENT')return null;throw err }
  require(st.isDirectory()&&!st.isSymbolicLink())
  assertArchiveDir(dir)
  try { fs.lstatSync(path.join(dir,NAME)) } catch(err) { if(err.code==='ENOENT')return null;throw err }
  const raw=readArchiveRegular(dir,NAME,MAX), revision=createHash('sha256').update(raw).digest('hex')
  const data=JSON.parse(raw)
  require(data?.schema===SCHEMA && array(data.messages) && data.messages.length<=LIMIT_MESSAGES && array(data.events) && data.events.length<=LIMIT_EVENTS)
  const messages=new Map()
  for(const m of data.messages) {
    require(idValid(m?.id)&&!messages.has(m.id)&&nonempty(m.conversation_id,250)&&dateValid(m.time)&&nonempty(m.speaker,160)&&nonempty(m.text,20000))
    messages.set(m.id,{id:m.id,conversation_id:m.conversation_id,time:m.time||'',speaker:m.speaker,text:m.text})
  }
  const eventIds=new Set(), statementIds=new Set(), events=[]
  for(const e of data.events) {
    require(idValid(e?.id)&&!eventIds.has(e.id)&&nonempty(e.title,250)&&dateValid(e.event_time)&&array(e.statements)&&e.statements.length>0&&e.statements.length<=80)
    eventIds.add(e.id)
    require(e.visibility==='staged'||e.visibility==='timeline')
    const statements=e.statements.map(s=>{
      require(idValid(s?.id)&&!statementIds.has(s.id)&&nonempty(s.subject,160)&&nonempty(s.stated_by,160)&&MODES.has(s.modality)&&dateValid(s.event_time)&&nonempty(s.text)&&array(s.evidence)&&s.evidence.length>0&&s.evidence.length<=100&&unique(s.evidence)&&s.evidence.every(x=>messages.has(x)))
      statementIds.add(s.id)
      return {id:s.id,subject:s.subject,stated_by:s.stated_by,modality:s.modality,event_time:s.event_time||null,text:s.text,evidence:s.evidence}
    })
    let link=null
    if(e.link!=null) {
      const l=e.link
      require(idValid(l?.timeline_id)&&nonempty(l.diary_file,250)&&nonempty(l.diary_quote,1000)&&array(l.supplements)&&unique(l.supplements)&&l.supplements.every(x=>statements.some(s=>s.id===x)))
      link={timeline_id:l.timeline_id,diary_file:l.diary_file,diary_quote:l.diary_quote,supplements:l.supplements}
    }
    events.push({id:e.id,title:e.title,event_time:e.event_time||null,visibility:e.visibility,statements,link})
  }
  return {revision,messages,events,dir}
}


// A deliberately supplied second projection, bound to the exact normalized
// reading revision. It never replaces established diary, portrait or timeline files.
// The only raw evidence returned to the UI is through an explicit source click.
const SUMMARY_SCHEMA='chat-memory-summary/v1', SUMMARY_NAME='summary.json'
const FACETS=new Set(['role','experience','preference','activity','relationship','self_report','change'])
const sourceRange=(p,evidence)=>{
  const days=[...new Set(evidence.map(id=>p.messages.get(id).time||'').map(x=>x.slice(0,10)).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)))].sort()
  return {record_first:days[0]||'',record_range:days[0]?(days.at(-1)===days[0]?days[0]:days[0]+' 至 '+days.at(-1)):''}
}
function readSummary(p) {
  if(!p)return {available:false}
  try { fs.lstatSync(path.join(p.dir,SUMMARY_NAME)) } catch(err) {
    if(err.code==='ENOENT')return {available:false}
    return {available:false,status:'invalid'}
  }
  try {
    const raw=readArchiveRegular(p.dir,SUMMARY_NAME,4*1024*1024),revision=createHash('sha256').update(raw).digest('hex')
    const d=JSON.parse(raw)
    require(d?.schema===SUMMARY_SCHEMA)
    if(d.reading_sha256!==p.revision)return {available:false,status:'stale'}
    require(array(d.people)&&d.people.length>0&&d.people.length<=200&&array(d.episodes)&&d.episodes.length<=500&&array(d.portraits)&&d.portraits.length<=200)
    const people=new Map(),sources=new Map()
    for(const x of d.people) {
      require(idValid(x?.person_id)&&!people.has(x.person_id)&&nonempty(x.display_name,160)&&typeof x.is_owner==='boolean')
      people.set(x.person_id,{person_id:x.person_id,display_name:x.display_name,is_owner:x.is_owner})
    }
    require([...people.values()].filter(x=>x.is_owner).length===1)
    const checkEvidence=ids=>require(array(ids)&&ids.length>0&&ids.length<=200&&unique(ids)&&ids.every(id=>p.messages.has(id)))
    const addSource=(id,title,evidence)=>{
      sources.set(id,{title,evidence})
      return {sourceId:id,...sourceRange(p,evidence)}
    }
    const episodes=d.episodes.map((e,i)=>{
      require(nonempty(e?.title,250)&&nonempty(e.summary,2000)&&dateValid(e.event_time)&&array(e.person_ids)&&e.person_ids.length>0&&e.person_ids.length<=30&&unique(e.person_ids)&&e.person_ids.every(id=>people.has(id)))
      checkEvidence(e.evidence)
      return {title:e.title,summary:e.summary,event_time:e.event_time||null,person_ids:e.person_ids,...addSource('episode:'+i,e.title,e.evidence)}
    })
    const seen=new Set()
    const portraits=d.portraits.map((r,i)=>{
      require(idValid(r?.person_id)&&people.has(r.person_id)&&!seen.has(r.person_id)&&(r.overview==null||nonempty(r.overview,2000))&&array(r.items)&&r.items.length>0&&r.items.length<=50)
      seen.add(r.person_id)
      const person=people.get(r.person_id)
      const items=r.items.map((s,j)=>{
        require(s&&FACETS.has(s.facet)&&MODES.has(s.modality)&&nonempty(s.text,2000)&&dateValid(s.event_time))
        checkEvidence(s.evidence)
        return {facet:s.facet,text:s.text,modality:s.modality,event_time:s.event_time||null,...addSource('portrait:'+i+':'+j,person.display_name,s.evidence)}
      })
      const combined=[...new Set(r.items.flatMap(s=>s.evidence))]
      return {...person,overview:r.overview||null,items,...addSource('portrait:'+i,person.display_name,combined)}
    })
    return {available:true,revision,people:[...people.values()],episodes,portraits,sources}
  } catch {return {available:false,status:'invalid'}}
}
function summaryView(p) {
  const {sources,...view}=readSummary(p)
  return view
}

const fail = () => ({ok:false,message:'聊天片段暂时无法读取，请检查本地整理文件或刷新档案。'})
/** Link only if a deliberately selected diary quote still exists uniquely
 * and belongs to the exact, currently visible historical event. No similarity.
 */
export function readChatReading(state,req={},timeline=[]) {
  try {
    const p=readPackage(state,req)
    if(!p)return {ok:true,available:false,revision:null,events:[],summary:{available:false}}
    const events=p.events.map(e=>{
      const approved=e.visibility==='timeline' && e.statements.some(s=>s.modality==='stated')
      let timelineId=null,diary=null,supplements=[]
      if(e.link) {
        const t=timeline.find(x=>x.id===e.link.timeline_id)
        // An old/hidden or edited-away event must not become a duplicate card.
        if(t && (t.evidence||[]).some(x=>x.file===e.link.diary_file&&x.quote===e.link.diary_quote)) {
          const r=readDiarySource(state,{diaryDir:req.diaryDir,file:e.link.diary_file,quote:e.link.diary_quote})
          if(r.ok && r.match?.status==='unique') {
            timelineId=t.id
            diary={file:r.file,title:r.title,quote:e.link.diary_quote,date:r.date,sourceRevision:r.sourceRevision}
            supplements=e.link.supplements
          }
        }
      }
      const recordDates=[...new Set(e.statements.flatMap(s=>s.evidence.map(x=>p.messages.get(x).time)).map(x=>typeof x==='string'?x.slice(0,10):'').filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)))].sort()
      const recordFirst=recordDates[0]||'',recordLast=recordDates.at(-1)||''
      return {id:e.id,title:e.title,event_time:e.event_time,record_first:recordFirst,record_range:recordFirst?(recordLast===recordFirst?recordFirst:recordFirst+' 至 '+recordLast):'',statements:e.statements.map(s=>{
        const dates=[...new Set(s.evidence.map(x=>p.messages.get(x).time).filter(Boolean))]
        const conversations=[...new Set(s.evidence.map(x=>p.messages.get(x).conversation_id))]
        // Source labels are descriptions only; ids stay out of the visible UI.
        return {...s,sourceLabel:(dates[0]?dates[0].slice(0,10)+' · ':'')+(conversations.length===1?conversationLabel(conversations[0]):'相关聊天')}
      }),inTimeline:approved && (!e.link || !!timelineId),timelineId:approved?timelineId:null,diary:approved?diary:null,supplements:approved?supplements:[]}
    })
    return {ok:true,available:true,revision:p.revision,events,summary:summaryView(p)}
  } catch {return fail()}
}

/** The packet is re-read at call time, binding the click to the active
 * archive and unchanged revision. Neighbors stay within one conversation.
 */
export function readChatReadingSource(state,req={}) {
  try {
    const p=readPackage(state,req)
    if(!p || req.revision!==p.revision)return {ok:false,message:'聊天整理记录已变化，请返回并刷新。'}
    let title, evidence
    if(req.projectionId!==undefined || req.summaryRevision!==undefined) {
      // No caller-selected arbitrary message IDs; read the validated projection.
      const sum=readSummary(p)
      if(!sum.available || req.summaryRevision!==sum.revision)return {ok:false,message:'聊天回忆已变化，请返回并刷新。'}
      const entry=sum.sources.get(req.projectionId)
      if(!entry)return {ok:false,message:'这段回忆已移出整理记录。'}
      title=entry.title;evidence=entry.evidence
    } else {
      const event=p.events.find(e=>e.id===req.eventId)
      if(!event)return {ok:false,message:'这段聊天已移出整理记录。'}
      // Old single-statement callers remain supported. Never arbitrary raw IDs.
      const requested=req.statementIds!==undefined?req.statementIds:(req.statementId!==undefined?[req.statementId]:event.statements.map(s=>s.id))
      if(!array(requested)||!requested.length||requested.length>80||!unique(requested)||!requested.every(id=>event.statements.some(s=>s.id===id)))return {ok:false,message:'这段聊天已移出整理记录。'}
      title=event.title;evidence=event.statements.filter(s=>requested.includes(s.id)).flatMap(s=>s.evidence)
    }
    const cited=new Set(evidence), messageRows=[...p.messages.values()], show=new Set(cited)
    // preserve original export order; no fabricated cross-thread context.
    const byConversation=new Map()
    for(const m of messageRows){if(!byConversation.has(m.conversation_id))byConversation.set(m.conversation_id,[]);byConversation.get(m.conversation_id).push(m)}
    for(const rows of byConversation.values()) for(const [i,m] of rows.entries()) if(cited.has(m.id)){
      if(rows[i-1])show.add(rows[i-1].id)
      if(rows[i+1])show.add(rows[i+1].id)
    }
    const visible=messageRows.filter(m=>show.has(m.id))
    const offset=req.offset??0, limit=40
    if(!Number.isInteger(offset)||offset<0||offset>=visible.length)return {ok:false,message:'这页聊天已不存在，请返回重新打开。'}
    const items=visible.slice(offset,offset+limit).map(m=>({id:m.id,conversation_title:conversationLabel(m.conversation_id),time:m.time,speaker:m.speaker,text:m.text,cited:cited.has(m.id)}))
    return {ok:true,title,items,offset,total:visible.length,previousOffset:offset?Math.max(0,offset-limit):null,nextOffset:offset+items.length<visible.length?offset+items.length:null}
  } catch {return fail()}
}

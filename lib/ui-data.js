import { syncArchiveMemory } from './memory-sync.js'
import { readChatReading, readChatReadingSource } from './chat-reading.js'
/**
 * Host-side data layer for the rememlife web panel.
 *
 * Pure Node, no dsh imports, so it can be unit-tested and reused by any host.
 * Reads the lens artifacts written by runLens() and turns them into one JSON
 * snapshot the browser can render: person cards, relationship edges, timeline,
 * profile sections, open questions, and the user's lightweight review marks.
 *
 * Raw diaries stay read-only. Edits, personas, recall and imported chats live
 * alongside them; only settings and review marks live under DSH_HOME.
 */

import fs from 'node:fs'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { modelAdvisor } from './model-advisor.js'
import { modelGet, modelConfigure, modelTest, resolveRoute } from './model-router.js'
import { minimizePacket } from './model-privacy.js'
import { providerMessage } from './model-transport.js'
import { loadDiary, runLens, verifyOutput } from './core.js'
import { timelineId } from './identity.js'
import { readDiarySource, searchDiarySources } from './archive-reader.js'
import {
  PERSONA_FORMAT_VERSION, PERSONA_QUESTIONS, cleanPersonEdit as cleanPersonaEdit, cleanSelfEdit as cleanSelfPersonaEdit, normalizeAnswers, parseModelJson, personPersonaPrompts,
  personasFilePath, readPersonas, rulePersonPersona, ruleSelfPersona, selfPersonaPrompts, validatePersonModel,
  validateSelfModel, writePersonas,
} from './personas.js'
import { createRecallAgent } from './recall-agent.js'
import { archiveSource, findTopic, recallNext as recallNextStep, topicSummaries, writeRecallNote } from './recall.js'
import { writeChatNote } from './chat.js'

export const RELATION_LABELS = {
  partner: '伴侣',
  family: '家人',
  friend: '朋友',
  colleague: '同事/同行',
  other: '其他',
  user: '我',
}

export const TIMELINE_TYPE_LABELS = {
  move: '迁徙',
  milestone: '里程碑',
  conflict: '冲突',
  decision: '决定',
  relationship: '关系变化',
  other: '其他',
  // legacy labels (emotion / reflection / routine / event / goal are never shown)
  event: '事件',
  emotion: '情绪',
  reflection: '反思',
  routine: '日常',
  goal: '目标',
}
export const HIDDEN_TIMELINE_TYPES = ['emotion', 'reflection', 'routine', 'event', 'goal']
export const EDIT_TIMELINE_TYPES = ['move', 'milestone', 'conflict', 'decision', 'relationship', 'other']

const RELATION_COLORS = {
  partner: '#f43f5e',
  family: '#f59e0b',
  friend: '#6366f1',
  colleague: '#0d9488',
  other: '#64748b',
  user: '#111827',
}

export function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

export function lensDir() {
  return path.join(dshHome(), 'rememlife')
}

function statePath() {
  return path.join(lensDir(), 'state.json')
}

function hashKey(value) { return createHash('sha256').update(value).digest('hex').slice(0,32) }
function reviewsPath(dir) { return path.join(lensDir(),dir?'reviews-'+hashKey(path.resolve(dir))+'.json':'reviews.json') }
function questionKey(q) { return 'q-'+hashKey(JSON.stringify([q.question,q.basis||'',q.todo||''])) }
function legacyMarks(st) {
  if (!st.diaryDir || !st.outDir || readJson(statePath(),{}).reviewScopes) return {}
  const old=readJson(reviewsPath(),{})
  if(!Object.keys(old).length) return {}
  try {
    const qs=parseOpenQuestions(fs.readFileSync(path.join(st.outDir,'open_questions.md'),'utf8'))
    return Object.fromEntries(qs.filter(q=>old['q-'+q.no]).map(q=>[questionKey(q),old['q-'+q.no]]))
  } catch {return {}}
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

/** Persisted lens paths (configured from the UI or seeded on disk). */
export function readState() {
  const saved = readJson(statePath(), {})
  const envDir = process.env.DIARY_LENS_DIR || ''
  const diaryDir = String(saved.diaryDir || envDir || '')
  const outDir = String(saved.outDir || (diaryDir ? path.join(diaryDir, 'output-rules') : ''))
  const configPath = String(saved.configPath || (diaryDir ? path.join(diaryDir, 'rememlife.config.json') : ''))
  return {
    diaryDir,
    outDir,
    configPath,
    stateFile: statePath(),
    reviewsFile: reviewsPath(diaryDir),
  }
}

/** Blank form fields use archive defaults; omitted fields retain prior settings. */
export function saveState(patch = {}) {
  const cur = readState()
  const requested = typeof patch.diaryDir === 'string' ? patch.diaryDir.trim() : ''
  if (requested && !path.isAbsolute(requested)) throw new Error('请填写 DSH 主机上已存在的档案文件夹绝对路径')
  const diaryDir = requested ? path.resolve(requested) : cur.diaryDir
  if (!diaryDir || !fs.statSync(diaryDir,{throwIfNoEntry:false})?.isDirectory()) throw new Error('档案文件夹不存在，请检查主机上的路径')
  const changed = !cur.diaryDir || path.resolve(cur.diaryDir) !== diaryDir
  const resolveField = (key, fallback) => {
    const val=patch[key]
    if (typeof val === 'string' && val.trim()) return path.resolve(val.trim())
    return typeof val === 'string' || changed || !cur[key] ? path.join(diaryDir,fallback) : cur[key]
  }
  const next={diaryDir,outDir:resolveField('outDir','output-rules'),configPath:resolveField('configPath','rememlife.config.json'),reviewScopes:true}
  const oldMarks=legacyMarks(cur)
  fs.mkdirSync(lensDir(),{recursive:true})
  if (cur.diaryDir && !fs.existsSync(reviewsPath(cur.diaryDir)) && Object.keys(oldMarks).length)
    fs.writeFileSync(reviewsPath(cur.diaryDir),JSON.stringify(oldMarks,null,2)+'\n','utf8')
  fs.writeFileSync(statePath(),JSON.stringify(next,null,2)+'\n','utf8')
  return readState()
}

/** Review marks belong to a specific archive and question, not a list position. */
export function readReviews(diaryDir=readState().diaryDir) {
  if(!diaryDir) return {}
  const data=readJson(reviewsPath(diaryDir),null)
  if(data && typeof data==='object') return data
  const cur=readState()
  return cur.diaryDir && path.resolve(diaryDir)===path.resolve(cur.diaryDir)?legacyMarks(cur):{}
}

export function saveReview(req = {}) {
  const cur=readState()
  if(!cur.diaryDir) return {ok:false,message:'尚未打开档案'}
  let key=String(req.key||'').trim()
  if(/^q-\d{1,8}$/.test(key)) {
    try {
      const q=parseOpenQuestions(fs.readFileSync(path.join(cur.outDir,'open_questions.md'),'utf8')).find(q=>'q-'+q.no===key)
      key=q?questionKey(q):''
    } catch {key=''}
  }
  if (!key) return { ok: false, message: 'missing key' }
  const reviews = readReviews()
  const status = ['confirmed', 'ignored', 'open'].includes(req.status) ? req.status : 'open'
  if (status === 'open') delete reviews[key]
  else reviews[key] = { status, note: String(req.note || '').slice(0, 500), at: new Date().toISOString() }
  fs.mkdirSync(lensDir(), { recursive: true })
  fs.writeFileSync(reviewsPath(cur.diaryDir), JSON.stringify(reviews, null, 2) + '\n', 'utf8')
  return { ok: true, key, status, reviews }
}

/* --------------------------- person edits (overlay) ----------------------- */

/**
 * User edits live next to the diaries (`<diaryDir>/rememlife-edits.json`) so they
 * travel with the memory archive. Re-running the rule engine never touches it.
 * Anything present here overrides rule/model output; absent fields fall back.
 */
export const BASIC_FIELDS = [
  ['gender', '性别'],
  ['age', '年龄'],
  ['birthday', '生日'],
  ['city', '城市'],
  ['school', '学校'],
  ['org', '单位'],
  ['metWhen', '认识于'],
  ['metHow', '怎么认识'],
]
const EDIT_RELATIONS = ['partner', 'family', 'friend', 'colleague', 'other']
const EDIT_LIMITS = {
  name: 60, alias: 40, tagline: 160, tag: 24, impression: 1200, relationNote: 600,
  basic: 80, eventTitle: 120, eventPeriod: 40, eventDetail: 400,
}

export function editsFilePath(diaryDir) {
  return path.join(diaryDir, 'rememlife-edits.json')
}

export function readEdits(diaryDir) {
  const data = readJson(editsFilePath(diaryDir), {})
  return {
    schema: 'rememlife-edits/v1',
    people: data && data.people && typeof data.people === 'object' && !Array.isArray(data.people) ? data.people : {},
    timeline: data && data.timeline && typeof data.timeline === 'object' && !Array.isArray(data.timeline) ? data.timeline : {},
    timelineNew: Array.isArray(data.timelineNew) ? data.timelineNew.filter((x) => x && typeof x === 'object') : [],
    peopleNew: Array.isArray(data.peopleNew) ? data.peopleNew.filter((x) => x && typeof x === 'object' && x.id) : [],
  }
}

function writeEdits(diaryDir, edits) {
  const out = { schema: 'rememlife-edits/v1', people: edits.people || {} }
  if (edits.timeline && Object.keys(edits.timeline).length) out.timeline = edits.timeline
  if (Array.isArray(edits.timelineNew) && edits.timelineNew.length) out.timelineNew = edits.timelineNew
  if (Array.isArray(edits.peopleNew) && edits.peopleNew.length) out.peopleNew = edits.peopleNew
  fs.writeFileSync(editsFilePath(diaryDir), JSON.stringify(out, null, 2) + '\n', 'utf8')
}

function cleanStr(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max)
}

function cleanTagList(v, max, maxItems) {
  const raw = Array.isArray(v) ? v : String(v === undefined || v === null ? '' : v).split(/[,，、\n]/)
  const seen = new Set()
  const out = []
  for (const item of raw) {
    const s = cleanStr(item, max)
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
    if (out.length >= maxItems) break
  }
  return out
}

/** Merge one PATCH into the stored edit for a person. Only keys present in the patch change. */
export function cleanPersonEdit(patch, prev) {
  const cur = prev && typeof prev === 'object' ? { ...prev } : {}
  if (!patch || typeof patch !== 'object') return cur
  if ('name' in patch) {
    const v = cleanStr(patch.name, EDIT_LIMITS.name)
    if (v) cur.name = v
  }
  if ('relation' in patch && EDIT_RELATIONS.includes(patch.relation)) cur.relation = patch.relation
  if ('aliases' in patch) cur.aliases = cleanTagList(patch.aliases, EDIT_LIMITS.alias, 8)
  for (const key of ['tagline', 'impression', 'relationNote']) {
    if (key in patch) cur[key] = cleanStr(patch[key], EDIT_LIMITS[key])
  }
  if ('tags' in patch) cur.tags = cleanTagList(patch.tags, EDIT_LIMITS.tag, 8)
  if ('basics' in patch && patch.basics && typeof patch.basics === 'object') {
    const basics = { ...(cur.basics || {}) }
    for (const [key] of BASIC_FIELDS) {
      if (key in patch.basics) basics[key] = cleanStr(patch.basics[key], EDIT_LIMITS.basic)
    }
    cur.basics = basics
  }
  if ('events' in patch && Array.isArray(patch.events)) {
    cur.events = patch.events.slice(0, 40).map((ev, i) => {
      const e = ev && typeof ev === 'object' ? ev : {}
      return {
        id: cleanStr(e.id, 20) || `e${i + 1}`,
        title: cleanStr(e.title, EDIT_LIMITS.eventTitle),
        period: cleanStr(e.period, EDIT_LIMITS.eventPeriod),
        detail: cleanStr(e.detail, EDIT_LIMITS.eventDetail),
      }
    }).filter((e) => e.title || e.detail || e.period)
  }
  if ('hidden' in patch) cur.hidden = !!patch.hidden
  cur.updatedAt = new Date().toISOString()
  cur.source = 'user'
  return cur
}

/** Persist a person's edit and return the fresh snapshot (or { ok:false, message }). */
export function savePersonEdit(req = {}) {
  const st = readState()
  const diaryDir = req.diaryDir ? path.resolve(String(req.diaryDir)) : st.diaryDir
  if (!diaryDir) return { ok: false, message: '还没有设置日记目录' }
  if (!fs.existsSync(diaryDir)) return { ok: false, message: `日记目录不存在：${diaryDir}` }
  const edits = readEdits(diaryDir)
  if (req.create && typeof req.create === 'object') {
    const name = cleanStr(req.create.name, EDIT_LIMITS.name)
    if (!name) return { ok: false, message: '请填写姓名' }
    const relation = EDIT_RELATIONS.includes(req.create.relation) ? req.create.relation : 'other'
    const newId = `u${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`
    const now = new Date().toISOString()
    const person = { id: newId, name, relation, createdAt: now, updatedAt: now, source: 'user' }
    edits.peopleNew.push(person)
    writeEdits(diaryDir, edits)
    return { ok: true, id: newId, created: true, person, snapshot: buildSnapshot() }
  }
  const id = cleanStr(req.id, 60)
  if (!id) return { ok: false, message: '缺少人物 id' }
  if (!edits.peopleNew.some(p => p.id === id) &&
      !readJson(path.join(outputFor(diaryDir), 'relationships.json'), {})?.people?.some(p => p.id === id)) {
    return { ok: false, message: '找不到这个人物，请刷新档案后重试' }
  }
  edits.people[id] = cleanPersonEdit(req.patch, edits.people[id])
  writeEdits(diaryDir, edits)
  const snapshot = buildSnapshot()
  return { ok: true, id, person: edits.people[id], snapshot }
}

/* ------------------------- timeline edits (R3) ---------------------------- */

const TIMELINE_EDIT_LIMITS = { title: 40, summary: 90, why: 80, period: 24 }

/** Normalise "2026.6", "2026-06..2026-8", "2026.06~2026.08" → YYYY-MM or YYYY-MM..YYYY-MM. */
export function normalizePeriod(raw) {
  let t = cleanStr(raw, TIMELINE_EDIT_LIMITS.period).replace(/[．。]/g, '.').replace(/[~～—–至到]/g, '..')
  if (!t) return ''
  t = t.replace(/\.{3,}/g, '..').replace(/\.\.+/g, (m) => (m.length >= 2 ? '..' : '.'))
  const pad = (y, m) => `${y}-${String(Number(m)).padStart(2, '0')}`
  let m = t.match(/^(\d{4})[.\-/](\d{1,2})$/)
  if (m) return pad(m[1], m[2])
  m = t.match(/^(\d{4})[.\-/](\d{1,2})\.\.(\d{4})[.\-/](\d{1,2})$/)
  if (m) return `${pad(m[1], m[2])}..${pad(m[3], m[4])}`
  m = t.match(/^(\d{4})[.\-/](\d{1,2})\.\.(\d{1,2})$/)
  if (m) return `${pad(m[1], m[2])}..${pad(m[1], m[3])}`
  return t.slice(0, TIMELINE_EDIT_LIMITS.period)
}

/** Merge one PATCH into the stored timeline edit. Only keys present in the patch change. */
export function cleanTimelineEdit(patch, prev) {
  const cur = prev && typeof prev === 'object' ? { ...prev } : {}
  if (!patch || typeof patch !== 'object') return cur
  if ('title' in patch) {
    const v = cleanStr(patch.title, TIMELINE_EDIT_LIMITS.title)
    if (v) cur.title = v
  }
  for (const key of ['summary', 'why']) {
    if (key in patch) cur[key] = cleanStr(patch[key], TIMELINE_EDIT_LIMITS[key])
  }
  if ('period' in patch) cur.period = normalizePeriod(patch.period)
  if ('date' in patch) {
    const v = cleanStr(patch.date, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) cur.date = v
  }
  if ('type' in patch && EDIT_TIMELINE_TYPES.includes(patch.type)) cur.type = patch.type
  if ('people' in patch) cur.people = cleanTagList(patch.people, 40, 12)
  if ('hidden' in patch) cur.hidden = !!patch.hidden
  cur.updatedAt = new Date().toISOString()
  cur.source = 'user'
  return cur
}

/** Persist a timeline edit (existing id) or a new user event (req.create). */
export function saveTimelineEdit(req = {}) {
  const st = readState()
  const diaryDir = req.diaryDir ? path.resolve(String(req.diaryDir)) : st.diaryDir
  if (!diaryDir) return { ok: false, message: '还没有设置日记目录' }
  if (!fs.existsSync(diaryDir)) return { ok: false, message: `日记目录不存在：${diaryDir}` }
  const edits = readEdits(diaryDir)
  if (req.create && typeof req.create === 'object') {
    const c = cleanTimelineEdit(req.create, {})
    if (!c.title) return { ok: false, message: '请填写标题' }
    const period = c.period || ''
    const date = c.date || ''
    const item = {
      id: `u${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      title: c.title,
      summary: c.summary || c.title,
      why: c.why || '',
      period,
      date,
      type: c.type || 'milestone',
      people: c.people || [],
      hidden: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'user',
    }
    edits.timelineNew.push(item)
    writeEdits(diaryDir, edits)
    return { ok: true, id: item.id, created: true, snapshot: buildSnapshot() }
  }
  const id = cleanStr(req.id, 40)
  if (!id) return { ok: false, message: '缺少事件 id' }
  const known = timelineRawIds(diaryDir).has(id) || edits.timelineNew.some((x) => x.id === id)
  if (!known) return { ok: false, message: '找不到这条事件' }
  edits.timeline[id] = cleanTimelineEdit(req.patch, edits.timeline[id])
  writeEdits(diaryDir, edits)
  return { ok: true, id, timelineItem: edits.timeline[id], snapshot: buildSnapshot() }
}

function outputFor(diaryDir) {
  const st = readState()
  return st.diaryDir && path.resolve(st.diaryDir) === path.resolve(diaryDir) && st.outDir
    ? st.outDir : path.join(diaryDir, 'output-rules')
}

function timelineRawIds(diaryDir) {
  const outDir = outputFor(diaryDir)
  const ids = new Set()
  try {
    const rows = parseTimeline(fs.readFileSync(path.join(outDir, 'timeline.jsonl'), 'utf8'))
    rows.forEach((row, i) => ids.add(timelineId(row, i)))
  } catch { /* ignore */ }
  return ids
}

/** Resolve the editable card view of a person: edits win, rule output is the fallback. */
function mergePersonEdit(p, edit) {
  const e = edit && typeof edit === 'object' ? edit : {}
  const relation = EDIT_RELATIONS.includes(e.relation) ? e.relation : p.relation
  if (typeof e.name === 'string' && e.name) p.name = e.name
  if (Array.isArray(e.aliases)) p.aliases = e.aliases.slice()
  p.relation = relation
  p.relationLabel = RELATION_LABELS[relation] || relation || '其他'
  p.color = RELATION_COLORS[relation] || RELATION_COLORS.other
  p.tagline = typeof e.tagline === 'string' ? e.tagline : ''
  p.tags = Array.isArray(e.tags) ? e.tags.filter((t) => typeof t === 'string' && t) : []
  p.impression = typeof e.impression === 'string' ? e.impression : ''
  p.relationNote = typeof e.relationNote === 'string' ? e.relationNote : ''
  const basics = e.basics && typeof e.basics === 'object' ? e.basics : {}
  p.basics = BASIC_FIELDS.map(([key, label]) => ({ key, label, value: typeof basics[key] === 'string' ? basics[key] : '' }))
  p.events = Array.isArray(e.events) ? e.events.map((ev, i) => ({
    id: String(ev.id || `e${i + 1}`), title: String(ev.title || ''), period: String(ev.period || ''), detail: String(ev.detail || ''),
  })) : []
  p.edited = Object.keys(e).some((k) => k !== 'updatedAt' && k !== 'source')
  p.hidden = !!e.hidden
  return p
}

/* ----------------------------- artifact parsing --------------------------- */

function enrichEvidence(ev, fileIndex) {
  const file = String((ev && ev.file) || '')
  const base = path.basename(file)
  const hit = fileIndex.get(file) || fileIndex.get('raw/' + base) || fileIndex.get(base) || null
  return {
    file,
    quote: String((ev && ev.quote) || ''),
    noteIndex: hit ? hit.index : null,
    noteTitle: hit ? hit.title : base.replace(/\.md$/i, ''),
    noteDate: hit ? hit.date : '',
  }
}

function parseQuotesAndFiles(text) {
  const quotes = []
  const files = []
  let m
  const reQ = /「([\s\S]*?)」/g
  while ((m = reQ.exec(text))) quotes.push(m[1])
  const reF = /`([^`]+)`/g
  while ((m = reF.exec(text))) files.push(m[1])
  return { quotes, files }
}

/** Parse profile.md into { title, intro: string[], sections: [...] }. */
export function parseProfile(md) {
  const lines = String(md || '').split(/\r?\n/)
  const out = { title: '', intro: [], sections: [] }
  let cur = null
  let curItem = null
  for (const rawLine of lines) {
    const line = rawLine.trimEnd()
    if (!line.trim()) {
      curItem = null
      continue
    }
    if (!out.title && /^#\s+/.test(line)) { out.title = line.replace(/^#\s+/, '').trim(); continue }
    const sec = line.match(/^##\s+(?:(\d+)[.、]\s*)?(.+)$/)
    if (sec) {
      cur = { no: sec[1] ? Number(sec[1]) : out.sections.length + 1, title: sec[2].trim(), items: [] }
      out.sections.push(cur)
      curItem = null
      continue
    }
    if (/^>\s?/.test(line)) {
      if (!cur) out.intro.push(line.replace(/^>\s?/, '').trim())
      continue
    }
    if (!cur) continue
    const bullet = line.match(/^[-*]\s+(.*)$/)
    if (bullet) {
      const body = bullet[1]
      const tagMatch = body.match(/^【(事实|推断|待确认)】\s*(.*)$/)
      const tag = tagMatch ? tagMatch[1] : '推断'
      const rest = tagMatch ? tagMatch[2] : body
      const qf = parseQuotesAndFiles(rest)
      // Text before the first quote / file marker.
      const cutAt = rest.search(/\s—\s*[「`]/)
      const text = (cutAt >= 0 ? rest.slice(0, cutAt) : rest).trim()
      const quotes = qf.quotes.map((q, i) => ({ quote: q, file: qf.files[i] || qf.files[0] || '' }))
      curItem = { tag, text, quotes }
      cur.items.push(curItem)
      continue
    }
    if (curItem && !line.startsWith('#')) {
      curItem.text = (curItem.text + ' ' + line.trim()).trim()
    }
  }
  return out
}

/** Parse open_questions.md (numbered list or `## 01.` heading form). */
export function parseOpenQuestions(md) {
  const lines = String(md || '').split(/\r?\n/)
  const items = []
  let cur = null
  for (const rawLine of lines) {
    const line = rawLine.trimEnd()
    const numbered = line.match(/^\s*(\d+)[.)、]\s+(.*)$/)
    const heading = line.match(/^#{2,4}\s*(\d+)[.、]\s+(.*)$/)
    if (numbered || heading) {
      let q = (numbered || heading)[2].trim()
      q = q.replace(/^\*\*(.*)\*\*$/, '$1').replace(/[「」]/g, '').replace(/`/g, '').trim()
      cur = { no: Number((numbered || heading)[1]), question: q, basis: [], todo: [], quotes: [] }
      items.push(cur)
      continue
    }
    if (!cur) continue
    if (!line.trim()) continue
    const sub = line.match(/^\s*[-*]\s+(.*)$/)
    if (sub) {
      const body = sub[1]
      const qf = parseQuotesAndFiles(body)
      // Only treat 「」 as evidence when the line cites a file (external-agent format).
      if (qf.files.some((f) => /\.md$/i.test(f))) {
        for (const [i, q] of qf.quotes.entries()) cur.quotes.push({ quote: q, file: qf.files[i] || qf.files[0] || '' })
      }
      const clean = (s) => s.replace(/`[^`]+`/g, '').replace(/[「」]/g, '').replace(/\*\*/g, '').trim()
      if (/^依据[:：]/.test(body)) cur.basis.push(clean(body.replace(/^依据[:：]\s*/, '')))
      else if (/^待确认[:：]/.test(body)) cur.todo.push(clean(body.replace(/^待确认[:：]\s*/, '')))
      else cur.basis.push(clean(body))
    } else if (!line.startsWith('#')) {
      cur.basis.push(line.replace(/[「」]/g, '').trim())
    }
  }
  return items.map((x) => ({ ...x, basis: x.basis.join(' ').trim(), todo: x.todo.join(' ').trim() }))
}

function parseTimeline(text) {
  const rows = []
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const row = JSON.parse(line)
      if (row && row.date && row.type) rows.push(row)
    } catch { /* skip malformed line */ }
  }
  return rows
}

function parseRunMeta(text) {
  const meta = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^-\s+([^：:]+)[：:]\s*(.*)$/)
    if (m) meta[m[1].trim()] = m[2].trim()
  }
  return meta
}

function countBy(list, key) {
  const out = {}
  for (const x of list) out[x[key]] = (out[x[key]] || 0) + 1
  return out
}

/* --------------------------------- snapshot ------------------------------- */

/**
 * Build the full snapshot consumed by the browser panel.
 * Cheap enough (~10-30 ms) to call on each open/refresh.
 */
/** Turn a recall / chat note into a renderable source card (no raw diary text). */
function parseSourceNote(n, { fullChat = false } = {}) {
  const fm = n.frontMatter || {}
  const kind = fm.source === 'chat' || /^chat\//.test(n.file || '') ? 'chat' : 'recall'
  const people = Array.isArray(fm.people) ? fm.people.map(String).filter(Boolean) : []
  const lines = String(n.raw || '').split('\n')
  if(kind==='recall'&&fm.record_type==='agent-recollection'){
    const turns=[]
    let heading='',parts=[]
    const flush=()=>{if(parts.length&&['聊到的事','当时的感受','聊天时参考的旧记录'].includes(heading))turns.push({q:heading,a:parts.join(' ').trim()});parts=[]}
    for(const line of lines){if(line.startsWith('## ')){flush();heading=line.slice(3).trim()}else if(heading&&line.trim()&&!line.startsWith('>'))parts.push(line.trim())}flush()
    return {file:n.file,kind,title:n.title,date:n.date||fm.date||'',people,turns,topicId:'交谈回忆',agentReviewed:true}
  }
  if (kind === 'recall') {
    const turns = []
    let cur = null
    for (const line of lines) {
      const qm = line.trim().match(/^\*\*问：(.+)\*\*$/)
      if (qm) {
        if (cur) turns.push({ q: cur.q, a: cur.a.trimEnd() })
        cur = { q: qm[1], a: '', answered: false }
        continue
      }
      const am = line.match(/^答：([\s\S]*)$/)
      if (am && cur && !cur.answered) {
        cur.a = am[1]
        cur.answered = true
        continue
      }
      if (cur && cur.answered) cur.a += '\n' + line
    }
    if (cur) turns.push({ q: cur.q, a: cur.a.trimEnd() })
    return { file: n.file, kind, title: n.title, date: n.date || fm.date || '', people, turns, topicId: fm.topic || '' }
  }
  const items = []
  for (const rawLine of lines) {
    if (rawLine.startsWith('    ') && items.length) { items[items.length-1].text += '\n' + rawLine.slice(4); continue }
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith('>')) continue
    const m = line.match(/^(?:(\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?)\s+)?([^：]{1,32})：(.*)$/)
    if (m) items.push({ time: m[1] || '', speaker: m[2], text: m[3] })
  }
  const range = String(fm.range || '')
  return {
    file: n.file, kind, title: n.title, date: n.date || fm.date || '', people,
    items: fullChat ? items : items.slice(0, 120), count: items.length, declaredCount: Number(fm.messages) || items.length, range,
    sourceRevision: hashKey(JSON.stringify([n.raw, fm.messages])),
  }
}

/** Read a bounded page from the active archive, never resolve a user path. */
export function readChatPage(req = {}) {
  const st = readState()
  if (!st.diaryDir || req.diaryDir !== st.diaryDir) return { ok: false, message: '档案已切换，请重新打开回忆' }
  const note = loadDiary(st.diaryDir).notes.find(n => n.file === req.file && (/^chat\//.test(n.file) || n.frontMatter?.source === 'chat'))
  if (!note) return { ok: false, message: '这段聊天已撤掉或找不到' }
  const chat = parseSourceNote(note, { fullChat: true })
  if (chat.kind !== 'chat' || chat.sourceRevision !== req.sourceRevision) return { ok: false, message: '聊天内容已变化，请刷新档案' }
  const limit = 20
  const offset = Number(req.offset)
  if (!Number.isInteger(offset) || offset < 0 || offset >= chat.count) return { ok: false, message: '该页已不存在，请刷新档案' }
  return { ok: true, offset, count: chat.count, items: chat.items.slice(offset, offset + limit) }
}

/** Local full-chat search. Keep query terms within a single stored message. */
export function searchChats(req={}) {
  const st=readState()
  if (!st.diaryDir || req.diaryDir !== st.diaryDir) return {ok:false,message:'档案已切换，请重新搜索'}
  const fold=v=>String(v||'').normalize('NFKC').toLowerCase().trim()
  const query=fold(req.query).slice(0,160)
  const words=query.split(/\s+/).filter(Boolean)
  if(!words.length) return {ok:true,items:[],total:0}
  const hits=[]
  let total=0
  for (const n of loadDiary(st.diaryDir).notes) {
    if(!(/^chat\//.test(n.file) || n.frontMatter?.source==='chat')) continue
    const c=parseSourceNote(n,{fullChat:true})
    if(words.every(w=>fold(c.title).includes(w)) && c.items.length) { total++; if(hits.length<80)hits.push({id:c.file,kind:'chat',line:0,title:c.title,detail:c.range || '聊天记录',sourceRevision:c.sourceRevision}) }
    for (const [line,m] of c.items.entries()) {
      const visible=[m.time,m.speaker,m.text].join(' ')
      if (!words.every(w=>fold(visible).includes(w))) continue
      total++
      if(hits.length<80) {
        const text=m.text, pos=Math.max(0,fold(text).indexOf(words.find(w=>fold(text).includes(w)) || ''))
        hits.push({id:c.file,kind:'chat',line,title:c.title,detail:[m.time,m.speaker,text.slice(Math.max(0,pos-24),pos+96)].filter(Boolean).join(' · '),sourceRevision:c.sourceRevision})
      }
    }
  }
  return {ok:true,items:hits,total}
}

export function buildSnapshot(overrides = {}) {
  const state = readState()
  const diaryDir = overrides.diaryDir ? path.resolve(String(overrides.diaryDir)) : state.diaryDir
  const sameRoot=!!diaryDir && !!state.diaryDir && path.resolve(diaryDir)===path.resolve(state.diaryDir)
  const outDir = overrides.outDir
    ? path.resolve(String(overrides.outDir))
    : ((sameRoot && state.outDir) || (diaryDir ? path.join(diaryDir, 'output-rules') : ''))
  const configPath = overrides.configPath ? path.resolve(String(overrides.configPath)) : ((sameRoot && state.configPath) || (diaryDir ? path.join(diaryDir,'rememlife.config.json') : ''))
  const modelSettings = modelGet().settings
  const base = {
    modelSettings,
    ok: false,
    needsSetup: !diaryDir,
    state: { ...state, diaryDir, outDir, configPath },
    notes: [],
    stats: { notes: 0, chars: 0, people: 0, edges: 0, timeline: 0, openQuestions: 0 },
  }
  if (!diaryDir) return { ...base, error: '还没有设置日记目录' }
  if (!fs.existsSync(diaryDir)) return { ...base, error: `日记目录不存在：${diaryDir}` }

  let notes
  try {
    notes = loadDiary(diaryDir).notes
  } catch (err) {
    return { ...base, error: `读取日记失败：${String(err && err.message ? err.message : err)}` }
  }
  const noteList = notes.map((n) => ({
    index: n.index, file: n.file, title: n.displayTitle || n.title, date: n.date, dateConfidence: n.dateConfidence, dateSource: n.dateSource, chars: n.raw.length,
  }))
  const fileIndex = new Map()
  for (const n of notes) {
    fileIndex.set(n.file, n)
    fileIndex.set(path.basename(n.file), n)
  }

  const profilePath = outDir ? path.join(outDir, 'profile.md') : ''
  const relPath = outDir ? path.join(outDir, 'relationships.json') : ''
  const tlPath = outDir ? path.join(outDir, 'timeline.jsonl') : ''
  const oqPath = outDir ? path.join(outDir, 'open_questions.md') : ''
  const metaPath = outDir ? path.join(outDir, 'run_meta.md') : ''
  const outputExists = notes.length > 0 && !!(relPath && fs.existsSync(relPath) && fs.existsSync(tlPath) && fs.existsSync(profilePath))

  const readText = (p) => { if(!notes.length) return ''; try { return fs.readFileSync(p, 'utf8') } catch { return '' } }
  const rel = notes.length ? readJson(relPath, { people: [], edges: [] }) : {people:[],edges:[]}
  const rawPeople = Array.isArray(rel.people) ? rel.people : []
  const rawEdges = Array.isArray(rel.edges) ? rel.edges : []
  const timelineRaw = parseTimeline(readText(tlPath))
  const profile = parseProfile(readText(profilePath))
  const openQuestions = parseOpenQuestions(readText(oqPath))

  const notesById = new Map(rawPeople.map((p) => [p.id, p]))
  const edits = readEdits(diaryDir)
  const byId = new Map()

  const people = rawPeople.map((p) => {
    const m = String(p.summary || '').match(/提及\s*(\d+)\s*次\s*[\/／]\s*(\d+)\s*篇/)
    const mentions = m ? Number(m[1]) : 0
    const noteCount = m ? Number(m[2]) : 0
    const item = {
      id: p.id,
      name: p.name,
      aliases: Array.isArray(p.aliases) ? p.aliases : [],
      relation: p.relation || 'other',
      relationLabel: RELATION_LABELS[p.relation] || p.relation || '其他',
      color: RELATION_COLORS[p.relation] || RELATION_COLORS.other,
      summary: String(p.summary || ''),
      note: '',
      firstSeen: p.first_seen || '',
      lastSeen: p.last_seen || '',
      mentions,
      noteCount,
      evidence: (Array.isArray(p.evidence) ? p.evidence : []).map((e) => enrichEvidence(e, fileIndex)),
    }
    mergePersonEdit(item, edits.people[item.id])
    byId.set(item.id, item)
    return item
  })

  // Config notes are not in relationships.json; read them from the config file.
  const cfg = readJson(configPath, {})
  if (Array.isArray(cfg.people)) {
    for (const p of people) {
      const name = notesById.get(p.id).name
      const hit = cfg.people.find(c => c?.name === name) ||
        cfg.people.find(c => Array.isArray(c?.aliases) && c.aliases.includes(name))
      if (hit && hit.note) p.note = String(hit.note)
    }
  }

  // User-created people (新建人物卡) live only in rememlife-edits.json.
  for (const raw of edits.peopleNew) {
    if (!raw || !raw.id || byId.has(raw.id)) continue
    const item = {
      id: raw.id,
      name: raw.name || '未命名',
      aliases: [],
      relation: raw.relation || 'other',
      relationLabel: RELATION_LABELS[raw.relation] || '其他',
      color: RELATION_COLORS[raw.relation] || RELATION_COLORS.other,
      summary: '',
      note: '',
      firstSeen: '',
      lastSeen: '',
      mentions: 0,
      noteCount: 0,
      evidence: [],
    }
    mergePersonEdit(item, edits.people[raw.id] ? Object.assign({}, raw, edits.people[raw.id]) : raw)
    item.createdByUser = true
    byId.set(item.id, item)
    people.push(item)
  }

  const edges = rawEdges.map((e, i) => {
    const src = e.source === 'user' ? null : byId.get(e.source)
    const tgt = byId.get(e.target)
    return {
      id: `${e.source}->${e.target}#${i}`,
      source: e.source,
      target: e.target,
      sourceName: e.source === 'user' ? '我' : (src ? src.name : String(e.source)),
      targetName: tgt ? tgt.name : String(e.target),
      type: e.type || 'other',
      typeLabel: RELATION_LABELS[e.type] || e.type || '其他',
      dynamic: String(e.dynamic || ''),
      evidence: (Array.isArray(e.evidence) ? e.evidence : []).map((x) => enrichEvidence(x, fileIndex)),
    }
  })

  const toTimelineItem = (t, id, extra = {}) => {
    const pids = (Array.isArray(t.people) ? t.people : []).filter((pid) => byId.has(pid))
    return {
      id,
      date: String(t.date || ''),
      dateConfidence: t.date_confidence || t.dateConfidence || '',
      period: String(t.period || ''),
      undated: !t.period && !t.date,
      type: t.type,
      typeLabel: TIMELINE_TYPE_LABELS[t.type] || t.type,
      title: String(t.title || '').trim(),
      summary: String(t.summary || ''),
      why: String(t.why || ''),
      major: true,
      people: pids,
      peopleNames: pids.map((pid) => byId.get(pid).name),
      evidence: (Array.isArray(t.evidence) ? t.evidence : []).map((e) => enrichEvidence(e, fileIndex)),
      ...extra,
    }
  }
  const timeline = []
  timelineRaw.forEach((raw, i) => {
    const id = timelineId(raw, i)
    const edit = edits.timeline[id]
    const merged = edit
      ? {
          ...raw,
          ...(edit.title ? { title: edit.title } : {}),
          ...('summary' in edit ? { summary: edit.summary } : {}),
          ...('why' in edit ? { why: edit.why } : {}),
          ...('period' in edit ? { period: edit.period } : {}),
          ...('date' in edit ? { date: edit.date } : {}),
          ...(edit.type ? { type: edit.type } : {}),
          ...(Array.isArray(edit.people) ? { people: edit.people } : {}),
        }
      : raw
    if (edit && edit.hidden === true) return
    if (merged.major === false) return
    if (HIDDEN_TIMELINE_TYPES.includes(merged.type)) return
    const item = toTimelineItem(merged, id, { edited: !!edit, custom: false })
    if (!item.title) item.title = item.summary
    if (item.undated === false && !merged.period && raw.undated && !edit?.period) item.undated = true
    timeline.push(item)
  })
  for (const raw of edits.timelineNew) {
    if (!raw || !raw.id) continue
    const edit = edits.timeline[raw.id]
    const merged = edit
      ? {
          ...raw,
          ...(edit.title ? { title: edit.title } : {}),
          ...('summary' in edit ? { summary: edit.summary } : {}),
          ...('why' in edit ? { why: edit.why } : {}),
          ...('period' in edit ? { period: edit.period } : {}),
          ...(edit.type ? { type: edit.type } : {}),
          ...(Array.isArray(edit.people) ? { people: edit.people } : {}),
          ...('hidden' in edit ? { hidden: edit.hidden } : {}),
        }
      : raw
    if (merged.hidden === true) continue
    const item = toTimelineItem({ ...merged, date_confidence: merged.date_confidence || 'approx' }, String(raw.id), { edited: true, custom: true })
    if (!item.title) item.title = item.summary || '未命名事件'
    if (!item.summary) item.summary = item.title
    timeline.push(item)
  }
  // Attach timeline ids to people for the detail drawer.
  for (const p of people) p.timelineIds = timeline.filter((t) => t.people.includes(p.id)).map((t) => t.id)

  // Enrich profile quotes with note metadata.
  for (const sec of profile.sections) {
    for (const item of sec.items) {
      item.quotes = item.quotes.map((q) => {
        const ev = enrichEvidence(q, fileIndex)
        return { quote: ev.quote, file: ev.file, noteTitle: ev.noteTitle, noteDate: ev.noteDate, noteIndex: ev.noteIndex }
      })
    }
  }
  for (const q of openQuestions) q.key = questionKey(q)

  let verify = null
  if (outputExists) {
    try {
      verify = verifyOutput({ outputDir: outDir, diaryDir })
    } catch (err) {
      verify = { ok: false, errors: [String(err && err.message ? err.message : err)], warnings: [], stats: {} }
    }
  }

  const meta = parseRunMeta(readText(metaPath))
  const reviews = readReviews(diaryDir)
  const personasRaw = readPersonas(diaryDir)
  const personaPeople = {}
  for (const [pid, per] of Object.entries(personasRaw.people || {})) {
    if (byId.has(pid)) personaPeople[pid] = per
  }
  const personas = { self: personasRaw.self, people: personaPeople }
  const eventIds = new Set([...timelineRaw.map(timelineId), ...edits.timelineNew.map(t => t.id)])
  const unmatchedEdits = Object.keys(edits.people).filter(id => !byId.has(id)).length +
    Object.keys(edits.timeline).filter(id => !eventIds.has(id)).length +
    Object.keys(personasRaw.people).filter(id => !byId.has(id)).length

  const sources = notes
    .filter((n) => /^(interviews|chat)\//.test(String(n.file || '')) || (n.frontMatter && (n.frontMatter.source === 'recall' || n.frontMatter.source === 'chat')))
    .map((n) => {
      const item = parseSourceNote(n)
      item.peopleNames = item.people.map((pid) => (byId.get(pid) ? byId.get(pid).name : '')).filter(Boolean)
      return item
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  const typeCounts = countBy(timeline, 'type')
  const relationCounts = {}
  for (const p of people) relationCounts[p.relation] = (relationCounts[p.relation] || 0) + 1

  return {
    ok: true,
    needsSetup: false,
    outputExists,
    unmatchedEdits,
    state: { diaryDir, outDir, configPath, stateFile: state.stateFile, reviewsFile: reviewsPath(diaryDir) },
    notes: noteList,
    notesRange: noteList.length ? { first: noteList[noteList.length - 1].date, last: noteList[0].date } : null,
    totalChars: noteList.reduce((n, x) => n + x.chars, 0),
    generatedAt: meta['生成时间'] || (outputExists ? fs.statSync(relPath).mtime.toISOString() : ''),
    generator: meta['引擎'] || '',
    duration: meta['耗时'] || '',
    meta,
    verify: verify ? { ok: verify.ok, errors: verify.errors.slice(0, 30), warnings: verify.warnings.slice(0, 20), stats: verify.stats } : null,
    stats: {
      notes: noteList.length,
      chars: noteList.reduce((n, x) => n + x.chars, 0),
      people: people.length,
      edges: edges.length,
      userEdges: edges.filter((e) => e.source === 'user').length,
      personEdges: edges.filter((e) => e.source !== 'user').length,
      timeline: timeline.length,
      openQuestions: openQuestions.length,
      profileSections: profile.sections.length,
      profileItems: profile.sections.reduce((n, S) => n + S.items.length, 0),
      personas: (personas.self ? 1 : 0) + Object.keys(personaPeople).length,
      selfPersona: !!personas.self,
      personPersonas: Object.keys(personaPeople).length,
      sources: sources.length,
      interviews: sources.filter((x) => x.kind === 'recall').length,
      chats: sources.filter((x) => x.kind === 'chat').length,
      createdPeople: people.filter((p) => p.createdByUser).length,
      quotes: verify && verify.stats ? verify.stats.quotesChecked || 0 : 0,
      timelineTypes: typeCounts,
      relations: relationCounts,
    },
    people,
    edges,
    timeline,
    profile: { title: profile.title, intro: profile.intro, sections: profile.sections },
    personas,
    personasFile: personasFilePath(diaryDir),
    modelSettings,
    modelAvailable: modelSettings.ready || hasLlmCaller(),
    modelLabel: hasLlmCaller() ? providerLabel(llmCaller) : modelSettings.label,
    personaQuestions: PERSONA_QUESTIONS,
    sources,
    recallTopics: topicSummaries(),
    openQuestions,
    reviews,
  }
}

/**
 * Run the lens from the host using the stored (or overridden) paths, then
 * return a fresh snapshot. Never throws: failures come back as { ok: false }.
 */
export function runFromState(overrides = {}) {
  try {
    const st = saveState({
      diaryDir: overrides.diaryDir,
      outDir: overrides.outDir,
      configPath: overrides.configPath,
    })
    if (!st.diaryDir || !fs.existsSync(st.diaryDir)) {
      return { ...buildSnapshot(), ok: false, error: '日记目录不存在，请检查路径' }
    }
    const configPath = st.configPath && fs.existsSync(st.configPath) ? st.configPath : null
    const started = Date.now()
    const r = runLens({ diaryDir: st.diaryDir, outDir: st.outDir || path.join(st.diaryDir, 'output-rules'), configPath, write: true })
    const snap = buildSnapshot()
    return { ...snap, lastRun: { ok: true, ms: Date.now() - started, notes: r.notes.length, people: r.people.length, timeline: r.timeline.length, verifyOk: r.verify.ok } }
  } catch (err) {
    return { ...buildSnapshot(), ok: false, error: String(err && err.message ? err.message : err) }
  }
}

/* ------------------------------- personas -------------------------------- */

/**
 * The host (lib/index.js) plugs in a model caller: an object with
 * { mode, provider, model, call({system,user,maxTokens,temperature,timeoutMs}) }.
 * Without one, personas fall back to rule drafts (source: 'rule').
 */
// Optional in-process adapter for legacy embedders/tests. Never set by the DSH plugin.
let llmCaller = null
export function setLlmCaller(caller) {
  llmCaller = caller && typeof caller.call === 'function' ? caller : null
}
export function hasLlmCaller() {
  return !!(llmCaller && typeof llmCaller.call === 'function')
}

function providerLabel(caller) {
  const a = String((caller && caller.provider) || '').trim()
  const b = String((caller && caller.model) || '').trim()
  return [a, b].filter(Boolean).join(' / ')
}

function requestCaller(req) {
  if(req.allowModel!==true) {
    if(req.requireModel===true) throw new Error('需要明确选择模型整理。')
    return null
  }
  return hasLlmCaller() && !req.routeKey ? llmCaller : resolveRoute(req.routeKey)
}

async function callPersonaModel(caller, prompts, validate, maxTokens) {
  const user = caller === llmCaller ? prompts.user : minimizePacket(prompts.user)
  const out = await caller.call({ system: prompts.system, user, maxTokens, temperature: 0.25 })
  const obj = parseModelJson(out && out.text)
  const clean = validate(obj, user)
  return { clean, provider: providerLabel(caller) || String((out && out.model) || '') }
}

function errText(err) {
  // Provider exceptions may echo the request or credentials.
  return providerMessage(err,/红线/.test(String(err?.message)) ? '模型输出触及内容红线' : '模型调用失败或返回的画像未通过校验')
}

// The model call can outlive a tab switch, a manual edit or another generation.
// Compare just this target, then merge into the latest file, not the old snapshot.
function commitGeneration(diaryDir, id, prev, persona, allowModel) {
  if (readState().diaryDir !== diaryDir) return '档案已切换，本次生成未保存。'
  if (allowModel === true && persona.source === 'rule' && prev?.edited) {
    return '模型未返回可用的画像，已保留你的修改。若要改用本地草稿，请取消勾选模型后再生成。'
  }
  const latest = readPersonas(diaryDir)
  const current = id ? latest.people[id] : latest.self
  if (JSON.stringify(current) !== JSON.stringify(prev)) return '生成期间画像有了新修改，已保留最新内容。请刷新后再试。'
  if (id) latest.people[id] = persona
  else latest.self = persona
  writePersonas(diaryDir, latest)
}

/** Generate (or regenerate) the self persona. Falls back to a rule draft. */
export async function generateSelfPersona(req = {}) {
  if(Object.hasOwn(req,'expectedDiaryDir') && req.expectedDiaryDir!==readState().diaryDir) return {ok:false,message:'档案已切换，请重新选择。'}
  let caller
  try { caller=requestCaller(req) } catch(e) { return {ok:false,message:e.message} }
  const snap = buildSnapshot()
  if (!snap.ok) return { ok: false, message: snap.error || '还没有可用的日记数据' }
  const diaryDir = snap.state.diaryDir
  const personas = readPersonas(diaryDir)
  const prev = personas.self
  if (prev && prev.edited && req.force !== true) {
    return { ok: true, needConfirm: true, message: '你已经手动改过这份画像，重新生成会覆盖你的修改。', snapshot: snap }
  }
  const answers = Array.isArray(req.answers) && req.answers.length ? normalizeAnswers(req.answers) : (prev && prev.extras ? prev.extras : [])
  const now = new Date().toISOString()
  const rule = ruleSelfPersona(snap, answers)
  let persona = null
  let modelError = ''
  if (caller) {
    try {
      const r = await callPersonaModel(caller, selfPersonaPrompts(snap, answers), validateSelfModel, 1200)
      persona = {
        generatedAt: now, updatedAt: '', source: 'model', provider: r.provider, edited: false, formatVersion: PERSONA_FORMAT_VERSION,
        sections: r.clean.sections,
        questions: [],
        decisions: [],
        extras: answers,
      }
    } catch (err) {
      modelError = errText(err)
      if(req.requireModel===true) return {ok:false,source:null,message:modelError}
    }
  }
  if (!persona) {
    persona = {
      generatedAt: now, updatedAt: '', source: 'rule', provider: '', edited: false, formatVersion: PERSONA_FORMAT_VERSION,
      sections: rule.sections, questions: [], decisions: [], extras: answers,
    }
  }
  if(req.allowModel===true && req.routeKey && req.routeKey!==modelGet().settings.routeKey) return {ok:false,message:'模型设置已变更，本次结果未写入。'}
  const message = commitGeneration(diaryDir, null, prev, persona, req.allowModel)
  if (message) return { ok: false, message }
  return { ok: true, target: 'self', source: persona.source, provider: persona.provider, modelError, persona, snapshot: buildSnapshot() }
}

/** Generate (or regenerate) one person's optional persona. Falls back to a rule draft. */
export async function generatePersonPersona(req = {}) {
  if(Object.hasOwn(req,'expectedDiaryDir') && req.expectedDiaryDir!==readState().diaryDir) return {ok:false,message:'档案已切换，请重新选择。'}
  let caller
  try { caller=requestCaller(req) } catch(e) { return {ok:false,message:e.message} }
  const snap = buildSnapshot()
  if (!snap.ok) return { ok: false, message: snap.error || '还没有可用的日记数据' }
  const id = String(req.id || '')
  const person = (snap.people || []).find((p) => p.id === id && !p.hidden)
  if (!person) return { ok: false, message: '没有这个人物' }
  const diaryDir = snap.state.diaryDir
  const personas = readPersonas(diaryDir)
  const prev = personas.people[id]
  if (prev && prev.edited && req.force !== true) {
    return { ok: true, needConfirm: true, message: '你改过 TA 的画像，重新生成会覆盖你的修改。', snapshot: snap }
  }
  const answers = Array.isArray(req.answers) && req.answers.length ? normalizeAnswers(req.answers) : (prev && prev.extras ? prev.extras : [])
  const now = new Date().toISOString()
  const rule = rulePersonPersona(person, snap, answers)
  let persona = null
  let modelError = ''
  if (caller) {
    try {
      const r = await callPersonaModel(caller, personPersonaPrompts(person, snap, answers), validatePersonModel, 750)
      persona = {
        generatedAt: now, updatedAt: '', source: 'model', provider: r.provider, edited: false, formatVersion: PERSONA_FORMAT_VERSION,
        body: r.clean.body,
        howToGetAlong: '',
        extras: answers,
      }
    } catch (err) {
      modelError = errText(err)
      if(req.requireModel===true) return {ok:false,source:null,message:modelError}
    }
  }
  if (!persona) {
    persona = {
      generatedAt: now, updatedAt: '', source: 'rule', provider: '', edited: false, formatVersion: PERSONA_FORMAT_VERSION,
      body: rule.body, howToGetAlong: '', extras: answers,
    }
  }
  if(req.allowModel===true && req.routeKey && req.routeKey!==modelGet().settings.routeKey) return {ok:false,message:'模型设置已变更，本次结果未写入。'}
  const message = commitGeneration(diaryDir, id, prev, persona, req.allowModel)
  if (message) return { ok: false, message }
  return { ok: true, target: 'person', id, source: persona.source, provider: persona.provider, modelError, persona, snapshot: buildSnapshot() }
}

/** Save a user edit to the self persona or a person persona. */
export function savePersona(req = {}) {
  const snap = buildSnapshot()
  if (!snap.ok) return { ok: false, message: snap.error || '还没有可用的日记数据' }
  const diaryDir = snap.state.diaryDir
  const personas = readPersonas(diaryDir)
  const target = req.target === 'person' ? 'person' : 'self'
  if (target === 'self') {
    const next = cleanSelfPersonaEdit(req.patch || {}, personas.self)
    if (!next.sections.length) return { ok: false, message: '画像至少要留一节内容' }
    personas.self = next
    writePersonas(diaryDir, personas)
    return { ok: true, target: 'self', persona: next, snapshot: buildSnapshot() }
  }
  const id = String(req.id || '')
  if (!(snap.people || []).some((p) => p.id === id)) return { ok: false, message: '没有这个人物' }
  const next = cleanPersonaEdit(req.patch || {}, personas.people[id])
  if (!next.body && !next.howToGetAlong) return { ok: false, message: '画像内容不能为空' }
  personas.people[id] = next
  writePersonas(diaryDir, personas)
  return { ok: true, target: 'person', id, persona: next, snapshot: buildSnapshot() }
}

/* --------------------------- recall / chat input --------------------------- */

function rescanAfterWrite(diaryDir) {
  const st = readState()
  try {
    if (!loadDiary(diaryDir).notes.length) return buildSnapshot({diaryDir})
    if (st.diaryDir && path.resolve(st.diaryDir) === path.resolve(diaryDir)) return runFromState()
    const outDir = path.join(diaryDir, 'output-rules')
    const cfg = path.join(diaryDir, 'rememlife.config.json')
    runLens({ diaryDir, outDir, configPath: fs.existsSync(cfg) ? cfg : null, write: true })
    return buildSnapshot({ diaryDir, outDir })
  } catch (err) {
    return { ...buildSnapshot({ diaryDir }), lastRun: { ok: false, error: String(err && err.message ? err.message : err) } }
  }
}

/** Next guided question for a recall topic (or { done: true }). No disk writes. */
export function recallNext(req = {}) {
  return recallNextStep(req || {})
}

/** Save a recall note under interviews/ and rescan the archive. */
export function saveRecall(req = {}) {
  const st = readState()
  const diaryDir = req.diaryDir ? path.resolve(String(req.diaryDir)) : st.diaryDir
  if (!diaryDir) return { ok: false, message: '还没有设置日记目录' }
  if (!fs.existsSync(diaryDir)) return { ok: false, message: `日记目录不存在：${diaryDir}` }
  const written = writeRecallNote(diaryDir, req || {})
  if (!written.ok) return written
  const snapshot = rescanAfterWrite(diaryDir)
  const out = { ...written, snapshot }
  const topic = findTopic(req.topicId)
  if (req.personId && topic && topic.id !== 'custom') {
    const pname = String(req.personName || '').trim()
    out.suggestion = {
      title: pname ? `和${pname}的一次回忆` : '一段回忆',
      summary: '',
      why: '',
      period: '',
      type: 'other',
      people: [String(req.personId)],
    }
  }
  return out
}

/** Import a chat export (text or local path) into chat/ and rescan. */
export function importChat(req = {}) {
  const st = readState()
  const diaryDir = req.diaryDir ? path.resolve(String(req.diaryDir)) : st.diaryDir
  if (!diaryDir) return { ok: false, message: '还没有设置日记目录' }
  if (!fs.existsSync(diaryDir)) return { ok: false, message: `日记目录不存在：${diaryDir}` }
  const written = writeChatNote(diaryDir, req || {})
  if (!written.ok) return written
  const snapshot = rescanAfterWrite(diaryDir)
  const nameSet = new Set()
  for (const p of (snapshot && snapshot.people) || []) {
    nameSet.add(p.name)
    for (const a of p.aliases || []) nameSet.add(a)
  }
  const matched = (written.speakers || []).filter((s) => nameSet.has(s.name)).map((s) => s.name)
  return { ...written, matchedPeople: matched, snapshot }
}

/** Move a saved recall / chat note to .trash/ and rescan. */
export function archiveSourceNote(req = {}) {
  const st = readState()
  const diaryDir = req.diaryDir ? path.resolve(String(req.diaryDir)) : st.diaryDir
  if (!diaryDir) return { ok: false, message: '还没有设置日记目录' }
  if (!fs.existsSync(diaryDir)) return { ok: false, message: `日记目录不存在：${diaryDir}` }
  const moved = archiveSource(diaryDir, req.file)
  if (!moved.ok) return moved
  return { ...moved, snapshot: rescanAfterWrite(diaryDir) }
}

/** First-use preview only reads the fictional archive shipped with the package, never a user path. */
export function previewBundledDemo() {
  const diaryDir=fileURLToPath(new URL('../demo/',import.meta.url))
  try {
    const r=runLens({diaryDir,configPath:path.join(diaryDir,'rememlife.config.json'),write:false})
    const pick=r.timeline.find(t=>t.major && t.summary && t.summary!==t.title) || r.timeline[0]
    if(!pick) return {ok:false,message:'这个版本未附带示例片段；仍可打开自己的档案。'}
    return {ok:true,title:pick.title,summary:pick.summary,period:pick.period,
      people:(pick.people||[]).map(id=>r.people.find(p=>p.id===id)?.name).filter(Boolean),
      evidence:(pick.evidence||[]).slice(0,1).map(({file,quote})=>({file,quote}))}
  } catch {return {ok:false,message:'随包示例暂不可读；仍可打开自己的档案。'}}
}

/** Remote-method face mounted on the typert gateway by lib/index.js. */
export class RememLifeService {
  typertRemote = Object.freeze({
    service: this,
    serviceKey: 'rememlife',
    namespace: 'rememlife',
  })

  recallAgent = createRecallAgent({readState,readContext:async(state,opts)=>(await import('./memory-index.js')).readSelectedMemoryContext(state,opts)})
  recallPreview(req={}) {return this.recallAgent.preview(req)}
  recallStart(req={}) {return this.recallAgent.start(req)}
  recallDrafts() {return this.recallAgent.drafts()}
  recallReview(req={}) {return this.recallAgent.review(req)}

  demoPreview() { return previewBundledDemo() }

  get(req = {}) {
    return buildSnapshot(req || {})
  }

  run(req = {}) {
    return runFromState(req || {})
  }

  configure(req = {}) {
    saveState(req || {})
    return buildSnapshot()
  }

  review(req = {}) {
    return saveReview(req || {})
  }

  edit(req = {}) {
    return savePersonEdit(req || {})
  }

  timelineEdit(req = {}) {
    return saveTimelineEdit(req || {})
  }

  modelAdvisor(req={}) { return modelAdvisor.ui(req) }
  modelGet() { return modelGet() }
  modelConfigure(req={}) { return modelConfigure(req) }
  modelTest(req={}) { return modelTest(req) }

  personaGenerate(req = {}) {
    const r = req || {}
    return r.target === 'person' ? generatePersonPersona(r) : generateSelfPersona(r)
  }

  personaSave(req = {}) {
    return savePersona(req || {})
  }

  recallNext(req = {}) {
    return recallNext(req || {})
  }

  recallSave(req = {}) {
    return saveRecall(req || {})
  }

  chatImport(req = {}) {
    return importChat(req || {})
  }

  chatSearch(req = {}) {
    return searchChats(req || {})
  }

  chatPage(req = {}) {
    return readChatPage(req || {})
  }

  sourceRead(req = {}) {
    return readDiarySource(readState(), req || {})
  }
  chatReading(req = {}) {
    const st=readState()
    if(!st.diaryDir || req.diaryDir!==st.diaryDir) return {ok:false,message:'档案已切换，请重新打开时间线。'}
    const snap=buildSnapshot()
    if(!snap.ok || snap.state.diaryDir!==st.diaryDir) return {ok:false,message:'档案暂时无法读取。'}
    return readChatReading(st,req,snap.timeline)
  }

  chatReadingSource(req = {}) { return readChatReadingSource(readState(), req || {}) }


  searchDiary(req = {}) {
    return searchDiarySources(readState(), req || {})
  }

  memorySync(req = {}) { return syncArchiveMemory(readState(), req || {}) }

  sourceArchive(req = {}) {
    return archiveSourceNote(req || {})
  }
}

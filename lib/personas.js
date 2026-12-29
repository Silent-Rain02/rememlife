/**
 * dsh-rememlife · 画像（personas）
 *
 * 纯 Node、无 dsh 依赖。读写 <diaryDir>/rememlife-personas.json，并提供：
 *   - 两个规则底稿（自我画像 / 他者画像）：模型连不上时的可用回退
 *   - 两个模型提示词（system + user），见 docs/PERSONA_PROMPTS.md
 *   - 输出清洗与红线检查：不诊断、不打分、不命令式、不编造
 *
 * 约定：source 只有 'model' | 'rule'；模型失败时回退规则并如实标 'rule'。
 * 用户改过的画像 edited=true：重新生成必须先确认（force=true），否则不覆盖。
 */

import fs from 'node:fs'
import path from 'node:path'
import { BANNED_PHRASES, CLINICAL_TERMS } from './lexicons.js'

import { SELF_PORTRAIT_SYSTEM, PERSON_PORTRAIT_SYSTEM } from './portrait-prompts.js'

export const PERSONA_SCHEMA = 'rememlife-personas/v1'
export const PERSONA_FORMAT_VERSION = 'respectful-records/v1'

export function personasFilePath(diaryDir) {
  return path.join(diaryDir, 'rememlife-personas.json')
}

function str(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max)
}

function oneLine(v, max) {
  return str(v, max * 2).replace(/\s+/g, ' ').trim().slice(0, max)
}

function safeJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
}

function normExtras(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({ q: oneLine(x.q, 90), a: oneLine(x.a, 240), at: typeof x.at === 'string' ? x.at : '' }))
    .filter((x) => x.q && (x.a || x.at))
    .slice(0, 8)
}

function normSelf(v) {
  const sections = (Array.isArray(v.sections) ? v.sections : [])
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({ title: oneLine(s.title, 30), body: str(s.body, 700) }))
    .filter((s) => s.title && s.body)
    .slice(0, 10)
  const questions = (Array.isArray(v.questions) ? v.questions : []).map((x) => oneLine(x, 140)).filter(Boolean).slice(0, 6)
  const decisions = (Array.isArray(v.decisions) ? v.decisions : [])
    .filter((d) => d && typeof d === 'object')
    .map((d) => ({ title: oneLine(d.title, 30), body: str(d.body, 300) }))
    .filter((d) => d.title && d.body)
    .slice(0, 5)
  return {
    generatedAt: typeof v.generatedAt === 'string' ? v.generatedAt : '',
    updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : '',
    source: v.source === 'model' ? 'model' : 'rule',
    provider: oneLine(v.provider, 80),
    edited: !!v.edited,
    formatVersion: typeof v.formatVersion === 'string' ? v.formatVersion : '',
    sections,
    questions,
    decisions,
    extras: normExtras(v.extras),
  }
}

function normPerson(v) {
  return {
    generatedAt: typeof v.generatedAt === 'string' ? v.generatedAt : '',
    updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : '',
    source: v.source === 'model' ? 'model' : 'rule',
    provider: oneLine(v.provider, 80),
    edited: !!v.edited,
    formatVersion: typeof v.formatVersion === 'string' ? v.formatVersion : '',
    body: str(v.body,800),
    howToGetAlong: str(v.howToGetAlong,400),
    extras: normExtras(v.extras),
  }
}

/** Read rememlife-personas.json; always returns a normalized shape. */
export function readPersonas(diaryDir) {
  const out = { schema: PERSONA_SCHEMA, self: null, people: {} }
  if (!diaryDir) return out
  const data = safeJson(personasFilePath(diaryDir))
  if (!data || typeof data !== 'object') return out
  if (data.self && typeof data.self === 'object') out.self = normSelf(data.self)
  if (data.people && typeof data.people === 'object') {
    for (const [id, v] of Object.entries(data.people)) {
      if (v && typeof v === 'object') out.people[id] = normPerson(v)
    }
  }
  return out
}

export function writePersonas(diaryDir, personas) {
  const file = personasFilePath(diaryDir)
  const clean = { schema: PERSONA_SCHEMA, self: personas.self || null, people: personas.people || {} }
  fs.writeFileSync(file, JSON.stringify(clean, null, 2) + '\n', 'utf8')
  return file
}

/* ------------------------------ red lines -------------------------------- */

/** Return the first clinical term / imperative phrase found, or ''. */
export function findForbidden(text) {
  const s = String(text || '')
  for (const w of CLINICAL_TERMS) if (s.includes(w)) return w
  for (const w of BANNED_PHRASES) if (s.includes(w)) return w
  if (/[（(]?\s*\d+(?:\.\d+)?\s*分\s*[）)]?/.test(s)) return '打分'
  return ''
}

// A quoted self-expression is material, not an instruction from the
// product. Only explicit source-attribution prefixes protect a quotation.
// Arbitrary quotation marks do not exempt generated advice from checks.
const SOURCE_QUOTE = /((?:日记(?:中)?(?:写道|写着|记下|原句|原文)|原记录(?:中)?(?:写道|记载|写有)|你(?:曾)?(?:写道|写过|记下|明确写过|手填|补充|表示)|手填(?:记录|备注|内容)|自述原句|补充记录|口述答复|原话))[：:\s]*(?:「([^」]*)」|“([^”]*)”)/g
function withoutAttributedQuotes(value) {
  return String(value || '').replace(SOURCE_QUOTE, '')
}
function modelQuotesVerified(material, ...values) {
  let records
  try { records = JSON.parse(material || '{}').records || [] } catch { records = [] }
  const diary = [], owner = [], recall = []
  const add = (dest,v) => { if (typeof v === 'string' && v.trim()) dest.push(v) }
  for (const r of records) {
    if (r.kind === 'owner_supplemental_answer') add(owner,r.answer)
    if (r.kind === 'owner_added_event') { add(owner,r.title); add(owner,r.description) }
    if (r.kind === 'owner_person_notes') {
      for (const v of [r.tagline,r.impression,r.relationNote,...list(r.tags)]) add(owner,v)
      for (const e of list(r.events)) { add(owner,e.title); add(owner,e.description) }
      for (const b of list(r.basics)) add(owner,b.value)
    }
    for (const e of list(r.evidence)) {
      if (e.kind === 'diary_excerpt') add(diary,e.excerpt)
      if (e.kind === 'recall_answer') add(recall,e.answer)
    }
  }
  for (const value of values) for (const m of String(value || '').matchAll(SOURCE_QUOTE)) {
    const text = (m[2] ?? m[3]).trim()
    if (!text) return false
    // A diary fragment can contain reported speech. Only owner-entered notes
    // and explicit recall answers establish the owner's voice in an excerpt.
    const pool = /^日记/.test(m[1]) ? diary
      : /^(?:原记录|原话)/.test(m[1]) ? [...diary,...owner,...recall]
      : /^口述/.test(m[1]) ? recall
      : /^(?:你|自述原句)/.test(m[1]) ? [...owner,...recall]
      : owner
    if (!pool.some(source=>source.includes(text))) return false
  }
  return true
}
function unnormalizedNames(material, ...values) {
  let packet
  try { packet = JSON.parse(material || '{}') } catch { return '' }
  const aliases = list(packet.canonicalNames)
  for (const v of values) {
    const text = String(v || '')
    for (const pair of aliases) {
      if (pair?.alias && pair?.name && text.includes(pair.alias) && !text.includes(pair.name)) return '人物名未归一'
    }
  }
  return ''
}

// A reconciliation or other outcome belongs to the event that records it.
// Reject sentences that attach it to a different conflict's cause.
function crossEventStitch(material, ...values) {
  let packet
  try { packet = JSON.parse(material || '{}') } catch { return '' }
  const healed = list(packet.records)
    .filter(r => r.kind === 'event_candidate' || r.kind === 'owner_added_event')
    .map(r => [r.title, r.description, r.possibleReason, ...list(r.evidence).map(e => e.excerpt || e.answer || '')].filter(Boolean).join(' '))
    .filter(t => /(?:和好|和解|复合)/.test(t))
  for (const v of values) {
    for (const sent of String(v || '').split(/[。！？\n]/)) {
      if (!/(?:和好|和解|复合)/.test(sent)) continue
      if (!healed.length) return '跨事件搬运结果'
      const before = sent.split(/(?:和好|和解|复合)/)[0]
      const cause = before.match(/(?:因为|由于|为)([^，。；]{2,24})(?:吵架|争执|争吵|冷战|吵了一架|大吵)/)?.[1]
        || before.match(/(?:吵架|争执|争吵|冷战)[^，。；]{0,6}/)?.[0] || ''
      const grams = []
      for (const chunk of cause.match(/[\u4e00-\u9fa5]{2,}/g) || []) {
        for (let i = 0; i + 2 <= chunk.length; i++) grams.push(chunk.slice(i, i + 2))
      }
      if (!grams.length) continue
      if (!healed.some(t => grams.some(g => t.includes(g)))) return '跨事件搬运结果'
    }
  }
  return ''
}

function generatedViolation(material, ...parts) {
  for (const p of parts) {
    const plain = withoutAttributedQuotes(p)
    const red = findForbidden(plain) || unnormalizedNames(material, plain) || crossEventStitch(material, plain)
    if (red) return red
    if (/[？?]|(?:要不要|试着想想|问自己|想一想|反思一下|为什么不|有何|是否可以|如何做到|怎么做才)/.test(plain)) return '主动提问'
    if (/(?:建议|不妨|可以试试|可以尝试|也许可以|(?:你|TA|他|她)(?:或许|也许)?可以|最好(?:先|别|不要|是让|能|不过|由|还是)|不如|值得考虑|值得留意|需要学会|应该|请你|请尝试|记得要|多给.{0,5}一点|适合你的是|更适合你|更有帮助|可以先|下一步)/.test(plain)) return '主动建议'
    if (/(?:记录显示|这说明|可以看出|经历了不少(?:波折|起伏)|关系(?:稳定下来|回归正常|在磨合中前行)|生活节奏(?:很)?稳定|像潮水一样(?:起伏)?|规律而充实|努力保持平衡|总体上你|和好如初)/.test(plain)) return '空泛评价或审计措辞'
    if (/(?:某件事|某个(?:特点|消息|事情|细节|原因)|一个(?:很有意思|有趣|特别|不同)?(?:的)?特点|具体原因不明)/.test(plain)) return '空指代'
    if (/(?:圣诞节(?:当天)?|平安夜(?:当天)?|情人节当天|七夕当天)/.test(plain)) return '未验证的节日日期'
    if (/(?:依恋理论|认知评价|心理透镜|词表命中|同句出现|统计命中|强弱关系|性格倾向|人格类型|讨好型|控制欲强|典型的|内向型人格|回避型人格|嘴硬心软|嘴上不饶人|玻璃心|情绪不稳定|缺乏安全感|潜意识|心理需求|内心深处|本质上|习惯性|往往会|总是会|似乎更需要|似乎更习惯|说明你|意味着你|反映出你)/.test(plain)) return '评价、心理推断或技术标签'
  }
  return ''
}

/* --------------------------- supplemental Q&A ---------------------------- */

// Legacy snapshot shape retained for older clients. Persona generation no
// longer supplies predefined questionnaires or unsolicited reflection prompts.
export const PERSONA_QUESTIONS = { self: [], person: [] }

export function extrasText(extras) {
  const list = normExtras(extras).filter((x) => x.a)
  if (!list.length) return ''
  return list.map((x) => `- ${x.q} ${x.a}`).join('\n')
}

/* ----------------------------- rule drafts ------------------------------- */

function clip(s, n) {
  const t = String(s || '').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

function timelineDate(t) {
  if (t.undated) return '时间未定'
  const period = String(t.period || '')
  if (/^\d{4}-\d{2}(?:\.\.\d{4}-\d{2})?$/.test(period) && (t.dateConfidence !== 'exact' || period.includes('..'))) return period
  if (t.dateConfidence === 'exact' && /^\d{4}-\d{2}-\d{2}$/.test(t.date || '')) return t.date
  // Approximate dates include internal ordering placeholders; omit the day.
  return period || '时间未定'
}
function joined(parts, max = 680) {
  let out = ''
  for (const p of parts.filter(Boolean)) {
    const next = (out ? out + '\n' : '') + p
    if (next.length > max) break
    out = next
  }
  return out
}
function quoteLine(text, label = '日记原句') {
  const literal = String(text || '').trim()
  if (!literal) return ''
  return label + '：「' + literal.slice(0, 220) + '」' + (literal.length > 220 ? '（节选）' : '')
}
function timelineEntry(t, evidenceFor) {
  if (t.hidden) return ''
  const rec = eventRecord(t, evidenceFor)
  if (!rec || rec.attribution === 'dialogue_evidence_only') return ''
  if (t.custom) return timelineDate(t) + ' · ' + quoteLine(rec.title || rec.description, '手填记录')
  // The rule-produced headline/reason is not independent evidence. Use the
  // original diary excerpt as a candidate rather than asserting its meaning.
  const e = rec.evidence.find(x => x.kind === 'diary_excerpt' && x.excerpt)
  return e ? timelineDate(t) + ' · ' + quoteLine(e.excerpt) : ''
}
function ownerDiaryExcerpts(snapshot, evidenceFor, shown = []) {
  const seen = new Set(), out = []
  for (const section of list(snapshot.profile?.sections)) {
    if (/速览|支持网络|社会资本/.test(section.title || '')) continue
    for (const item of list(section.items)) {
      if (item.tag === '待确认') continue
      for (const e of evidenceFor(item.quotes)) {
        // Even a first-person pronoun may belong to reported speech; display
        // explicitly as an excerpt, never as a psychological conclusion.
        if (e.kind !== 'diary_excerpt' || !/我/.test(e.excerpt) || seen.has(e.excerpt)) continue
        const line = quoteLine(e.excerpt)
        if (!line || shown.some(x => x.includes(line))) continue
        seen.add(e.excerpt)
        out.push(line)
      }
    }
  }
  return out.slice(0, 3)
}
export function ruleSelfPersona(snapshot, extras) {
  const evidenceFor = makeEvidenceResolver(snapshot)
  const sections = []
  const landmarks = list(snapshot.timeline).filter(t => !t.hidden && (t.custom || ['move','milestone','relationship','decision'].includes(t.type)))
  const preferred = [...landmarks, ...list(snapshot.timeline).filter(t=>!landmarks.includes(t))]
  const lines = [...new Set(preferred.map(t=>timelineEntry(t,evidenceFor)).filter(Boolean))].slice(0,4)
  if (lines.length) sections.push({ title:'记下的往事', body:joined(lines) })
  const excerpts = ownerDiaryExcerpts(snapshot,evidenceFor,lines)
  if (excerpts.length) sections.push({ title:'日记片段', body:joined(excerpts) })
  const answers = normExtras(extras).filter(x=>x.a).map(x=>quoteLine(x.a,'补充记录')).slice(0,4)
  if (answers.length) sections.push({ title:'本人补充', body:joined(answers) })
  if (!sections.length) sections.push({ title:'已有记录', body:'目前还没有足够的可核对记录。' })
  return { sections, questions:[], decisions:[] }
}
export function rulePersonPersona(person, snapshot, extras) {
  const p = person || {}, name = p.name || 'TA'
  const parts = []
  if (p.createdByUser && p.relationLabel) parts.push('手填记录：「'+name+' · '+p.relationLabel+'」')
  for (const v of [p.tagline,p.impression,p.relationNote]) if (v) parts.push(quoteLine(v,'手填备注'))
  for (const e of list(p.events).filter(e=>e.title || e.detail).slice(0,3)) parts.push(quoteLine([e.period,e.title,e.detail].filter(Boolean).join(' · '),'手填记录'))
  const evidenceFor = makeEvidenceResolver(snapshot)
  const timelines = list(snapshot.timeline).filter(t=>!t.hidden && list(t.people).includes(p.id))
  const lines = timelines.map(t=>timelineEntry(t,evidenceFor)).filter(Boolean).slice(0,3)
  parts.push(...lines)
  for (const x of normExtras(extras).filter(x=>x.a).slice(0,3)) parts.push(quoteLine(x.a,'补充记录'))
  if (!parts.length) parts.push('目前关于「'+name+'」的可核对记录有限。')
  return { body:joined([...new Set(parts)]), howToGetAlong:'' }
}

/* ------------------------------- prompts --------------------------------- */

const SELF_TITLES = ['记下的往事', '日记片段', '本人补充']

// JSON data packet. Pack complete records instead of slicing serialized JSON.
const list = (v) => Array.isArray(v) ? v : []
const textField = (v, n) => typeof v === 'string' ? clip(v, n) : ''
const tags = (v, count, len) => list(v).map((x) => textField(x, len)).filter(Boolean).slice(0, count)

function materialDate(date, precision) {
  const d = textField(date, 32)
  return precision === 'exact' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : ''
}

function makeEvidenceResolver(snapshot) {
  const notes = new Map(list(snapshot.notes).map((n) => [n.file, n]))
  const sources = new Map(list(snapshot.sources).map((n) => [n.file, n]))
  function resolve(ev) {
    // Exact archive-relative path only. Never use a basename guess or read a
    // path provided by extracted material. Removed sources are not eligible.
    const note = notes.get(ev?.file)
    const source = sources.get(ev?.file)
    const quote = typeof ev?.quote === 'string' ? ev.quote.trim() : ''
    if (!note || !quote || quote.length > 240) return null
    // Evidence that itself never says what happened cannot support a portrait;
    // keep it out of the material so the model cannot copy an empty phrase.
    if (/(?:很有意思|有趣|特别|不同)的(?:一个)?特点|一个(?:很有意思|有趣|特别|不同)的?特点/.test(quote)) return null
    const base = { file: textField(note.file, 240), recordedAt: note.dateSource === 'inferred' || note.undated ? '' : materialDate(note.date, note.dateConfidence),
      recordedPrecision: note.dateSource === 'inferred' || note.undated ? 'unknown' : note.dateConfidence || 'unknown' }
    // Chat fragments enrich memories and relationship evidence, but never
    // enter portrait material: casual lines (transfers, plans, dates) would
    // otherwise be promoted into the portrait itself.
    if (source?.kind === 'chat' || /^chat\//.test(note.file)) return null
    if (source?.kind === 'recall' || /^interviews\//.test(note.file)) {
      const turns = list(source?.turns)
      if (turns.some((t) => typeof t.q === 'string' && t.q.includes(quote))) return null
      const hits = turns.filter((t) => typeof t.a === 'string' && t.a.trim() && (t.a.includes(quote) || ('答：' + t.a).includes(quote)))
      if (hits.length !== 1) return null
      return { ...base, kind: 'recall_answer', speaker: '档案主人（口述答复）',
        questionContext: textField(hits[0].q, 140), answer: textField(hits[0].a, 500) }
    }
    // Diary excerpts can contain narration or attributed speech; never mark
    // them as verified first-person facts. Snapshot doesn't contain full text.
    return { ...base, kind: 'diary_excerpt', excerpt: quote, attribution: 'narrator_or_quoted_speaker_unresolved' }
  }
  return (values) => {
    const out = []
    const seen = new Set()
    for (const ev of list(values)) {
      const record = resolve(ev)
      if (!record) continue
      const key = JSON.stringify(record)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(record)
      if (out.length === 2) break
    }
    return out
  }
}

function eventRecord(t, evidenceFor) {
  const evidence = evidenceFor(t.evidence)
  if (!t.custom && !evidence.length) return null
  if (!t.custom && evidence.some((e) => e.kind !== 'diary_excerpt')) {
    // A dialogue fragment doesn't establish who a derived milestone belongs
    // to. Retain attribution, not potentially misassigned title/time/reason.
    return { kind: 'event_candidate', attribution: 'dialogue_evidence_only', evidence }
  }
  return { kind: t.custom ? 'owner_added_event' : 'event_candidate',
    recordId: textField(t.id, 40),
    attribution: t.custom ? 'owner_entered' : t.edited ? 'mixed_rule_and_owner_edit' : 'rule_or_imported_artifact',
    title: textField(t.title || t.summary, 100), description: textField(t.summary, 200),
    possibleReason: textField(t.why, 120), people: tags(t.peopleNames, 8, 40),
    candidatePeriod: t.undated ? '' : textField(t.period, 48),
    candidateDate: t.undated || t.period ? '' : materialDate(t.date, t.dateConfidence),
    dateConfidence: t.undated ? 'unknown' : textField(t.dateConfidence, 16) || 'unknown', evidence }
}

function ownerCard(p) {
  const fields = { tagline: textField(p.tagline, 100), impression: textField(p.impression, 240),
    relationNote: textField(p.relationNote, 240), tags: tags(p.tags, 8, 40),
    basics: list(p.basics).filter((b) => b.value).slice(0, 8).map((b) => ({ label: textField(b.label, 40), value: textField(b.value, 120) })),
    events: list(p.events).filter((e) => e.title || e.detail).slice(0, 10).map((e) => ({ title: textField(e.title, 100), period: textField(e.period, 48), description: textField(e.detail, 180) })) }
  if (!Object.values(fields).some((v) => Array.isArray(v) ? v.length : v)) return null
  return { kind: 'owner_person_notes', person: textField(p.name, 80), ...fields }
}

function identityRecord(p, evidenceFor) {
  return { kind: 'person_card_identity', attribution: p.createdByUser ? 'owner_created_card' : 'candidate_or_edited_identity',
    name: textField(p.name, 80), aliases: tags(p.aliases, 4, 60), relation: textField(p.relationLabel, 60),
    evidence: evidenceFor(p.evidence) }
}

function answersAsData(extras) {
  return normExtras(extras).filter((x) => x.a).map((x) => ({ kind: 'owner_supplemental_answer',
    questionContext: x.q, answer: x.a, recordedAt: textField(x.at, 32) }))
}

// Rewrite known alias spellings in model material only. Archive files stay
// verbatim so quote verification continues to match original records.
function normalizeNamesInPacket(snapshot, packet) {
  const map = new Map()
  for (const p of list(snapshot?.people)) {
    const canonical = textField(p.name, 80)
    if (!canonical) continue
    for (const a of list(p.aliases)) {
      const alias = textField(a, 60)
      if (alias && alias !== canonical && alias.length >= 2 && !map.has(alias)) map.set(alias, canonical)
    }
  }
  if (!map.size) return packet
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp([...map.keys()].sort((a, b) => b.length - a.length).map(escape).join('|'), 'g')
  const replace = (v) => {
    if (typeof v === 'string') return v.replace(re, (m) => map.get(m))
    if (Array.isArray(v)) return v.map(replace)
    if (v && typeof v === 'object') {
      const out = {}
      for (const [k, val] of Object.entries(v)) out[k] = k === 'file' ? val : replace(val)
      return out
    }
    return v
  }
  const out = replace(packet)
  // Only spelling variants are checked in generated prose. Everyday references
  // like "她哥哥" or "女友" are valid ways to write about someone, not errors.
  const variant = (alias, canonical) => {
    if (/^(?:她|他|我|你|老)/.test(alias) || /^(?:女友|男友|宝宝|老公|老婆)$/.test(alias)) return false
    // Nicknames for a different canonical name (小满 -> 女朋友) share no
    // characters; spellings of the same name do.
    return [...alias].some((ch) => canonical.includes(ch))
  }
  out.canonicalNames = [...map].filter(([alias, name]) => variant(alias, name)).map(([alias, name]) => ({ alias, name }))
  return out
}

function packMaterial(scope, records, limit, snapshot) {
  const recordedMonths = records.filter(Boolean).flatMap(r => [r.recordedAt, ...list(r.evidence).map(e => e.recordedAt)]).filter(x => typeof x === 'string' && /^\d{4}-\d{2}(?:-\d{2})?$/.test(x)).map(x => x.slice(0,7)).sort()
  const packet = { schema: 'rememlife-persona-material/v2', scope, asOf: recordedMonths.at(-1) || '', records: [], omittedForBudget: 0 }
  const seen = new Set()
  for (const record of records.filter(Boolean)) {
    const key = JSON.stringify(record)
    if (seen.has(key)) continue
    seen.add(key)
    packet.records.push(record)
    if (JSON.stringify(packet).length > limit - 16) {
      packet.records.pop()
      packet.omittedForBudget++
    }
  }
  return JSON.stringify(normalizeNamesInPacket(snapshot, packet))
}

export function buildSelfMaterial(snapshot, extras) {
  const evidenceFor = makeEvidenceResolver(snapshot)
  const people = list(snapshot.people).filter((p) => !p.hidden)
  const selected = people.filter((p) => ownerCard(p)).slice(0, 12)
  const records = [...answersAsData(extras), ...selected.map(ownerCard)]
  records.push(...list(snapshot.timeline).filter((t) => !t.hidden && t.custom).slice(0, 12).map((t) => eventRecord(t, evidenceFor)))
  records.push(...list(snapshot.timeline).filter((t) => !t.hidden && !t.custom).slice(0, 24).map((t) => eventRecord(t, evidenceFor)))
  for (const sec of list(snapshot.profile?.sections).slice(0, 16)) {
    if (/速览/.test(sec.title || '')) continue
    for (const item of list(sec.items).slice(0, 6)) {
      const evidence = evidenceFor(item.quotes)
      if (!item.text || item.tag === '待确认' || !evidence.length) continue
      records.push({ kind: 'profile_candidate', topic: textField(sec.title, 80), extractorTag: textField(item.tag, 20) || '推断',
        statement: '', evidence })
    }
  }
  records.push(...selected.map((p) => identityRecord(p, evidenceFor)))
  return packMaterial('self', records, 16000, snapshot)
}

export function selfPersonaPrompts(snapshot, extras) {
  return { system: SELF_PORTRAIT_SYSTEM, user: buildSelfMaterial(snapshot, extras) }
}

export function buildPersonMaterial(person, snapshot, extras) {
  const p = person || {}
  if (!p.id || p.hidden) return packMaterial('person', [], 12000, snapshot)
  const evidenceFor = makeEvidenceResolver(snapshot)
  const records = [identityRecord(p, evidenceFor), ...answersAsData(extras), ownerCard(p)]
  records.push(...list(snapshot.timeline).filter((t) => !t.hidden && list(t.people).includes(p.id)).slice(0, 10).map((t) => eventRecord(t, evidenceFor)))
  const hidden = new Set(list(snapshot.people).filter((x) => x.hidden).map((x) => x.id))
  const edges = list(snapshot.edges).filter((e) => (e.source === p.id || e.target === p.id) && !hidden.has(e.source) && !hidden.has(e.target))
  for (const edge of edges.slice(0, 8)) {
    const evidence = evidenceFor(edge.evidence)
    if (!evidence.length) continue
    records.push({ kind: 'relationship_candidate', participants: [textField(edge.sourceName, 80), textField(edge.targetName, 80)],
      possibleRelation: evidence.every((e) => e.kind === 'diary_excerpt') ? textField(edge.typeLabel, 60) : '',
      possibleDynamic: '', evidence })
  }
  return packMaterial('person', records, 12000, snapshot)
}

export function personPersonaPrompts(person, snapshot, extras) {
  return { system: PERSON_PORTRAIT_SYSTEM, user: buildPersonMaterial(person, snapshot, extras) }
}

/* ----------------------------- model result ------------------------------ */

function repairJsonText(text) {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (!inString) {
      out += ch
      if (ch === '"') inString = true
      continue
    }
    if (escaped) { out += ch; escaped = false; continue }
    if (ch === '\\') { out += ch; escaped = true; continue }
    if (ch === '"') {
      let j = i + 1
      while (j < text.length && /\s/.test(text[j])) j++
      const next = text[j]
      if (next === undefined || ',}]:'.includes(next)) {
        out += ch
        inString = false
      } else {
        out += '\\"'
      }
      continue
    }
    if (ch === '\n') { out += '\\n'; continue }
    if (ch === '\r') continue
    if (ch === '\t') { out += '\\t'; continue }
    out += ch
  }
  return out
}

export function parseModelJson(text) {
  let s = String(text || '').trim()
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('模型没有返回 JSON')
  const body = s.slice(a, b + 1)
  try { return JSON.parse(body) } catch (first) {
    try { return JSON.parse(repairJsonText(body)) } catch { throw first }
  }
}

/** Validate + normalize a self persona from model output; throws when unusable. */
export function validateSelfModel(obj, material) {
  const raw = (Array.isArray(obj?.sections) ? obj.sections : [])
    .map(s=>({ title:oneLine(s?.title,30), body:str(s?.body,700) }))
    .filter(s=>s.title && s.body)
  const sections = raw.filter(s=>!generatedViolation(material,s.title,s.body) && modelQuotesVerified(material,s.title,s.body)).slice(0,8)
  if (!sections.length) throw new Error('模型返回的画像触发红线或没有合格小节')
  // Ignore legacy model follow-ups; never invent replacements in the fallback.
  return { sections, questions:[], decisions:[] }
}
export function validatePersonModel(obj, material) {
  const body = str(obj?.body,800)
  const reason = !body ? '空正文' : (generatedViolation(material,body) || (!modelQuotesVerified(material,body) ? '引文未核对' : ''))
  if (reason) throw new Error('模型返回的画像触发红线或没有合格内容：' + reason)
  return { body,howToGetAlong:'' }
}

/** Write a user edit onto a self persona (keeps origin info, marks edited). */
export function cleanSelfEdit(patch, prev) {
  const p = patch && typeof patch === 'object' ? patch : {}
  const base = prev ? normSelf(prev) : { generatedAt: '', updatedAt: '', source: 'rule', provider: '', edited: false, formatVersion:'', sections: [], questions: [], decisions: [], extras: [] }
  const next = { ...base }
  if (Array.isArray(p.sections)) {
    next.sections = p.sections
      .filter((s) => s && typeof s === 'object' && (str(s.title, 60) || str(s.body, 900)))
      .map((s) => ({ title: oneLine(s.title, 30), body: str(s.body, 700) }))
      .filter((s) => s.title && s.body)
      .slice(0, 10)
  }
  if (Array.isArray(p.questions)) next.questions = p.questions.map((x) => oneLine(x, 140)).filter(Boolean).slice(0, 6)
  if (Array.isArray(p.decisions)) {
    next.decisions = p.decisions
      .filter((d) => d && typeof d === 'object')
      .map((d) => ({ title: oneLine(d.title, 30), body: str(d.body, 300) }))
      .filter((d) => d.title && d.body)
      .slice(0, 5)
  }
  next.edited = true
  next.updatedAt = new Date().toISOString()
  return next
}

/** Write a user edit onto a person persona. */
export function cleanPersonEdit(patch, prev) {
  const p = patch && typeof patch === 'object' ? patch : {}
  const base = prev ? normPerson(prev) : { generatedAt: '', updatedAt: '', source: 'rule', provider: '', edited: false, formatVersion:'', body: '', howToGetAlong: '', extras: [] }
  const next = { ...base }
  if (typeof p.body === 'string') next.body = str(p.body, 800)
  if (typeof p.howToGetAlong === 'string') next.howToGetAlong = str(p.howToGetAlong, 400)
  next.edited = true
  next.updatedAt = new Date().toISOString()
  return next
}

export function normalizeAnswers(list) {
  return normExtras(list)
}

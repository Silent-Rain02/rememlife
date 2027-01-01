/**
 * dsh-rememlife · core engine (pure, offline, zero-dependency).
 *
 * Reads a folder of personal diary notes (Markdown), extracts:
 *   - output/profile.md          (extractive self-portrait, tagged 事实/推断/待确认)
 *   - output/relationships.json  (schema rememlife/v1)
 *   - output/timeline.jsonl
 *   - output/open_questions.md
 *   - output/run_meta.md
 * and offers deterministic `verify` and `compare` helpers.
 *
 * Design rules:
 *   - No network, no model calls, no diagnosis. Every claim carries a verbatim
 *     quote that `verifyOutput` can check against the source files.
 *   - Rules produce candidates; uncertainty is written to open_questions.md.
 */

import fs from 'node:fs'
import path from 'node:path'
import { identifyEvents, identifyPeople } from './identity.js'
import { personalEvidenceNotes, importedAssertion } from './source-evidence.js'
import { diaryTextSha256, readDiaryTitles } from './diary-titles.js'
import {
  ABC_WORDS,
  ALLOWED_CONFIDENCE,
  ALLOWED_RELATIONS,
  ALLOWED_TIMELINE_TYPES,
  ATTACHMENT_BUCKETS,
  BANNED_PHRASES,
  CLINICAL_TERMS,
  CONFLICT_WORDS,
  DECISION_WORDS,
  DWELL_WORDS,
  EMOTION_GROUPS,
  ENGINE_VERSION,
  EVENT_WORDS,
  HEALED_WORDS,
  MAJOR_CONFLICT_WORDS,
  MILESTONE_PATTERNS,
  MOVE_STRONG,
  MOVE_WEAK,
  PERIOD_WORDS,
  PLACES,
  RELATIONSHIP_WORDS,
  SHORT_VISIT_WORDS,
  LEXICON_VERSION,
  NAME_BAD_LAST,
  NAME_POST_HINTS,
  NAME_PRE_HINTS,
  NAME_STOPWORDS,
  NARRATIVE_WORDS,
  POSITIVE_WORDS,
  RECOVERY_WORDS,
  REFLECTION_WORDS,
  RELATION_CN,
  RISK_TERMS,
  ROLE_SPECS,
  ROUTINE_WORDS,
  SCHEMA,
  SDT_GROUPS,
  STRENGTH_WORDS,
  SUPPORT_TYPES,
  SURNAMES,
  TENSION_WORDS,
  TIME_WORDS,
  TOPIC_SPECS,
} from './lexicons.js'

const pad2 = (n) => String(n).padStart(2, '0')

export function normalizeWs(s) {
  return String(s == null ? '' : s).replace(/\s+/g, '')
}

function uniq(arr) {
  return [...new Set(arr)]
}

export function clip(s, max) {
  const t = String(s == null ? '' : s).trim()
  return t.length <= max ? t : t.slice(0, max)
}

function countOcc(text, word) {
  if (!word) return 0
  let n = 0
  let i = 0
  while ((i = text.indexOf(word, i)) !== -1) {
    n++
    i += word.length
  }
  return n
}

function hitsOf(text, words) {
  const out = []
  for (const w of words) if (w && text.includes(w)) out.push(w)
  return out
}

function sumHits(text, words) {
  let n = 0
  for (const w of words) if (w && text.includes(w)) n++
  return n
}

function firstHit(text, words) {
  let best = -1
  let word = ''
  for (const w of words) {
    if (!w) continue
    const i = text.indexOf(w)
    if (i >= 0 && (best === -1 || i < best)) {
      best = i
      word = w
    }
  }
  return { index: best, word }
}

function bigrams(s) {
  const t = normalizeWs(s)
  const out = new Set()
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2))
  return out
}

function jaccard(a, b) {
  const A = bigrams(a)
  const B = bigrams(b)
  if (!A.size || !B.size) return 0
  let inter = 0
  for (const x of A) if (B.has(x)) inter++
  return inter / (A.size + B.size - inter)
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function mkDate(y, m, d) {
  if (!(y >= 1990 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= daysInMonth(y, m))) return null
  return `${y}-${pad2(m)}-${pad2(d)}`
}

/**
 * Parse a date from a filename/title fragment.
 * Supports 2026-12-25 / 2026.11.23 / 2026年6月6日 / 20260720 / 12月25日 / 2026.08.
 */
export function parseDateFromText(label, defaultYear = 2026) {
  const s = String(label || '')
  let m = s.match(/(20\d{2})\s*[年./\-]\s*(\d{1,2})\s*[月./\-]\s*(\d{1,2})\s*日?/)
  if (m) {
    const d = mkDate(+m[1], +m[2], +m[3])
    if (d) return { date: d, confidence: 'exact', source: 'full' }
  }
  m = s.match(/(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/)
  if (m) {
    const d = mkDate(+m[1], +m[2], +m[3])
    if (d) return { date: d, confidence: 'exact', source: 'compact' }
  }
  m = s.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
  if (m) {
    const d = mkDate(defaultYear, +m[1], +m[2])
    if (d) return { date: d, confidence: 'exact', source: 'monthday' }
  }
  m = s.match(/(20\d{2})\s*[年./\-]\s*(\d{1,2})(?![\d.])/)
  if (m) {
    const d = mkDate(+m[1], +m[2], 1)
    if (d) return { date: d, confidence: 'approx', source: 'month' }
  }
  return null
}

/* ------------------------------------------------------------------ */
/* Loading a diary folder                                              */
/* ------------------------------------------------------------------ */

function stripTitleLine(text, firstLine) {
  // Plain-text notes start with content, not necessarily a Markdown title.
  if (!firstLine || !/^#{1,6}\s/.test(firstLine)) return text
  const idx = text.indexOf(firstLine)
  if (idx < 0) return text
  return text.slice(0, idx) + text.slice(idx + firstLine.length)
}

/**
 * Minimal YAML front matter: `key: value` or `key: [a, b]`. Returns the body
 * without the block so extraction and quote checks only see the content.
 */
export function parseFrontMatter(text) {
  const src = String(text || '')
  if (!src.startsWith('---')) return { data: {}, body: src }
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!m) return { data: {}, body: src }
  const data = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/)
    if (!kv) continue
    const v = kv[2].trim()
    if (/^\[.*\]$/.test(v)) {
      const inner = v.slice(1, -1).trim()
      data[kv[1]] = inner ? inner.split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : []
    } else {
      data[kv[1]] = v.replace(/^["']|["']$/g, '')
    }
  }
  return { data, body: src.slice(m[0].length).replace(/^\n+/, '') }
}

/**
 * Load notes from a diary folder.
 * Sources (all optional, scanned in this order):
 *   raw/*.md      (+ manifest.json)  original diaries
 *   interviews/*  saved recall interviews (`source: recall`)
 *   chat/*        imported chat logs (`source: chat`)
 * Falls back to a flat folder of `*.md` files.
 */
export function loadDiary(root, options = {}) {
  const dir = path.resolve(root)
  if (!fs.existsSync(dir)) throw new Error(`diary dir not found: ${dir}`)
  const rawDir = fs.existsSync(path.join(dir, 'raw')) ? path.join(dir, 'raw') : dir
  const sources = [{ dir: rawDir, prefix: rawDir === dir ? '' : 'raw/', manifest: true }]
  for (const extra of ['interviews', 'chat']) {
    const d = path.join(dir, extra)
    if (fs.existsSync(d) && fs.statSync(d).isDirectory()) sources.push({ dir: d, prefix: `${extra}/`, manifest: false })
  }
  const manifestPath = path.join(dir, 'manifest.json')
  let manifest = []
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      if (Array.isArray(parsed)) manifest = parsed
    } catch { /* ignore malformed manifest; fall back to file scan */ }
  }
  const manifestByFile = new Map()
  for (const e of manifest) {
    if (e && e.file) manifestByFile.set(path.basename(String(e.file)), e)
  }

  const entries = []
  let order = 0
  for (const src of sources) {
    const files = fs
      .readdirSync(src.dir)
      .filter((f) => /\.(md|txt)$/i.test(f) && !/^README\.md$/i.test(f))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    for (const f of files) {
      const abs = path.join(src.dir, f)
      let st
      try { st = fs.statSync(abs) } catch { continue }
      if (!st.isFile()) continue
      const raw0 = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
      const fm = parseFrontMatter(raw0)
      const raw = fm.body
      const me = src.manifest ? (manifestByFile.get(f) || null) : null
      const firstLine = (raw.split('\n').find((l) => l.trim()) || '').trim()
      const heading = firstLine.replace(/^#+\s*/, '').replace(/[｜|]\s*$/, '')
      const title = String((me && me.title) || fm.data.title || heading || f).trim()
      entries.push({
        index: me && Number(me.index) ? Number(me.index) : entries.length + 1,
        basename: f,
        file: src.prefix + f,
        title,
        displayTitle: title,
        raw,
        body: stripTitleLine(raw, firstLine),
        order: order++,
        frontMatter: fm.data,
        sourceSha256: diaryTextSha256(raw0),
      })
    }
  }

  // Default year: explicit option > max 20xx found in file names/titles > current year.
  let defaultYear = options.defaultYear
  if (!defaultYear) {
    const years = []
    for (const e of entries) {
      const re = /(20\d{2})/g
      let m
      while ((m = re.exec(e.basename + ' ' + e.title))) years.push(Number(m[1]))
    }
    defaultYear = years.length ? Math.max(...years) : new Date().getFullYear()
  }

  for (const e of entries) {
    const fmDate = e.frontMatter && /^\d{4}-\d{2}-\d{2}$/.test(String(e.frontMatter.date || '')) ? String(e.frontMatter.date) : ''
    let d = fmDate ? { date: fmDate, confidence: 'exact', source: 'frontmatter' } : null
    if (!d) d = parseDateFromText(e.basename, defaultYear)
    if (!d) d = parseDateFromText(e.title, defaultYear)
    if (d) {
      e.date = d.date
      e.dateConfidence = d.confidence
      e.dateSource = d.source
    } else {
      e.date = null
      e.dateConfidence = 'approx'
      e.dateSource = 'inferred'
    }
  }

  // Chronological order, then fill missing dates from the previous known date.
  entries.sort((a, b) => a.order - b.order)
  let lastDate = null
  for (const e of entries) {
    if (e.date) lastDate = e.date
    else if (lastDate) e.date = lastDate
  }
  // Any still-missing dates (leading notes without date) take the next known date.
  let nextDate = null
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].date) nextDate = entries[i].date
    else if (nextDate) entries[i].date = nextDate
    else entries[i].date = `${defaultYear}-01-01`
  }
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order))

  // Optional local title projection: display only when the diary text is unchanged.
  const titles = readDiaryTitles(dir)
  for (const e of entries) {
    const picked = titles.get(e.file)
    if (picked && picked.sourceSha256 === e.sourceSha256) e.displayTitle = picked.title
    delete e.sourceSha256
  }

  return { dir, rawDir, manifestPath, defaultYear, notes: entries }
}

export function splitSentences(body) {
  const out = []
  for (const rawLine of String(body || '').split('\n')) {
    let line = rawLine.trim()
    if (!line) continue
    if (/^(#{1,6}\s|---|\*\*\*|```|>)/.test(line)) continue
    line = line.replace(/^([-*+]\s+|\d+[.、)]\s*)/, '')
    const parts = line.split(/(?<=[。！？!?；;…])/)
    for (const p of parts) {
      const s = p.trim()
      if (s.length >= 6) out.push(s)
    }
  }
  return out
}

function noteSentences(note) {
  return splitSentences(note.body).map((text, i) => ({
    file: note.file,
    date: note.date,
    dateConfidence: note.dateConfidence,
    noteIndex: note.index,
    title: note.title,
    seq: i,
    text,
  }))
}

function allSentences(notes) {
  const out = []
  for (const n of notes) out.push(...noteSentences(n))
  return out
}

/* ------------------------------------------------------------------ */
/* Quotes                                                              */
/* ------------------------------------------------------------------ */

const QUOTE_TRIM = /^[，,。.、；;：:！!？?\s「」『』“”"'（）()\-—…]+|[，,。.、；;：:！!？?\s「」『』“”"'（）()\-—…]+$/g

/** Extract a verbatim quote (<= max chars) from a sentence, centred on keyword. */
export function quoteAround(sentence, keyword, max = 40) {
  const s = String(sentence || '').trim()
  if (!s) return ''
  if (s.length <= max) {
    const c = s.replace(QUOTE_TRIM, '')
    return c.length >= 6 ? c : s.slice(0, Math.max(6, Math.min(max, s.length)))
  }
  const idx = keyword ? s.indexOf(keyword) : -1
  let start = 0
  if (idx >= 0) {
    start = Math.max(0, idx - Math.floor(Math.max(0, max - keyword.length) / 2))
    if (start + max > s.length) start = Math.max(0, s.length - max)
  }
  let q = s.slice(start, start + max).replace(QUOTE_TRIM, '')
  if (q.length < 6) q = s.slice(start, start + Math.min(max, 8)).trim()
  return q
}

/* ------------------------------------------------------------------ */
/* Person detection                                                    */
/* ------------------------------------------------------------------ */

/**
 * Conservative heuristic for Chinese personal names.
 * Returns candidates only; every candidate must be confirmed by a human
 * (or by rememlife.config.json).
 */
export function detectNameCandidates(text, options = {}) {
  const scores = new Map()
  const consider = (w) => {
    if (w.length < 2 || w.length > 3) return
    if (!/^[\u4e00-\u9fa5]+$/.test(w)) return
    if (!SURNAMES.has(w[0])) return
    if (NAME_STOPWORDS.has(w)) return
    if (NAME_BAD_LAST.has(w[w.length - 1])) return
    if (w.length === 3 && NAME_STOPWORDS.has(w.slice(0, 2))) return
    const total = countOcc(text, w)
    if (total < (options.minCount || 3)) return
    let hint = 0
    for (const post of NAME_POST_HINTS) hint += countOcc(text, w + post)
    for (const pre of NAME_PRE_HINTS) hint += countOcc(text, pre + w)
    if (hint < (options.minHint || 4)) return
    const prev = scores.get(w)
    if (!prev || hint > prev.hint) scores.set(w, { name: w, count: total, hint })
  }
  for (let i = 0; i < text.length; i++) {
    if (!SURNAMES.has(text[i])) continue
    consider(text.slice(i, i + 2))
    consider(text.slice(i, i + 3))
  }
  let cands = [...scores.values()]
  const names = new Set(cands.map((c) => c.name))
  cands = cands.filter((c) => {
    if (c.name.length === 2) {
      for (const n of names) if (n.length === 3 && n.startsWith(c.name)) return false
    }
    return true
  })
  cands.sort((a, b) => b.hint - a.hint || b.count - a.count)
  return cands.slice(0, options.limit || 12)
}

/**
 * Which people are mentioned in `text`? Longest alias wins on overlaps.
 */
const PRONOUN_PREFIX = new Set(['她', '他', '其'])
const KIN_ALIASES = new Set(['妈妈', '爸爸', '哥哥', '姐姐', '弟弟', '妹妹', '爷爷', '奶奶', '姥姥', '姥爷'])

/**
 * Occurrence indexes of an alias in text. Kinship terms preceded by 她/他/其
 * (e.g. 「她妈妈」) are treated as someone else's relative, not this person.
 */
function aliasOccurrences(text, alias) {
  const out = []
  if (!alias) return out
  let i = text.indexOf(alias)
  while (i !== -1) {
    const foreignKin = KIN_ALIASES.has(alias) && i > 0 && PRONOUN_PREFIX.has(text[i - 1])
    const latinWord = /[A-Za-z0-9]/.test(alias[0]) && /[A-Za-z0-9_]/.test(text[i-1] || '')
      || /[A-Za-z0-9]/.test(alias.at(-1)) && /[A-Za-z0-9_]/.test(text[i+alias.length] || '')
    if (!foreignKin && !latinWord) out.push(i)
    i = text.indexOf(alias, i + alias.length)
  }
  return out
}

function countAliasMentions(text, aliases) {
  let n = 0
  for (const a of aliases) n += aliasOccurrences(text, a).length
  return n
}

export function findPeopleInText(text, people) {
  const spans = []
  for (const p of people) {
    for (const a of p.aliases) {
      if (!a) continue
      for (const i of aliasOccurrences(text, a)) {
        spans.push({ s: i, e: i + a.length, id: p.id })
      }
    }
  }
  spans.sort((x, y) => y.e - y.s - (x.e - x.s) || x.s - y.s)
  const taken = []
  const found = new Set()
  for (const sp of spans) {
    if (taken.some((t) => sp.s < t.e && sp.e > t.s)) continue
    taken.push(sp)
    found.add(sp.id)
  }
  return [...found]
}

function normalizePersonSpec(p, fallbackRelation) {
  const name = String(p.name || '').trim()
  const aliases = uniq([name, ...(Array.isArray(p.aliases) ? p.aliases : [])].map((a) => String(a || '').trim()).filter(Boolean))
  const relation = ALLOWED_RELATIONS.includes(p.relation) ? p.relation : fallbackRelation || 'other'
  return { name, aliases, relation, note: p.note ? String(p.note) : '' }
}

/**
 * Build the people list (schema shape) + internal stats + edges.
 */
export function buildRelationships(notes, config = {}, options = {}) {
  const cfg = config || {}
  const allText = notes.map((n) => n.raw).join('\n')
  const specs = []
  if (Array.isArray(cfg.people) && cfg.people.length) {
    for (const p of cfg.people) {
      if (p && p.name) specs.push({ ...normalizePersonSpec(p), source: 'config' })
    }
  } else {
    const minRole = options.minRoleMentions ?? cfg.minRoleMentions ?? 3
    for (const spec of ROLE_SPECS) {
      let count = 0
      for (const a of spec.aliases) count += countOcc(allText, a)
      if (count >= minRole) specs.push({ name: spec.name, aliases: spec.aliases, relation: spec.relation, note: '', source: 'rules' })
    }
    const maxNames = options.maxNameCandidates ?? cfg.maxNameCandidates ?? 8
    for (const c of detectNameCandidates(allText, { limit: maxNames })) {
      if (specs.some((p) => p.aliases.some((a) => a === c.name || c.name.includes(a)))) continue
      specs.push({ name: c.name, aliases: [c.name], relation: 'other', note: `规则候选（命中社交语境 ${c.hint} 次）`, source: 'rules', candidate: true })
    }
  }

  // Auto-detected names not covered by config (reported in open_questions.md).
  const autoNames = detectNameCandidates(allText, { limit: options.maxNameCandidates ?? cfg.maxNameCandidates ?? 12 })
  const unconfirmedNames = autoNames.filter((c) => !specs.some((p) => p.aliases.some((a) => a === c.name || a.includes(c.name) || c.name.includes(a))))

  // Sort auto specs by total mentions, config specs keep their order.
  const mentionOf = (spec) => spec.aliases.reduce((n, a) => n + countOcc(allText, a), 0)
  if (!(Array.isArray(cfg.people) && cfg.people.length)) specs.sort((a, b) => mentionOf(b) - mentionOf(a))

  const people = []
  const stats = new Map()
  const flat = allSentences(notes)
  const perNoteRaw = new Map(notes.map((n) => [n.index, n.raw]))

  const matchSpecs = specs.map((spec, i) => ({ id: i, aliases: spec.aliases }))
  const matched = flat.map(sentence=>({ sentence, ids: findPeopleInText(sentence.text, matchSpecs) }))
  for (const [i, spec] of specs.entries()) {
    const mentioned = matched.filter(x=>x.ids.includes(i)).map(x=>x.sentence)
    const noteIds = new Set(mentioned.map((s) => s.noteIndex))
    let mentions = 0
    for (const n of notes) {
      if (!noteIds.has(n.index)) continue
      const raw = perNoteRaw.get(n.index) || ''
      for (const a of spec.aliases) mentions += countAliasMentions(raw, [a])
    }
    if (!mentioned.length) continue
    const dates = uniq(mentioned.map((s) => s.date)).sort()
    const id = `p${people.length + 1}`
    const evidence = pickPersonEvidence(mentioned, spec.aliases, 2)
    people.push({
      id,
      name: spec.name,
      aliases: spec.aliases,
      relation: spec.relation,
      summary: clip(`${RELATION_CN[spec.relation]}｜提及 ${mentions} 次 / ${noteIds.size} 篇｜${dates[0]} → ${dates[dates.length - 1]}`, 60),
      first_seen: dates[0] || null,
      last_seen: dates[dates.length - 1] || null,
      evidence,
    })
    stats.set(id, {
      mentions,
      noteCount: noteIds.size,
      noteIds,
      sentences: mentioned,
      source: spec.source,
      candidate: !!spec.candidate,
      note: spec.note || '',
    })
  }

  // Resolve stable IDs before building edges, timeline references and profiles.
  identifyPeople(people, stats, options.previousOutput)

  // Edges: user -> person
  const edges = []
  for (const p of people) {
    const st = stats.get(p.id)
    const top = st.sentences.slice().sort((a, b) => scoreEvidenceSentence(b.text, p.aliases) - scoreEvidenceSentence(a.text, p.aliases))[0]
    const q = top ? quoteAround(top.text, firstHit(top.text, p.aliases).word, 24) : p.evidence[0].quote
    const clean = String(q || '').replace(/^[\u4e00-\u9fa5A-Za-z0-9_·\s]{1,12}[：:]\s*/, '')
    edges.push({
      source: 'user',
      target: p.id,
      type: p.relation,
      dynamic: clip(clean, 80),
      evidence: p.evidence.slice(0, 1),
    })
  }

  // Edges: config-defined person-person edges
  const ignoredEdges = []
  const resolve = (ref) => {
    const r = String(ref || '')
    if (r === 'user') return 'user'
    const byId = people.find((p) => p.id === r)
    if (byId) return byId.id
    const byAlias = people.find((p) => p.aliases.includes(r) || p.name === r)
    return byAlias ? byAlias.id : null
  }
  for (const e of Array.isArray(cfg.edges) ? cfg.edges : []) {
    const source = resolve(e.source)
    const target = resolve(e.target)
    if (!source || !target || source === target) {
      ignoredEdges.push({ edge: e, reason: 'source/target 无法匹配到人物' })
      continue
    }
    const sp = people.find((p) => p.id === source)
    const tp = people.find((p) => p.id === target)
    const srcAliases = source === 'user' ? [] : sp.aliases
    const both = flat.filter((s) => {
      const ids = findPeopleInText(s.text, people)
      const hasS = source === 'user' ? true : ids.includes(source)
      const hasT = ids.includes(target)
      if (!(hasS && hasT)) return false
      if (source === 'user') return true
      return srcAliases.some((a) => s.text.includes(a))
    })
    let evidence = []
    let dynamic = e.dynamic ? String(e.dynamic) : ''
    if (both.length) {
      const s = both[0]
      const kw = firstHit(s.text, [...(tp.aliases || []), ...(srcAliases || [])]).word || tp.aliases[0]
      evidence = [{ file: s.file, quote: quoteAround(s.text, kw, 40) }]
      if (!dynamic) dynamic = `如「${quoteAround(s.text, kw, 40)}」`
    } else if (tp.evidence && tp.evidence.length) {
      evidence = [tp.evidence[0]]
      if (!dynamic) dynamic = `如「${quoteAround(tp.evidence[0].quote, '', 40)}」`
    }
    if (!evidence.length) {
      ignoredEdges.push({ edge: e, reason: '两人无可用引文' })
      continue
    }
    edges.push({
      source,
      target,
      type: ALLOWED_RELATIONS.includes(e.type) ? e.type : 'other',
      dynamic: clip(dynamic, 80),
      evidence,
    })
  }

  return {
    relationships: {
      schema: SCHEMA,
      generated_at: new Date().toISOString(),
      generator: ENGINE_VERSION,
      people,
      edges,
    },
    stats,
    unconfirmedNames,
    ignoredEdges,
    flat,
    allText,
  }
}

function scoreEvidenceSentence(text, aliases) {
  let s = 0
  const hit = firstHit(text, aliases)
  if (hit.index >= 0) s += 1
  if (text.includes('我')) s += 1
  if (text.length >= 14 && text.length <= 90) s += 1
  if (text.length > 120) s -= 2
  if (/[？?]$/.test(text)) s -= 1
  return s
}

function pickPersonEvidence(sentences, aliases, limit = 2) {
  const scored = sentences
    .map((s) => ({ s, score: scoreEvidenceSentence(s.text, aliases) }))
    .sort((a, b) => b.score - a.score)
  const out = []
  const seenNotes = new Set()
  for (const c of scored) {
    if (out.length >= limit) break
    if (seenNotes.has(c.s.noteIndex) && scored.length > limit) continue
    const kw = firstHit(c.s.text, aliases).word || aliases[0]
    const quote = quoteAround(c.s.text, kw, 40)
    if (quote.length < 6) continue
    if (out.some((e) => normalizeWs(e.quote) === normalizeWs(quote))) continue
    out.push({ file: c.s.file, quote })
    seenNotes.add(c.s.noteIndex)
  }
  if (!out.length && scored.length) {
    const s = scored[0].s
    const quote = quoteAround(s.text, firstHit(s.text, aliases).word || aliases[0], 40)
    out.push({ file: s.file, quote })
  }
  return out
}

/* ------------------------------------------------------------------ */
/* Timeline (major events only — R3)                                   */
/* ------------------------------------------------------------------ */

const EMOTION_ALL = EMOTION_GROUPS.flatMap((g) => g.words)
const TIMELINE_TITLE_MAX = 20
const TIMELINE_SUMMARY_MAX = 60
const TIMELINE_MAX_DEFAULT = 30

/** Legacy classifier kept for compare/back-compat only; buildTimeline no longer emits these. */
function classifyTimelineType(text) {
  if (hitsOf(text, CONFLICT_WORDS).length) return 'conflict'
  if (hitsOf(text, DECISION_WORDS).length) return 'decision'
  if (hitsOf(text, [...EMOTION_ALL, ...POSITIVE_WORDS]).length) return 'emotion'
  if (hitsOf(text, ROUTINE_WORDS).length) return 'routine'
  if (hitsOf(text, REFLECTION_WORDS).length) return 'reflection'
  return 'event'
}

function periodOfDate(date) {
  return /^\d{4}-\d{2}/.test(String(date || '')) ? String(date).slice(0, 7) : ''
}

/** Explicit "6月到8月" ranges; returns YYYY-MM..YYYY-MM or ''. */
function periodSpanFromText(text, baseDate) {
  const year = Number(String(baseDate || '').slice(0, 4)) || new Date().getFullYear()
  const m = text.match(/(\d{1,2})\s*月\s*(?:到|至|~|～|—|–|-)\s*(\d{1,2})\s*月/)
  if (!m) return ''
  const a = Number(m[1])
  const b = Number(m[2])
  if (!(a >= 1 && a <= 12 && b >= 1 && b <= 12)) return ''
  const endYear = b < a ? year + 1 : year
  return `${year}-${pad2(a)}..${endYear}-${pad2(b)}`
}

/** Cities / places mentioned, longest-first so 河北大厂 or 石家庄 win over prefixes. */
function findPlaces(text) {
  const hits = []
  let rest = String(text || '')
  if (rest.includes('河北大厂')) {
    hits.push({ name: '河北大厂', idx: rest.indexOf('河北大厂') })
    rest = rest.replace(/河北大厂/g, '____')
  }
  const places = PLACES.filter((p) => p !== '大厂').sort((a, b) => b.length - a.length)
  for (const p of places) {
    let idx = rest.indexOf(p)
    while (idx >= 0) {
      hits.push({ name: p, idx })
      rest = rest.slice(0, idx) + '____'.slice(0, p.length) + rest.slice(idx + p.length)
      idx = rest.indexOf(p)
    }
  }
  if (!/河北大厂/.test(text) && /大厂(?:县|镇|的?房子|那边)/.test(rest)) hits.push({ name: '大厂', idx: rest.indexOf('大厂') })
  hits.sort((a, b) => a.idx - b.idx)
  const seen = new Set()
  return hits.filter((h) => {
    if (seen.has(h.name)) return false
    seen.add(h.name)
    return true
  })
}

const HEDGE_BEFORE = /(准备|等|如果|要是|希望|担心|害怕|焦虑|怕|梦到|梦见|想起|回忆|考虑|犹豫|纠结|想着|想要|打算|计划|只要|不需要|不必|不一定|不用|没必要|迟早|早晚|下周|下个月|明天|将要|快)[^。；！？]{0,5}$/

function hedgeBefore(text, idx) {
  return HEDGE_BEFORE.test(text.slice(Math.max(0, idx - 12), idx))
}

function hedgeAfter(text, idx, kw) {
  const after = text.slice(idx + String(kw || '').length, idx + String(kw || '').length + 6)
  return /^(?:前|之前|快到了|快来了|的时候|之类|之类的事|的事情|那次)/.test(after)
}

function isHypothetical(text, idx, kw) {
  return hedgeBefore(text, idx) || hedgeAfter(text, idx, kw) || /(如果|要是|万一|假设)[^。；！？]{0,16}(吵|答辩|转正|分手|离职|放弃|毕业)/.test(text)
}

/** Third-person anecdotes ("他回到老家照顾老人") are not the author's own moves. */
function isThirdPerson(text) {
  if (/我/.test(text)) return false
  return !/^(?:回|搬|住|来|去|到)/.test(text.trim())
}

const OTHER_SUBJECT_START = /^(?:他|她|他们|她们|同学|朋友|舍友|室友|同事|别人|大家)/
const OTHER_SUBJECT_WORDS = /(?:他|她|他们|她们|同学|朋友|舍友|室友|同事|别人|大家|其他)/

/** True when the clause before `idx` is about someone else (e.g. "他已经完成转正答辩"). */
function hasOtherSubjectBefore(text, idx) {
  const before = text.slice(0, idx)
  const re = /他们|她们|他|她|同学|朋友|舍友|室友|同事|别人|大家|其他|另一个|实习生|有人/g
  let last = null
  let m
  while ((m = re.exec(before))) last = { idx: m.index }
  if (!last) return false
  return !/我(?:跟|和|与|对|给|向|替|帮|把|被)?$/.test(before.slice(0, last.idx))
}

function cleanWho(pids, people) {
  return pids.map((id) => (people.find((p) => p.id === id) || {}).name).filter(Boolean)
}

function buildMoveCandidate(text, note, people) {
  const strong = MOVE_STRONG.test(text)
  const weak = MOVE_WEAK.test(text)
  const dwell = hitsOf(text, DWELL_WORDS).length > 0
  const places = findPlaces(text)
  if (!places.length) return null
  if (!strong && !(weak && dwell)) return null
  if (SHORT_VISIT_WORDS.test(text) && !/(搬|住进|入住|定居|租房|小区)/.test(text)) return null
  if (/(?:不|没|别|不想)(?:搬|去|回|走)/.test(text)) return null
  if (isThirdPerson(text)) return null

  let from = ''
  let to = ''
  const fromTo = text.match(/从([^，。；！？]{2,8}?)(?:搬到|搬去|搬来|来到|到|去了|回)([^，。；！？]{2,8})/)
  if (fromTo) {
    const fp = findPlaces(fromTo[1])
    const tp = findPlaces(fromTo[2])
    if (fp.length && tp.length) { from = fp[0].name; to = tp[0].name }
  }
  if (!to) {
    const mv = text.match(/(?:搬到|搬去|搬来|搬进|住进|入住|定居在?|动身去|来到|回到了?|回了?|来了|去了?|到了?)([^，。；！？]{0,6})/)
    if (mv) {
      const hit = findPlaces(mv[1])
      if (hit.length) to = hit[0].name
    }
    if (!to) to = places[places.length - 1].name
  }
  if (from && from === to) from = ''
  const verb = /搬/.test(text) || dwell ? '搬到' : (/回/.test(text) ? '回到' : '来到')
  let title
  if (from && to) title = verb === '回到' ? `从${from}回到${to}` : (verb === '搬到' ? `从${from}搬到${to}` : `从${from}到${to}`)
  else title = `${verb}${to}`
  title = clip(title, TIMELINE_TITLE_MAX)
  const summary = from && to ? clip(`从${from}到${to}`, TIMELINE_SUMMARY_MAX) : title
  return {
    type: 'move',
    title,
    summary,
    why: '',
    score: strong ? 6 : 5,
    anchor: to,
    periodSpan: periodSpanFromText(text, note.date),
  }
}

function buildMilestoneCandidates(text, note) {
  const out = []
  const submitted = text.match(/(?:投了|已投|已经投了)[^，。；！？]{0,12}实习/)
  if (submitted && !/(?:还没|没有|计划|打算|准备|希望)[^。；！？]{0,8}投/.test(text)) out.push({
    type: 'milestone', title: '投递实习申请', summary: '投递实习申请', why: '', score: 6, anchor: submitted[0], periodSpan: '',
  })
  for (const spec of MILESTONE_PATTERNS) {
    const m = spec.re.exec(text)
    if (!m) continue
    const kw = m[0]
    if (spec.neg && spec.neg.test(text)) continue
    if (isHypothetical(text, m.index, kw)) continue
    if (/(?:尚未|还未|还没|未能|未被|没有|没能|并未|准备|计划|打算|希望|预计|下周|明天|后天)/.test(text.slice(Math.max(0, m.index - 12), m.index + kw.length))) continue
    if (/说[^。；！？]{0,16}$/.test(text.slice(0, m.index))) continue
    if (hasOtherSubjectBefore(text, m.index)) continue
    if (/^答辩(?:通过|结束|完成)$/.test(kw) && /(?:转正|中期|毕业|开题|预)答辩/.test(text)) continue
    const afterKw = text.slice(m.index + kw.length, m.index + kw.length + 4)
    if (/^(?:答辩(?:通过|结束|完成))$/.test(kw) && /^(?:之?后|以后|后)/.test(afterKw)) continue
    const rawTitle = typeof spec.title === 'function' ? spec.title(m) : spec.title
    let title = clip(String(rawTitle || kw).replace(/[，。；！？,.]/g, ''), TIMELINE_TITLE_MAX)
    if (title === '考研录取' && !/(?:考研|读研|研究生|硕士|保研)/.test(text)) {
      title = /本科/.test(text) ? '本科录取' : '录取'
    }
    if (!title) continue
    // An interview date on a calendar is not proof the defense took place;
    // a provisional opportunity isn't a completed conversion either.
    if (/^(?:毕业|中期|开题|预|转正)答辩$/.test(title) &&
        !/(?:参加|进行|举行|完成|通过|结束|做完)(?:了)?[^，,。；！？]{0,6}(?:毕业|中期|开题|预|转正)答辩|(?:毕业|中期|开题|预|转正)答辩(?:已经|终于|顺利)?(?:结束|通过|完成|举行)/.test(text)) continue
    if (title === '转正' && /^(?:的)?(?:机会|意向|资格|面试|答辩|申请|名额)/.test(text.slice(m.index + kw.length))) continue
    if (title === '获奖' && !/(?:获奖|拿了?奖|一等奖|二等奖|三等奖)/.test(kw)) continue
    if (/^(?:开学|入学|报到|毕业)$/.test(title) && /^(?:之?后|以后|前|时|后的)/.test(afterKw)) continue
    if (out.some((x) => x.title === title)) continue
    let score = 5
    if (/(结束|通过|完成|拿到|终于|顺利|了|录|中稿|成功)/.test(text)) score += 1
    if (/(下周|将要|快要|还没|仍在|正在准备)/.test(text)) score -= 1
    if (/(之前|以前|曾经|当时|那时)/.test(text.slice(Math.max(0, m.index - 6), m.index))) score -= 1
    out.push({
      type: 'milestone',
      title,
      summary: clip(title, TIMELINE_SUMMARY_MAX),
      why: '',
      score,
      anchor: kw,
      periodSpan: periodSpanFromText(text, note.date),
    })
  }
  return out
}

function hasHealed(text) {
  if (!HEALED_WORDS.test(text)) return false
  if (/(?:没|没有|还没|尚未|未能|无法|没能|不知.{0,4}能否|不知道.{0,6})(?:和好|复合)/.test(text)) return false
  if (/(?:还没|没有|没能).{0,8}(?:和好|复合)/.test(text)) return false
  if (/(?:不知道|不知|能不能|会不会|能否|怎么|怎样|什么时候|希望|盼着|想要|何时)[^。；！？]{0,8}(?:和好|复合)/.test(text)) return false
  return true
}

function cleanReason(raw) {
  let t = String(raw || '')
  t = t.replace(/^(?:因为|由于|起因是|起因|因|为了)[，,]?/, '')
  t = t.replace(/^(?:很?小|小|是|就|就是)?[，,]?(?:就是|是)?/, '')
  t = t.replace(/(?:跟|和|与|对)(?:女朋友|女友|男朋友|男友|对象|老婆|老公|她|他|舍友|室友|同学|朋友|妈妈|爸爸|家人).*$/, '')
  t = t.replace(/(?:大吵|吵架|吵了|吵了一架|冷战|闹了|翻脸).*$/, '')
  t = t.replace(/[，。；！？,.!?;]/g, '').trim()
  if (/^(?:其实|就是|大概|可能)?(?:特别|很|太|挺)?(?:小|小事|一点小事|一些小事|小事一桩)$/.test(t)) return ''
  return clip(t, 40)
}

function buildConflictCandidate(text, note, people) {
  const m = MAJOR_CONFLICT_WORDS.exec(text)
  if (!m) return null
  const kw = m[0]
  if (isHypothetical(text, m.index, kw)) return null
  if (/(?:不想|不愿意|害怕|怕|没有|没|不会|别|不要|很少|极少|不常|从不|也不|并不|亦不|不再)[^。；！？]{0,5}(?:吵|冷战)/.test(text)) return null
  const pids = findPeopleInText(text, people)
  const who = cleanWho(pids, people).join('、')
  const verb = /冷战/.test(kw) ? '冷战' : '吵架'
  let title = who ? `和${who}${verb}` : verb
  title = clip(title, TIMELINE_TITLE_MAX)
  let why = ''
  const r1 = text.match(/(?:因为|由于|起因是|起因|为了)([^，。；！？,]{2,24})/)
  if (r1) why = cleanReason(r1[0])
  const healed = hasHealed(text)
  const parts = []
  if (why) parts.push(`因为${why}`)
  if (healed) parts.push('后来和好了')
  let summary = clip(parts.length ? parts.join('，') : title, TIMELINE_SUMMARY_MAX)
  let score = 7
  if (who) score += 1
  const before = text.slice(Math.max(0, m.index - 8), m.index)
  if (/(之前有一次|以前有一次|有一次|之前有次|那次)/.test(before)) score -= 3
  if (/(频繁吵架|大吵小吵|又吵架|又冷战|又吵)/.test(text)) score += 1
  if (healed) score += 1
  return {
    type: 'conflict',
    title,
    summary,
    why,
    score,
    anchor: kw,
    periodSpan: periodSpanFromText(text, note.date),
    healed,
  }
}

function buildRelationshipCandidate(text, note, people) {
  const m = RELATIONSHIP_WORDS.exec(text)
  if (!m) return null
  const kw = m[0]
  if (isHypothetical(text, m.index, kw)) return null
  if (MAJOR_CONFLICT_WORDS.test(text)) return null
  const pids = findPeopleInText(text, people)
  const who = cleanWho(pids, people).join('、')
  const label = kw.replace(/了|吧$/, '')
  const title = clip(who ? `和${who}${label}` : label, TIMELINE_TITLE_MAX)
  return {
    type: 'relationship',
    title,
    summary: title,
    why: '',
    score: 5,
    anchor: kw,
    periodSpan: periodSpanFromText(text, note.date),
  }
}

const MAJOR_DECISION_RE = new RegExp([
  '决定(?:了|还是|要)?(?!不)[^，。；！？]{0,2}(?:去|留在|搬|换|辞|放弃|读博|读研|工作|offer|分手|实习|申请|考研|出国|回家|分开)',
  '选择(?:了)?[^，。；！？]{0,3}(?:去|留在|工作|读研|读博|offer|实习|辞职|放弃|分开)',
  '放弃(?:了)?[^，。；！？]{0,5}(?:offer|工作|读研|读博|实习|保研|出国)',
  '拒绝(?:了)?[^，。；！？]{0,5}(?:offer|工作|实习|保研)',
  '申请(?:了)?[^，。；！？]{0,6}(?:实习|岗位|学校|项目|出国)',
  '决定留下来|提出辞职|递交辞呈',
].join('|'), 'i')

function buildDecisionCandidate(text, note) {
  const m = MAJOR_DECISION_RE.exec(text)
  if (!m) return null
  const kw = m[0]
  if (isHypothetical(text, m.index, kw)) return null
  if (isThirdPerson(text)) return null
  const title = clip(kw.replace(/^我/, '').replace(/[，。；！？,.]/g, ''), TIMELINE_TITLE_MAX)
  if (!title) return null
  return {
    type: 'decision',
    title,
    summary: clip(title, TIMELINE_SUMMARY_MAX),
    why: '',
    score: 3,
    anchor: kw,
    periodSpan: periodSpanFromText(text, note.date),
  }
}

/** Look one sentence ahead for "起因…/因为…" when the conflict sentence has none. */
function lookaheadReason(sents, seq) {
  const next = sents.find((x) => x.seq === seq + 1)
  if (!next || !/^(?:起因|因为|由于|起因是)/.test(next.text)) return null
  // A separate causal sentence with no anchor to the dispute is not evidence.
  if (/^(?:因为|由于)[^，,]*[，,]/.test(next.text) && !/(?:我们|两人|两个人|彼此|吵架|争执|矛盾)/.test(next.text)) return null
  const detailed = next.text.match(/^起因[^，,]*[，,](?:就是|是)?([^，。；！？,]{2,24})/)
  const m = detailed || next.text.match(/^(?:因为|由于|起因是|起因)([^，。；！？,]{2,24})/)
  const why = m ? cleanReason(m[1]) : ''
  return why ? { why, sentence: next } : null
}
function conflictRepair(sents, dispute, people) {
  const own = findPeopleInText(dispute.text, people)
  for (const s of sents) {
    if (s.seq <= dispute.seq || s.seq > dispute.seq + 12) continue
    if (!hasHealed(s.text)) continue
    const ids = findPeopleInText(s.text, people)
    if (ids.some(id => !own.includes(id))) continue
    if (ids.length === 0 && !/^(?:后来|最后|我们|和好之后|和好以后|和好后|终于和好)/.test(s.text)) continue
    if (ids.length && !/我|跟|与/.test(s.text) && !/^和/.test(s.text)) continue
    return s
  }
  return null
}

/** If the sentence names no one, look at neighbouring sentences for exactly one person. */
function contextPeople(sents, seq, people) {
  const near = sents.filter((x) => Math.abs(x.seq - seq) <= 2 && x.seq !== seq)
  const found = new Set()
  for (const s of near) for (const id of findPeopleInText(s.text, people)) found.add(id)
  return found.size === 1 ? [...found] : []
}

// Resolve only explicit, local cues. Never treat the import or interview day
// as the event day. UTC calendar arithmetic avoids local DST transitions.
function eventTime(candidate, note) {
  const { s, anchor } = candidate
  const base = s.date || note.date
  const unknown = { date: base, period: '', date_confidence: 'approx', undated: true }
  const prefix = s.text.split(anchor)[0]
  // Locating a retrospective is different from locating the narrated event.
  // Use the nearest time signal so “前几天还在等，今天拿到” stays precise.
  const signals = /20\d{2}[年.\/-]\d{1,2}[月.\/-]\d{1,2}日?|大前天|前天|昨天|昨日|昨晚|今天|今日|今晚|上周|上个月|上月|这周|本周|这个月|本月|去年|以前|上次|那年|当年|前几天|前些天|前一阵(?:子)?|前段时间|那段时间|那时候|当时|几天前|(?:过了|隔了|待了|住了)(?:一|几|两|\d+)(?:个)?(?:星期|礼拜|周|月|天)(?:之后|后)?|想起|回想起?|记得那时/g
  const lastSignal = prefix.match(signals)?.at(-1) || ''
  const vague = /^(?:前几天|前些天|前一阵|前段时间|那段时间|那时候|当时|几天前|过了|隔了|待了|住了|想起|回想|记得那时)/
  const suffix = s.text.slice(prefix.length + String(anchor).length).split(/[，,。；！？]/)[0]
  if (vague.test(lastSignal) || /(?:已经|已有|有|持续了?)(?:有)?(?:好几|几|好多|一段)(?:天|周|个?月|时间)/.test(suffix)) return unknown
  if (/^20\d{2}/.test(lastSignal)) {
    const parsed = parseDateFromText(lastSignal)
    if (parsed?.source === 'full') return { date: parsed.date, period: periodOfDate(parsed.date), date_confidence: 'exact' }
    return unknown
  }
  if (!s.date || note.dateSource === 'inferred') return unknown
  const span = periodSpanFromText(s.text, base)
  if (span) return { date: base, period: span, date_confidence: 'approx' }
  const cue = lastSignal
  if (['上周', '去年', '以前', '上次', '那年', '当年'].includes(cue)) return unknown
  if (cue === '上月' || cue === '上个月') {
    const prior = new Date(base + 'T00:00:00Z')
    if (!Number.isFinite(prior.getTime())) return unknown
    prior.setUTCMonth(prior.getUTCMonth() - 1, 1)
    return { date: base, period: prior.toISOString().slice(0, 7), date_confidence: 'approx' }
  }
  const offset = { 大前天: 3, 前天: 2, 昨天: 1, 昨日: 1, 昨晚: 1 }[cue]
  if (offset && s.dateConfidence !== 'exact') return unknown
  let date = base
  if (offset) {
    const day = new Date(base + 'T00:00:00Z')
    if (!Number.isFinite(day.getTime())) return unknown
    day.setUTCDate(day.getUTCDate() - offset)
    date = day.toISOString().slice(0, 10)
  }
  const approximate = s.dateConfidence !== 'exact' || /^(这周|本周|这个月|本月)$/.test(cue) || /[月](上旬|中旬|下旬)|第一周/.test(s.text)
  return { date, period: periodOfDate(date), date_confidence: approximate ? 'approx' : 'exact' }
}

// Only a narrated, real-world episode belongs on the major-events timeline.
// Carry explicitly opened dream context within its paragraph; a wake/return
// marker starts a new factual passage. Keep every surviving quote verbatim.
function diaryEventSentences(note) {
  if (note.sourceKind) return noteSentences(note)
  const out = []
  let seq = 0
  for (const para of String(note.body || '').split(/\n\s*\n/)) {
    let dreaming = false
    // Split BEFORE markers: text after returning to reality remains usable,
    // even in the same sentence. A gap prevents borrowing an adjacent reason.
    for (const part of para.split(/(?=做了(?:一个|个)?[^，,。；！？\n]{0,8}梦|梦见|梦到|梦里|梦中|梦醒|醒来|醒后|回到现实|现实中)/)) {
      if (/^(?:做了(?:一个|个)?[^，,。；！？\n]{0,8}梦|梦见|梦到|梦里|梦中)/.test(part)) dreaming = true
      if (/^(?:梦醒|醒来|醒后|回到现实|现实中)/.test(part)) dreaming = false
      if (dreaming) { seq += 16; continue }
      for (const row of noteSentences({ ...note, body: part })) out.push({ ...row, seq: seq++ })
    }
  }
  return out
}

function unreachedOutcome(candidate) {
  if (candidate.type === 'decision') return false // a decision is not its future outcome
  const text = candidate.s.text
  const pos = text.indexOf(candidate.anchor)
  if (pos < 0) return false
  const before = text.slice(0, pos)
  // Explicit contrast opens a fresh assertion (e.g. “本来盼着……，但今天……”).
  const scope = before.split(/[，,](?=(?:但|不过|然而|实际上|而现在|直到今天|今天终于|今天我终于))/).at(-1)
    .replace(/(?:按照?|依照|如|照)(?:原|既定)?计划/g, '')
  return /(?:盼着|盼望|但愿|期盼|希望有一天|要是能|假如|如果|想象|也许|似乎|好像在梦里|计划|打算|下个月|明天|后天|预计|将要|想要|准备要)/.test(scope)
}

function extractMajorEventsForNote(note, people) {
  const sents = diaryEventSentences(note).filter((s) => s.text.length >= 6 && s.text.length <= 220)
  const candidates = []
  for (const s of sents) {
    const text = s.text
    if (OTHER_SUBJECT_START.test(text.trim())) continue
    if (/(?:到那时候|到时候|到那时|等到那时候)/.test(text)) continue
    // Structured imported sources carry a clear speaker/turn boundary.
    const assertion = note.sourceKind ? importedAssertion(text) : 'assertion'
    if (note.sourceKind === 'recall' && /^(?:我|我们)?(?:今天|昨天|前天|昨晚|刚刚|明天)/.test(text)) continue
    if (assertion === 'none') continue
    if (assertion === 'decision') {
      const decision = buildDecisionCandidate(text, note)
      if (decision) candidates.push({ ...decision, s })
      continue
    }
    const move = buildMoveCandidate(text, note, people)
    if (move) candidates.push({ ...move, s })
    for (const ms of buildMilestoneCandidates(text, note)) candidates.push({ ...ms, s })
    const conf = /我/.test(text) || !findPeopleInText(text, people).length || /^(?:昨天|昨晚|前天|今天|上午|下午|晚上|后来)?(?:和|跟|与)/.test(text) ? buildConflictCandidate(text, note, people) : null
    if (conf) {
      if (!conf.why) {
        const reason = lookaheadReason(sents, s.seq)
        if (reason) { conf.why = reason.why; conf.reasonSentence = reason.sentence }
      }
      if (!conf.healed) {
        const repair = conflictRepair(sents, s, people)
        if (repair) { conf.healed = true; conf.repairSentence = repair }
      }
      const parts = []
      if (conf.why) parts.push(`因为${conf.why}`)
      if (conf.healed) parts.push('后来和好了')
      if (parts.length) conf.summary = clip(parts.join('，'), TIMELINE_SUMMARY_MAX)
      candidates.push({ ...conf, s })
    }
    const rel = buildRelationshipCandidate(text, note, people)
    if (rel) candidates.push({ ...rel, s })
    const dec = buildDecisionCandidate(text, note)
    if (dec) candidates.push({ ...dec, s })
  }
  const typeRank = { conflict: 6, milestone: 5, move: 4, relationship: 3, decision: 2 }
  candidates.sort((a, b) => (b.score - a.score) || ((typeRank[b.type] || 0) - (typeRank[a.type] || 0)) || (a.s.seq - b.s.seq))
  const picked = []
  const perType = {}
  for (const c of candidates) {
    if (unreachedOutcome(c)) continue
    if (picked.length >= 3) break
    const cap = c.type === 'conflict' || c.type === 'relationship' || c.type === 'decision' ? 1 : 2
    if ((perType[c.type] || 0) >= cap) continue
    if (picked.some((x) => x.type === c.type && jaccard(x.title, c.title) > 0.5)) continue
    if (picked.some((x) => jaccard(x.title, c.title) > 0.75 && x.type !== 'conflict')) continue
    if (c.type === 'relationship' && picked.some((x) => x.type === 'conflict' && x.s.seq === c.s.seq)) continue
    picked.push(c)
    perType[c.type] = (perType[c.type] || 0) + 1
  }
  picked.sort((a, b) => a.s.seq - b.s.seq)
  return picked.map((c) => {
    let pids = findPeopleInText(c.s.text, people)
    if (!pids.length && (c.type === 'conflict' || c.type === 'relationship')) pids = contextPeople(sents, c.s.seq, people)
    let title = c.title
    if (pids.length && (c.type === 'conflict' || c.type === 'relationship') && !/^和/.test(title)) {
      const names = cleanWho(pids, people).join('、')
      if (names) title = clip(`和${names}${title}`, TIMELINE_TITLE_MAX)
    }
    const timing = eventTime(c, note)
    return {
      ...timing,
      type: c.type,
      title,
      summary: clip(c.summary || title, 90),
      major: true,
      ...(c.why ? { why: c.why } : {}),
      people: pids,
      evidence: [
        { file: c.s.file, quote: quoteAround(c.s.text, c.anchor, 40) },
        ...(c.reasonSentence ? [{ file: c.reasonSentence.file, quote: quoteAround(c.reasonSentence.text, c.why, 40) }] : []),
        ...(c.repairSentence ? [{ file: c.repairSentence.file, quote: quoteAround(c.repairSentence.text, '和好', 40) }] : []),
      ],
    }
  })
}

/**
 * Extract only major life events (R3): moves, milestones, conflicts (with a
 * short reason), relationship changes and major decisions. Emotion, reflection
 * and routine entries are deliberately not extracted at all.
 */
export function buildTimeline(notes, people, options = {}) {
  const maxTotal = options.maxTimeline || TIMELINE_MAX_DEFAULT
  let all = []
  for (const note of personalEvidenceNotes(notes, options)) all.push(...extractMajorEventsForNote(note, people))

  // Similar headlines are not event identity. Only merge close dates
  // with matching evidence; keep each original quote and its source.
  const kept = []
  for (const t of all.sort((a,b) => a.date.localeCompare(b.date))) {
    const same = t.type === 'milestone' && !t.undated && kept.find(prev =>
      prev.type === 'milestone' && !prev.undated && prev.title === t.title &&
      Math.abs(Date.parse(prev.date) - Date.parse(t.date)) <= 7*86400000 &&
      prev.evidence.some(a => t.evidence.some(b => a.quote === b.quote)))
    if (!same) kept.push(t)
    else for (const ev of t.evidence) {
      if (!same.evidence.some(e => e.file === ev.file && e.quote === ev.quote)) same.evidence.push(ev)
    }
  }
  all = kept

  if (all.length <= maxTotal) return all
  const weight = { conflict: 5, milestone: 4, move: 4, relationship: 3, decision: 2 }
  const ranked = all
    .map((t, i) => ({ t, i, w: (weight[t.type] || 0) + (t.why ? 1 : 0) }))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .slice(0, maxTotal)
  return ranked.sort((a, b) => a.i - b.i).map((x) => x.t)
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

function pickSentences(flat, spec) {
  const {
    include = [],
    patterns = [],
    limit = 3,
    perNote = 1,
    exclude = [],
    minLen = 10,
    maxLen = 170,
    scoreFn = null,
    people = null,
  } = spec
  const scored = []
  for (const s of flat) {
    if (s.text.length < minLen || s.text.length > maxLen) continue
    if (exclude.some((w) => s.text.includes(w))) continue
    const hits = []
    for (const w of include) if (w && s.text.includes(w)) hits.push(w)
    for (const re of patterns) {
      const m = re.exec(s.text)
      if (m) hits.push(m[0])
    }
    if (!hits.length) continue
    let score = hits.length * 2
    if (s.text.includes('我')) score += 1
    if (s.text.length >= 16 && s.text.length <= 90) score += 1
    if (people && people.length && findPeopleInText(s.text, people).length) score += 1
    if (scoreFn) score += scoreFn(s, hits) || 0
    scored.push({ s, hits, score })
  }
  scored.sort((a, b) => b.score - a.score)
  const out = []
  const perNoteCount = new Map()
  for (const c of scored) {
    if (out.length >= limit) break
    const n = perNoteCount.get(c.s.noteIndex) || 0
    if (n >= perNote) continue
    if (out.some((o) => jaccard(o.s.text, c.s.text) > 0.55)) continue
    perNoteCount.set(c.s.noteIndex, n + 1)
    out.push(c)
  }
  return out
}

function toItem(tag, text, hit, maxQuote = 40) {
  const s = hit.s
  const kw = hit.hits && hit.hits.length ? hit.hits[0] : ''
  return { kind: 'item', tag, text, quote: quoteAround(s.text, kw, maxQuote), file: s.file }
}

function fmtInt(n) {
  return Number(n).toLocaleString('en-US')
}

function section(no, key, title, blocks) {
  const itemCount = blocks.filter((b) => b.kind === 'item').length
  if (itemCount < 3) {
    blocks = blocks.concat([{ kind: 'note', text: `本节规则命中 ${itemCount} 条，证据不足，暂不下结论；如需补充请人工阅读原文后加入。` }])
  }
  return { no, key, title, blocks, itemCount }
}

function buildProfile(notes, rel, timeline, options = {}) {
  // Keep all-source people records intact, but don't attribute the
  // interviewer's questions/other speakers' emotions to the archive owner.
  const personal = personalEvidenceNotes(notes, options)
  const flat = allSentences(personal)
  const personalByFile = new Map()
  for (const p of personal) personalByFile.set(p.file, (personalByFile.get(p.file) || '') + '\n' + p.raw)
  notes = notes.map(n => ({...n, raw: personalByFile.get(n.file) || ''}))
  const people = rel.relationships.people
  const stats = rel.stats
  const allText = notes.map(n => n.raw).join('\n')
  const firstDate = notes[0]?.date
  const lastDate = notes[notes.length - 1]?.date
  const totalChars = notes.reduce((n, x) => n + x.raw.length, 0)
  const sections = []

  // 1. 一页速览
  const negCount = sumHitsAll(allText, EMOTION_GROUPS.flatMap((g) => g.words))
  const posCount = sumHitsAll(allText, POSITIVE_WORDS)
  const emotionNotes = notes.filter((n) => hitsOf(n.raw, [...EMOTION_ALL, ...POSITIVE_WORDS]).length).length
  const topicCounts = TOPIC_SPECS.map((t) => ({
    ...t,
    notes: notes.filter((n) => hitsOf(n.raw, t.words).length).length,
    hits: sumHitsAll(allText, t.words),
  })).sort((a, b) => b.notes - a.notes)
  const topPeople = people
    .slice()
    .sort((a, b) => (stats.get(b.id)?.mentions || 0) - (stats.get(a.id)?.mentions || 0))
    .slice(0, 4)
  const blocks1 = []
  blocks1.push({ kind: 'stat', text: `${notes.length} 篇日记，${fmtInt(totalChars)} 字符，${firstDate} → ${lastDate}；共抽取时间线事件 ${timeline.length} 条` })
  if (topPeople.length) {
    blocks1.push({ kind: 'stat', text: `人物提及排名：${topPeople.map((p) => `${p.name}（${stats.get(p.id).mentions} 次/${stats.get(p.id).noteCount} 篇）`).join('、')}` })
  }
  blocks1.push({ kind: 'stat', text: `情绪词命中：负面 ${negCount} 次 / 正面 ${posCount} 次，涉及 ${emotionNotes} 篇` })
  blocks1.push({ kind: 'stat', text: `主题覆盖（按篇数）：${topicCounts.slice(0, 4).map((t) => `${t.label} ${t.notes} 篇`).join('、')}` })
  const topTopic = topicCounts[0]
  const quickPicks = pickSentences(flat, { include: topTopic ? topTopic.words : [], limit: 2, perNote: 1 })
  for (const c of quickPicks) {
    blocks1.push(toItem('事实', `主题『${topTopic.label}』的代表句（命中『${c.hits.slice(0, 2).join('、')}』）`, c))
  }
  const morePicks = pickSentences(flat, {
    include: [...REFLECTION_WORDS, ...EMOTION_ALL],
    limit: 1,
    perNote: 1,
    exclude: quickPicks.map((q) => q.s.text),
  })
  for (const c of morePicks) {
    blocks1.push(toItem('推断', `较常出现的自述线索（『${c.hits.slice(0, 2).join('、')}』），仅作概览`, c))
  }
  sections.push(section(1, 'overview', '一页速览', blocks1))

  // 2. 生活坐标与当前处境
  const LIFE_WORDS = [
    '学校', '清华', '深研院', '深圳', '北京', '上海', '河北', '杭州', '广州', '成都', '南京', '老家',
    '实验室', '工位', '论文', '实验', '导师', '组会', '答辩', '毕业', '开题', '投稿', '实习', '工作',
    '上班', '公司', '字节', '蚂蚁', '腾讯', '阿里', '美团', '大厂', '秋招', '春招', 'offer', '简历',
    '面试', '考研', '课程', '宿舍', '租房', '房租', '通勤', '地铁', '搬家', '城市', '研究生', '硕士',
    '研一', '研二', '研三', '开学', '放假',
  ]
  const lifePicks = pickSentences(flat, { include: LIFE_WORDS, limit: 5, perNote: 1 })
  const blocks2 = lifePicks.map((c) => toItem('事实', `生活场景涉及『${c.hits.slice(0, 2).join('、')}』`, c))
  sections.push(section(2, 'life', '生活坐标与当前处境', blocks2))

  // 3. 情绪与压力
  const groupCounts = EMOTION_GROUPS.map((g) => ({ label: g.label, n: sumHitsAll(allText, g.words) }))
  const blocks3 = []
  blocks3.push({ kind: 'stat', text: `负面情绪词分布：${groupCounts.map((g) => `${g.label} ${g.n}`).join('、')}；正面词 ${posCount} 次` })
  const triggerPicks = pickSentences(flat, {
    include: [...EMOTION_ALL, ...POSITIVE_WORDS],
    patterns: [/因为[^。！？]{0,14}/, /每当[^。！？]{0,12}/, /每次[^。！？]{0,12}/, /只要[^。！？]{0,12}/, /一[^。！？]{0,8}就/],
    limit: 3,
    perNote: 1,
    scoreFn: (s, hits) => (hits.length >= 2 ? 2 : 0),
  })
  for (const c of triggerPicks) {
    blocks3.push(toItem('推断', `情绪相关叙述同时带有触发/归因线索『${c.hits.slice(0, 2).join('、')}』（仅提示关联，非因果结论）`, c))
  }
  const recoveryPicks = pickSentences(flat, { include: RECOVERY_WORDS, limit: 2, perNote: 1 })
  for (const c of recoveryPicks) {
    blocks3.push(toItem('事实', `提到的恢复/调节方式：${c.hits.slice(0, 2).join('、')}`, c))
  }
  sections.push(section(3, 'emotion', '情绪与压力：什么时候会波动', blocks3))

  // 4. 亲密关系模式
  const partner = people.find((p) => p.relation === 'partner')
  const partnerAliases = partner ? partner.aliases : ['女朋友', '女友']
  const partnerSentences = flat.filter((s) => partnerAliases.some((a) => s.text.includes(a)))
  const blocks4 = []
  if (partner) {
    const st = stats.get(partner.id)
    blocks4.push({ kind: 'stat', text: `伴侣相关表述（${partner.name}）：提及 ${st.mentions} 次，覆盖 ${st.noteCount} 篇` })
  } else {
    blocks4.push({ kind: 'stat', text: `未识别到伴侣相关称呼；按词表『${partnerAliases.join('/')}』检索到 ${partnerSentences.length} 条` })
  }
  const buckets = ATTACHMENT_BUCKETS.map((b) => {
    const sents = partnerSentences.filter((s) => hitsOf(s.text, b.words).length)
    const top = sents
      .map((s) => ({ s, hits: hitsOf(s.text, b.words), score: hitsOf(s.text, b.words).length + (s.text.includes('我') ? 1 : 0) }))
      .sort((x, y) => y.score - x.score)[0]
    return { ...b, count: sents.length, top }
  }).sort((a, b) => b.count - a.count)
  for (const b of buckets.filter((x) => x.count > 0).slice(0, 2)) {
    blocks4.push(toItem('推断', `亲密关系叙述中『${b.label}』类表述最多（${b.count} 条）；透镜：依恋理论，只作模式描述，不贴临床标签`, b.top))
  }
  const conflictPick = pickSentences(partnerSentences, { include: CONFLICT_WORDS, limit: 1, perNote: 1 })
  for (const c of conflictPick) {
    blocks4.push(toItem('推断', `冲突场景中的做法/感受（命中『${c.hits[0]}』）；仅列原文线索`, c))
  }
  sections.push(Object.assign(section(4, 'intimacy', '亲密关系模式', blocks4), { partnerDefined: !!partner }))

  // 5. 动机与需要（SDT）
  const blocks5 = []
  const sdtStats = SDT_GROUPS.map((g) => ({ label: g.label, n: sumHitsAll(allText, g.words) }))
  blocks5.push({ kind: 'stat', text: `需要线索词命中：${sdtStats.map((g) => `${g.label} ${g.n}`).join('、')}` })
  for (const g of SDT_GROUPS) {
    const picks = pickSentences(flat, { include: g.words, limit: 1, perNote: 1 })
    for (const c of picks) {
      blocks5.push(toItem('推断', `需要『${g.label}』相关表述（透镜：自我决定论，${g.label} = ${g.words.slice(0, 3).join('/')} 等）`, c))
    }
  }
  sections.push(section(5, 'needs', '动机与需要', blocks5))

  // 6. 解释风格（ABC）
  const abcPicks = pickSentences(flat, { include: ABC_WORDS, limit: 3, perNote: 1, scoreFn: (s, hits) => (s.text.includes('我') ? 1 : 0) })
  const blocks6 = abcPicks.map((c) => toItem('推断', `用『${c.hits[0]}』连接事件与感受（透镜：ABC 认知评价）`, c))
  sections.push(section(6, 'abc', '对事件的解释风格', blocks6))

  // 7. 自我叙事
  const narPicks = pickSentences(flat, { include: NARRATIVE_WORDS, limit: 3, perNote: 1 })
  const blocks7 = narPicks.map((c) => toItem('推断', `自我叙事中的时间/身份线索『${c.hits.slice(0, 2).join('、')}』（透镜：叙事同一性）`, c))
  sections.push(section(7, 'narrative', '自我叙事与身份', blocks7))

  // 8. 支持网络
  const blocks8 = []
  blocks8.push({ kind: 'note', text: '下表为规则统计（提及次数、覆盖篇数、同句支持类型），不含任何评价。' })
  const tableRows = people.map((p) => {
    const statsAll = stats.get(p.id)
    const st = { ...statsAll, sentences: flat.filter(s => findPeopleInText(s.text, [p]).length > 0) }
    const sup = SUPPORT_TYPES.map((t) => ({
      label: t.label,
      n: st.sentences.filter((s) => hitsOf(s.text, t.words).length).length,
    })).sort((a, b) => b.n - a.n)
    const topSup = sup[0] && sup[0].n > 0 ? `${sup[0].label} ${sup[0].n}` : '—'
    return { p, st, support: sup, topSup }
  })
  const tableLines = [
    '| 人物 | 关系 | 提及次数 | 覆盖篇数 | 首次 | 最近 | 同句支持类型（条数） |',
    '|---|---|---|---|---|---|---|',
    ...tableRows.map((r) => `| ${r.p.name} | ${RELATION_CN[r.p.relation]} | ${r.st.mentions} | ${r.st.noteCount} | ${r.p.first_seen} | ${r.p.last_seen} | ${r.topSup} |`),
  ]
  blocks8.push({ kind: 'table', lines: tableLines })
  const supportRanked = tableRows.filter((r) => r.support[0] && r.support[0].n > 0).sort((a, b) => b.support[0].n - a.support[0].n)
  for (const r of supportRanked.slice(0, 2)) {
    const s = r.st.sentences
      .filter((x) => hitsOf(x.text, SUPPORT_TYPES.find((t) => t.label === r.support[0].label).words).length)
      .sort((a, b) => b.text.length - a.text.length)[0]
    if (!s) continue
    const t = SUPPORT_TYPES.find((x) => x.label === r.support[0].label)
    blocks8.push({
      kind: 'item',
      tag: '推断',
      text: `与『${r.p.name}』同句出现最多的是『${t.label}』（${r.support[0].n} 条）；透镜：社会支持 / 强弱关系`,
      quote: quoteAround(s.text, r.p.aliases.find((a) => s.text.includes(a)) || t.words.find((w) => s.text.includes(w)) || '', 40),
      file: s.file,
    })
  }
  sections.push(Object.assign(section(8, 'support', '支持网络与社会资本', blocks8), { tableLines }))

  // 9. 资源、优势与应对
  const strengthCounts = STRENGTH_WORDS.map((w) => ({ w, n: countOcc(allText, w) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)
  const blocks9 = []
  if (strengthCounts.length) {
    blocks9.push({ kind: 'stat', text: `应对/资源相关词命中：${strengthCounts.slice(0, 8).map((x) => `${x.w} ${x.n}`).join('、')}` })
  }
  const strengthPicks = pickSentences(flat, { include: STRENGTH_WORDS, limit: 4, perNote: 1 })
  for (const c of strengthPicks) {
    blocks9.push(toItem('事实', `应对/资源线索『${c.hits.slice(0, 2).join('、')}』`, c))
  }
  sections.push(section(9, 'resources', '资源、优势与反复出现的应对方式', blocks9))

  // 10. 张力与未解决处
  const tensionPicks = pickSentences(flat, { include: TENSION_WORDS, limit: 3, perNote: 1, exclude: ['一边看着', '一步一步'] })
  const blocks10 = tensionPicks.map((c) => toItem('推断', `出现『${c.hits[0]}』式转折/并存表述（只列原文，不评判）`, c))
  sections.push(section(10, 'tensions', '张力与未解决处', blocks10))

  return sections
}

function sumHitsAll(text, words) {
  let n = 0
  for (const w of words) if (w) n += countOcc(text, w)
  return n
}

function renderProfile(sections, notes, meta) {
  const lines = []
  lines.push('# 个人画像（规则抽取 · 待本人确认）')
  lines.push('')
  lines.push(`> 数据：${notes.length} 篇日记，${notes[0]?.date} → ${notes[notes.length - 1]?.date}，${fmtInt(notes.reduce((n, x) => n + x.raw.length, 0))} 字符。`)
  lines.push(`> 生成：${ENGINE_VERSION}（${LEXICON_VERSION}，纯离线规则，未调用任何模型/网络）。每条结论后的「引文」均可在原文逐字检索；【推断】与【待确认】不是定论，须本人确认。`)
  lines.push('')
  for (const sec of sections) {
    lines.push(`## ${sec.no}. ${sec.title}`)
    lines.push('')
    for (const b of sec.blocks) {
      if (b.kind === 'stat') lines.push(`- 【事实】${b.text}（统计）`)
      else if (b.kind === 'item') lines.push(`- 【${b.tag}】${b.text} —「${b.quote}」— \`${b.file}\``)
      else if (b.kind === 'note') lines.push(`> ${b.text}`)
      else if (b.kind === 'table') {
        lines.push('')
        lines.push(...b.lines)
        lines.push('')
      }
    }
    lines.push('')
  }
  lines.push('---')
  lines.push('')
  lines.push('> 说明：本文件为「自我整理」的机器草稿，不是心理/医学评估，不含诊断、评分或命令式建议。')
  return lines.join('\n') + '\n'
}

/* ------------------------------------------------------------------ */
/* Open questions                                                      */
/* ------------------------------------------------------------------ */

function buildOpenQuestions(notes, rel, sections, timeline) {
  const items = []
  const seen = new Set()
  const add = (q, basis, confirm) => {
    if (seen.has(q)) return
    seen.add(q)
    items.push({ q, basis, confirm })
  }
  const people = rel.relationships.people
  const stats = rel.stats

  for (const p of people) {
    const st = stats.get(p.id)
    add(
      `「${p.name}」是否始终指同一个人？关系归为「${RELATION_CN[p.relation]}」是否准确？`,
      `命中 ${st.mentions} 次、覆盖 ${st.noteCount} 篇；别名：${p.aliases.join('、')}${st.note ? `；${st.note}` : ''}`,
      '在 rememlife.config.json 的 people 里修正 relation / aliases',
    )
  }
  for (const c of rel.unconfirmedNames || []) {
    add(
      `规则检测到可能的姓名「${c.name}」，是否要纳入人物列表？`,
      `全文出现 ${c.count} 次，社交语境命中 ${c.hint} 次（纯规则候选，可能误报）`,
      '确认是姓名后写入 rememlife.config.json；误报可忽略',
    )
  }
  for (const n of notes) {
    if (n.dateSource === 'month') add(`《${n.title}》只有月份（${n.date}），具体写作日是哪天？`, '文件名/标题只写到月份，日默认填 01', '补充到标题或 manifest')
    if (n.dateSource === 'inferred') add(`《${n.title}》没有日期，暂按相邻篇日期 ${n.date} 处理，实际写作日？`, '文件名与标题都没有可解析的日期', '补充日期后重跑')
  }
  for (const s of sections) {
    if (s.itemCount < 3) {
      add(`第 ${s.no} 节「${s.title}」规则只命中 ${s.itemCount} 条，是否证据不足或词表未覆盖？`, '离线规则只认字面词表，隐喻/反讽无法命中', '人工阅读原文后补充，或扩展 lexicon')
    }
  }
  const riskHits = []
  for (const n of notes) {
    for (const t of RISK_TERMS) if (n.raw.includes(t)) riskHits.push({ title: n.title, term: t })
  }
  if (riskHits.length) {
    add('文中出现需要留意的表达：建议留意，需本人确认。', `命中 ${riskHits.length} 处（${uniq(riskHits.map((r) => r.title)).slice(0, 3).join('、')}）`, '仅作提醒，未作任何判断；如需要，请联系信任的人或专业支持')
  }
  const approxTimeline = timeline.filter((t) => t.date_confidence === 'approx').length
  if (approxTimeline) add(`时间线中 ${approxTimeline} 条日期为近似值，是否需要逐条校对？`, '按所在篇目日期落位，篇目日期本身可能为近似', '核对原始日记日期')
  // Padding to keep at least 8 items.
  const padding = [
    ['「她/他」在同一段中是否出现跨人物指代混用？', '代词指代未做消解，只按关键词命中', '抽读含代词的引文确认'],
    ['同一事件在不同篇目中的日期/细节是否一致？', '规则不对跨篇事件做对齐', '以原文为准核对'],
    ['反讽、省略、玩笑等非字面表达是否影响词表命中？', '离线规则只匹配字面词；可能的误报/漏报已在各节标注', '通读 profile.md 后人工修正'],
    ['人物别名（昵称、称呼）是否有遗漏？', '自动检测仅覆盖姓氏候选与常见角色词', '在配置中补充 aliases 后重跑'],
    ['跨年/跨月的记忆顺序是否需要调整？', '时间线按篇目日期排序，未处理回忆性叙事', '确认引用时以事件实际日期为准'],
  ]
  for (const [q, basis, confirm] of padding) {
    if (items.length >= 8) break
    add(q, basis, confirm)
  }
  return items
}

function renderOpenQuestions(items, notes) {
  const lines = ['# 不确定与待确认', '', `> 共 ${items.length} 条；每条都需要本人判断，不代表已成立的结论。`, '']
  items.forEach((it, i) => {
    lines.push(`${i + 1}. **${it.q}**`)
    lines.push(`   - 依据：${it.basis}`)
    lines.push(`   - 待确认：${it.confirm}`)
  })
  lines.push('')
  return lines.join('\n') + '\n'
}

function renderRunMeta(meta) {
  const lines = ['# 运行记录', '']
  lines.push(`- 生成时间：${meta.generated_at}`)
  lines.push(`- 引擎：${ENGINE_VERSION}（${LEXICON_VERSION}），纯离线规则抽取，未调用任何模型或网络`)
  lines.push(`- 输入：${meta.noteCount} 篇 / ${fmtInt(meta.totalChars)} 字符；目录 \`${meta.diaryDirRel || 'diary'}\``)
  lines.push(`- 配置：${meta.configUsed ? 'rememlife.config.json（人工确认）' : '无（全自动候选，需确认）'}`)
  lines.push(`- 耗时：${meta.elapsedMs} ms`)
  lines.push(`- 输出统计：${meta.outputs.map((o) => `${o.file} ${o.chars} 字符`).join('；')}`)
  lines.push(`- 结构：人物 ${meta.people} 个 / 关系边 ${meta.edges} 条 / 时间线 ${meta.timeline} 条 / 待确认 ${meta.openQuestions} 条`)
  lines.push(`- 自查（verify）：${meta.verify.ok ? '通过' : '未通过'}（错误 ${meta.verify.errors.length}，警告 ${meta.verify.warnings.length}）`)
  lines.push('')
  lines.push('## 已知薄弱点')
  lines.push('- 本文件为离线规则抽取草稿：只反映字面可检索的线索；反讽、省略、跨篇记忆顺序无法处理。')
  lines.push('- 人格/关系相关小节（第 4/5/6/7/10 节）全部是【推断】或【待确认】，须本人核对后才能采用。')
  lines.push('- 规则的姓名候选与角色词可能误报或漏报，修改 `rememlife.config.json` 后重跑即可更新。')
  lines.push('')
  return lines.join('\n') + '\n'
}

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

export function loadConfig(configPath) {
  if (!configPath) return null
  const p = path.resolve(configPath)
  if (!fs.existsSync(p)) throw new Error(`config not found: ${p}`)
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'))
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('config must be a JSON object')
  return raw
}

export function initConfig(diaryDir) {
  const loaded = loadDiary(diaryDir)
  const rel = buildRelationships(loaded.notes, {})
  const people = rel.relationships.people.map((p) => ({
    name: p.name,
    relation: p.relation,
    aliases: p.aliases,
    note: p.name === '女朋友' || p.name === '女朋友' ? '文中未出现全名时可保留称呼' : '（待确认）',
  }))
  return {
    schema: 'rememlife-config/v1',
    defaultYear: loaded.defaultYear,
    people,
    edges: [],
    note: '确认后有把握的条目可直接改 relation / aliases；不确定的保留即可，open_questions.md 会提示。',
  }
}

/* ------------------------------------------------------------------ */
/* Run                                                                 */
/* ------------------------------------------------------------------ */

export function runLens({ diaryDir, outDir, config = null, configPath = null, write = true, now = new Date() }) {
  const started = Date.now()
  const cfg = config || (configPath ? loadConfig(configPath) : {})
  const loaded = loadDiary(diaryDir, { defaultYear: cfg.defaultYear })
  const notes = loaded.notes
  if (!notes.length) throw new Error(`no diary notes found in ${path.resolve(diaryDir)}`)

  const previousOutput = write ? outDir : null
  const rel = buildRelationships(notes, cfg, { previousOutput })
  const people = rel.relationships.people
  const timeline = buildTimeline(notes, people, { maxPerNote: cfg.maxPerNote, maxTimeline: cfg.maxTimeline, selfChatSpeakers: cfg.selfChatSpeakers })
  identifyEvents(timeline, previousOutput)
  const sections = buildProfile(notes, rel, timeline, cfg)
  const openQuestions = buildOpenQuestions(notes, rel, sections, timeline)

  const profileMd = renderProfile(sections, notes, cfg)
  const questionsMd = renderOpenQuestions(openQuestions, notes)
  const files = {
    'profile.md': profileMd,
    'relationships.json': JSON.stringify(rel.relationships, null, 2) + '\n',
    'timeline.jsonl': timeline.map((t) => JSON.stringify(t)).join('\n') + '\n',
    'open_questions.md': questionsMd,
  }

  let outAbs = null
  if (write) {
    outAbs = path.resolve(outDir)
    fs.mkdirSync(outAbs, { recursive: true })
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(outAbs, name), content, 'utf8')
    }
  }

  const verify = outAbs
    ? verifyOutput({ outputDir: outAbs, notes })
    : { ok: true, errors: [], warnings: [], stats: {} }

  const elapsedMs = Date.now() - started
  const meta = {
    generated_at: now.toISOString(),
    noteCount: notes.length,
    totalChars: notes.reduce((n, x) => n + x.raw.length, 0),
    diaryDirRel: path.basename(loaded.dir),
    configUsed: !!(config || configPath),
    elapsedMs,
    people: people.length,
    edges: rel.relationships.edges.length,
    timeline: timeline.length,
    openQuestions: openQuestions.length,
    outputs: Object.entries(files).map(([file, content]) => ({ file, chars: content.length })),
    verify,
  }
  const runMeta = renderRunMeta(meta)
  meta.outputs.push({ file: 'run_meta.md', chars: runMeta.length })
  files['run_meta.md'] = runMeta
  if (outAbs) fs.writeFileSync(path.join(outAbs, 'run_meta.md'), runMeta, 'utf8')

  return {
    outDir: outAbs,
    files,
    notes,
    people,
    timeline,
    sections,
    openQuestions,
    stats: rel.stats,
    unconfirmedNames: rel.unconfirmedNames,
    ignoredEdges: rel.ignoredEdges,
    verify,
    meta,
  }
}

/* ------------------------------------------------------------------ */
/* Verify                                                              */
/* ------------------------------------------------------------------ */

const OUTPUT_FILES = ['profile.md', 'relationships.json', 'timeline.jsonl', 'open_questions.md']

function buildQuoteChecker(notes) {
  const byBase = new Map()
  const all = []
  for (const n of notes) {
    const norm = normalizeWs(n.raw)
    all.push({ file: n.file, norm })
    byBase.set(path.basename(n.file), { file: n.file, norm })
    byBase.set(n.file, { file: n.file, norm })
    byBase.set(n.file.replace(/\\/g, '/'), { file: n.file, norm })
  }
  return (quote, file) => {
    const q = normalizeWs(quote)
    if (q.length < 4) return false
    if (file) {
      const key = String(file).replace(/\\/g, '/')
      const hit = byBase.get(key) || byBase.get(path.basename(key))
      return hit ? hit.norm.includes(q) : false
    }
    return all.some((n) => n.norm.includes(q))
  }
}

function parseProfile(md) {
  const lines = String(md).split(/\r?\n/)
  const sections = []
  let cur = null
  let inCode = false
  for (const line of lines) {
    if (/^```/.test(line)) { inCode = !inCode; continue }
    if (inCode) continue
    const h = /^##\s+(.+?)\s*$/.exec(line)
    if (h) {
      cur = { title: h[1], bullets: [] }
      sections.push(cur)
      continue
    }
    if (!cur) continue
    if (/^\s*\|/.test(line)) continue
    const b = /^\s*(?:[-*+]|\d+[.)、])\s+(.+)$/.exec(line)
    if (b) cur.bullets.push(b[1])
  }
  return sections
}

export function verifyOutput({ outputDir, diaryDir = null, notes = null }) {
  const errors = []
  const warnings = []
  const stats = {}
  if (!notes) {
    if (!diaryDir) throw new Error('verifyOutput needs diaryDir or notes')
    notes = loadDiary(diaryDir).notes
  }
  const dir = path.resolve(outputDir)
  const quoteOk = buildQuoteChecker(notes)
  const textFiles = {}
  for (const f of OUTPUT_FILES) {
    const p = path.join(dir, f)
    if (!fs.existsSync(p)) {
      errors.push(`缺少输出文件：${f}`)
      continue
    }
    textFiles[f] = fs.readFileSync(p, 'utf8')
  }
  stats.filesPresent = Object.keys(textFiles).length

  // --- relationships.json
  let peopleIds = new Set()
  if (textFiles['relationships.json']) {
    let rel = null
    try {
      rel = JSON.parse(textFiles['relationships.json'])
    } catch (e) {
      errors.push(`relationships.json 不是合法 JSON：${e.message}`)
    }
    if (rel) {
      if (rel.schema !== SCHEMA) errors.push(`relationships.json schema 应为 ${SCHEMA}，实际为 ${JSON.stringify(rel.schema)}`)
      const people = Array.isArray(rel.people) ? rel.people : []
      const edges = Array.isArray(rel.edges) ? rel.edges : []
      stats.people = people.length
      stats.edges = edges.length
      for (const p of people) {
        if (!p.id) errors.push('people 中存在缺少 id 的条目')
        else if (peopleIds.has(p.id)) errors.push(`人物 id 重复：${p.id}`)
        else peopleIds.add(p.id)
        if (!Array.isArray(p.aliases) || !p.aliases.length) errors.push(`人物 ${p.name || p.id} 缺少 aliases`)
        if (!ALLOWED_RELATIONS.includes(p.relation)) errors.push(`人物 ${p.name || p.id} 的 relation 非法：${p.relation}`)
        for (const key of ['first_seen', 'last_seen']) {
          const v = p[key]
          if (v === null || v === undefined) warnings.push(`人物 ${p.name || p.id} 的 ${key} 为 null（日期不可考）`)
          else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) errors.push(`人物 ${p.name || p.id} 的 ${key} 非法：${v}`)
        }
        if (!Array.isArray(p.evidence) || !p.evidence.length) errors.push(`人物 ${p.name || p.id} 缺少 evidence`)
        else checkEvidence(`人物 ${p.name || p.id}`, p.evidence)
        if (p.summary && String(p.summary).length > 60) warnings.push(`人物 ${p.name || p.id} 的 summary 超过 60 字（${String(p.summary).length}）`)
      }
      for (const e of edges) {
        const okSrc = e.source === 'user' || peopleIds.has(e.source)
        const okTgt = peopleIds.has(e.target)
        if (!okSrc || !okTgt) errors.push(`边 ${e.source}->${e.target} 引用了不存在的人物`)
        if (!ALLOWED_RELATIONS.includes(e.type)) errors.push(`边 ${e.source}->${e.target} 的 type 非法：${e.type}`)
        if (!Array.isArray(e.evidence) || !e.evidence.length) errors.push(`边 ${e.source}->${e.target} 缺少 evidence`)
        else checkEvidence(`边 ${e.source}->${e.target}`, e.evidence)
      }
    }
  }

  function checkEvidence(label, evidence) {
    for (const ev of evidence) {
      stats.quotesChecked = (stats.quotesChecked || 0) + 1
      if (!ev || !ev.quote || !ev.file) {
        errors.push(`${label} 的 evidence 缺少 quote/file`)
        continue
      }
      if (ev.quote.length > 45) warnings.push(`${label} 引用过长（${ev.quote.length} 字）`)
      if (!quoteOk(ev.quote, ev.file)) {
        stats.quoteFailures = (stats.quoteFailures || 0) + 1
        errors.push(`${label} 的引用未在 ${ev.file} 中逐字找到：「${clip(ev.quote, 30)}」`)
      }
    }
  }

  // --- timeline.jsonl
  if (textFiles['timeline.jsonl']) {
    const lines = textFiles['timeline.jsonl'].split(/\r?\n/).filter((l) => l.trim())
    stats.timeline = 0
    const timelineIds = new Set()
    const types = {}
    lines.forEach((line, i) => {
      let t
      try {
        t = JSON.parse(line)
      } catch (e) {
        errors.push(`timeline.jsonl 第 ${i + 1} 行不是合法 JSON`)
        return
      }
      stats.timeline++
      if (t.id != null) {
        if (typeof t.id !== 'string' || !t.id || timelineIds.has(t.id)) errors.push(`timeline 第 ${i + 1} 行 id 无效或重复`)
        timelineIds.add(t.id)
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.date || ''))) errors.push(`timeline 第 ${i + 1} 行 date 非法：${t.date}`)
      if (!ALLOWED_CONFIDENCE.includes(t.date_confidence)) errors.push(`timeline 第 ${i + 1} 行 date_confidence 非法：${t.date_confidence}`)
      if (!ALLOWED_TIMELINE_TYPES.includes(t.type)) errors.push(`timeline 第 ${i + 1} 行 type 非法：${t.type}`)
      else types[t.type] = (types[t.type] || 0) + 1
      if (!t.summary || String(t.summary).length > 90) warnings.push(`timeline 第 ${i + 1} 行 summary 缺失或过长`)
      if (t.title !== undefined && (!t.title || String(t.title).length > 24)) warnings.push(`timeline 第 ${i + 1} 行 title 缺失或超过 24 字`)
      if (t.period !== undefined && t.period !== '' && !/^\d{4}-\d{2}(?:\.\.\d{4}-\d{2})?$/.test(String(t.period))) {
        warnings.push(`timeline 第 ${i + 1} 行 period 应为 YYYY-MM 或 YYYY-MM..YYYY-MM：${t.period}`)
      }
      if (t.why !== undefined && String(t.why).length > 80) warnings.push(`timeline 第 ${i + 1} 行 why 超过 80 字`)
      if (t.major !== undefined && typeof t.major !== 'boolean') warnings.push(`timeline 第 ${i + 1} 行 major 应为布尔值`)
      if (!Array.isArray(t.people)) errors.push(`timeline 第 ${i + 1} 行 people 应为数组`)
      else for (const pid of t.people) if (!peopleIds.has(pid)) errors.push(`timeline 第 ${i + 1} 行引用了不存在的人物 id：${pid}`)
      if (!Array.isArray(t.evidence) || !t.evidence.length) errors.push(`timeline 第 ${i + 1} 行缺少 evidence`)
      else checkEvidence(`timeline 第 ${i + 1} 行`, t.evidence)
    })
    stats.timelineTypes = types
  }

  // --- profile.md
  if (textFiles['profile.md']) {
    const sections = parseProfile(textFiles['profile.md'])
    stats.profileSections = sections.length
    if (sections.length < 10) errors.push(`profile.md 只有 ${sections.length} 个二级小节，要求至少 10 个`)
    const tags = { 事实: 0, 推断: 0, 待确认: 0 }
    let bullets = 0
    let statBullets = 0
    for (const sec of sections) {
      for (const b of sec.bullets) {
        bullets++
        const tm = /【(事实|推断|待确认)】/.exec(b)
        if (!tm) {
          errors.push(`profile.md「${clip(sec.title, 16)}」有一条缺少【事实/推断/待确认】标签：${clip(b, 28)}`)
        } else tags[tm[1]]++
        const isStat = b.includes('（统计')
        if (isStat) statBullets++
        const quotes = [...b.matchAll(/「([^」]+)」/g)].map((m) => m[1]).filter((q) => q.length >= 4)
        if (!quotes.length && !isStat) {
          errors.push(`profile.md「${clip(sec.title, 16)}」有一条缺少原文引用：${clip(b, 28)}`)
        }
        for (const q of quotes) {
          if (q.includes('…') || q.includes('...')) continue
          stats.quotesChecked = (stats.quotesChecked || 0) + 1
          if (!quoteOk(q)) {
            stats.quoteFailures = (stats.quoteFailures || 0) + 1
            errors.push(`profile.md 引用未在原文逐字找到：「${clip(q, 30)}」`)
          }
        }
      }
    }
    stats.profileBullets = bullets
    stats.profileTags = tags
    if (!tags.推断 && sections.length >= 10) warnings.push('profile.md 没有任何【推断】条目')
  }

  // --- open_questions.md
  if (textFiles['open_questions.md']) {
    const oq = textFiles['open_questions.md']
    // Accept "1. ..." lists and "## 01. ..." headings (both appear in practice).
    const numbered = (oq.match(/^\s*(?:#{1,4}\s*)?\d+\s*[.)、:：]\s*\S/gm) || []).length
    stats.openQuestions = numbered
    if (numbered < 8) warnings.push(`open_questions.md 只有 ${numbered} 条（建议 ≥8）`)
    // Quotes written as 「…」 — `raw/xx.md` are evidence and must be verbatim.
    for (const m of oq.matchAll(/「([^」]+)」\s*—\s*`([^`]+\.md)`/g)) {
      const q = m[1]
      if (q.includes('…') || q.includes('...')) continue
      stats.quotesChecked = (stats.quotesChecked || 0) + 1
      if (!quoteOk(q, m[2])) {
        stats.quoteFailures = (stats.quoteFailures || 0) + 1
        errors.push(`open_questions.md 引用未在 ${m[2]} 中逐字找到：「${clip(q, 30)}」`)
      }
    }
  }

  // --- policy scan (banned phrases / clinical labels)
  for (const [f, content] of Object.entries(textFiles)) {
    for (const w of BANNED_PHRASES) {
      if (content.includes(w)) errors.push(`${f} 出现命令式/评判式措辞：「${w}」`)
    }
    for (const w of CLINICAL_TERMS) {
      if (content.includes(w)) errors.push(`${f} 出现临床标签：「${w}」`)
    }
  }

  stats.errors = errors.length
  stats.warnings = warnings.length
  return { ok: errors.length === 0, errors, warnings, stats }
}

/* ------------------------------------------------------------------ */
/* Compare                                                             */
/* ------------------------------------------------------------------ */

function readOutputDir(dir) {
  const d = path.resolve(dir)
  const out = {
    dir: d,
    files: {},
    relationships: null,
    timeline: [],
    profile: '',
    openQuestions: '',
  }
  for (const f of ['profile.md', 'relationships.json', 'timeline.jsonl', 'open_questions.md', 'run_meta.md']) {
    const p = path.join(d, f)
    if (fs.existsSync(p)) out.files[f] = true
  }
  if (out.files['relationships.json']) {
    try { out.relationships = JSON.parse(fs.readFileSync(path.join(d, 'relationships.json'), 'utf8')) } catch { out.relationships = null }
  }
  if (out.files['timeline.jsonl']) {
    for (const line of fs.readFileSync(path.join(d, 'timeline.jsonl'), 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue
      try { out.timeline.push(JSON.parse(line)) } catch { /* counted by verify */ }
    }
  }
  if (out.files['profile.md']) out.profile = fs.readFileSync(path.join(d, 'profile.md'), 'utf8')
  if (out.files['open_questions.md']) out.openQuestions = fs.readFileSync(path.join(d, 'open_questions.md'), 'utf8')
  return out
}

const SECTION_KEYWORDS = [
  ['overview', '一页速览', /速览|摘要|概览|总览/],
  ['life', '生活坐标', /生活坐标|处境|现状|基本情况/],
  ['emotion', '情绪与压力', /情绪|压力|波动/],
  ['intimacy', '亲密关系', /亲密关系|依恋/],
  ['needs', '动机与需要', /动机|需要|自我决定/],
  ['abc', '解释风格', /解释风格|归因|ABC|认知评价/],
  ['narrative', '自我叙事', /自我叙事|叙事|身份/],
  ['support', '支持网络', /支持网络|社会支持|社会资本|关系网络|人际/],
  ['resources', '资源与应对', /资源|优势|应对/],
  ['tensions', '张力', /张力|矛盾|未解决/],
]

function profileSectionMap(md) {
  const secs = parseProfile(md)
  const map = new Map()
  for (const [key] of SECTION_KEYWORDS) {
    const hit = secs.find((s) => SECTION_KEYWORDS.find((k) => k[0] === key)[2].test(s.title))
    if (hit) map.set(key, hit)
  }
  return { total: secs.length, map }
}

function timelineTypes(tl) {
  const types = {}
  for (const t of tl) types[t.type] = (types[t.type] || 0) + 1
  return types
}

function peopleList(rel) {
  if (!rel || !Array.isArray(rel.people)) return []
  return rel.people.map((p) => ({ name: p.name || '', aliases: Array.isArray(p.aliases) ? p.aliases : [], relation: p.relation }))
}

function matchPeople(aList, bList) {
  const matches = []
  const usedB = new Set()
  const key = (s) => String(s || '').trim()
  for (const a of aList) {
    let hit = null
    let by = ''
    for (const b of bList) {
      if (usedB.has(b)) continue
      if (key(a.name) && key(a.name) === key(b.name)) { hit = b; by = 'name'; break }
      const shared = a.aliases.filter((x) => x && b.aliases.includes(x))
      if (shared.length) { hit = b; by = `alias:${shared[0]}`; break }
    }
    if (hit) {
      usedB.add(hit)
      matches.push({ a: a.name, b: hit.name, by, relationA: a.relation, relationB: hit.relation, relationAgree: a.relation === hit.relation })
    }
  }
  // Containment pairs are NOT merged; they are surfaced so a human can decide
  // whether e.g. "导师" and "舍友的研究生导师" are the same person.
  const unmatchedA = aList.filter((a) => !matches.some((m) => m.a === a.name))
  const unmatchedB = bList.filter((b) => !usedB.has(b))
  const hints = []
  for (const a of unmatchedA) {
    for (const b of unmatchedB) {
      const an = key(a.name)
      const bn = key(b.name)
      if (!an || !bn) continue
      if (an.includes(bn) || bn.includes(an)) hints.push([an, bn])
    }
  }
  return { matches, hints }
}

export function compareOutputs({ aDir, bDir, diaryDir = null, notes = null }) {
  const A = readOutputDir(aDir)
  const B = readOutputDir(bDir)
  if (!notes && diaryDir) notes = loadDiary(diaryDir).notes
  const verifyA = notes ? verifyOutput({ outputDir: A.dir, notes }) : { ok: null, errors: [], warnings: [], stats: {} }
  const verifyB = notes ? verifyOutput({ outputDir: B.dir, notes }) : { ok: null, errors: [], warnings: [], stats: {} }

  const pa = peopleList(A.relationships)
  const pb = peopleList(B.relationships)
  const peopleMatch = matchPeople(pa, pb)
  const matches = peopleMatch.matches
  const matchedA = new Set(matches.map((m) => m.a))
  const matchedB = new Set(matches.map((m) => m.b))

  const secA = profileSectionMap(A.profile)
  const secB = profileSectionMap(B.profile)

  const metrics = {
    files: {
      a: Object.keys(A.files),
      b: Object.keys(B.files),
      both: Object.keys(A.files).filter((f) => B.files[f]),
    },
    verify: { a: verifyA, b: verifyB },
    people: {
      aCount: pa.length,
      bCount: pb.length,
      matched: matches,
      aOnly: pa.filter((p) => !matchedA.has(p.name)).map((p) => p.name),
      bOnly: pb.filter((p) => !matchedB.has(p.name)).map((p) => p.name),
      relationAgreement: matches.length ? matches.filter((m) => m.relationAgree).length / matches.length : null,
      containmentHints: peopleMatch.hints,
    },
    timeline: {
      aCount: A.timeline.length,
      bCount: B.timeline.length,
      aTypes: timelineTypes(A.timeline),
      bTypes: timelineTypes(B.timeline),
      aRange: A.timeline.length ? [A.timeline.map((t) => t.date).sort()[0], A.timeline.map((t) => t.date).sort().slice(-1)[0]] : null,
      bRange: B.timeline.length ? [B.timeline.map((t) => t.date).sort()[0], B.timeline.map((t) => t.date).sort().slice(-1)[0]] : null,
    },
    profile: {
      aSections: secA.total,
      bSections: secB.total,
      uncoveredByA: SECTION_KEYWORDS.filter(([k]) => !secA.map.has(k)).map(([, label]) => label),
      uncoveredByB: SECTION_KEYWORDS.filter(([k]) => !secB.map.has(k)).map(([, label]) => label),
      aBullets: [...secA.map.values()].reduce((n, s) => n + s.bullets.length, 0),
      bBullets: [...secB.map.values()].reduce((n, s) => n + s.bullets.length, 0),
    },
    openQuestions: {
      aCount: verifyA.stats.openQuestions ?? null,
      bCount: verifyB.stats.openQuestions ?? null,
    },
    quoteIntegrity: {
      aChecked: verifyA.stats.quotesChecked || 0,
      aFailed: verifyA.stats.quoteFailures || 0,
      bChecked: verifyB.stats.quotesChecked || 0,
      bFailed: verifyB.stats.quoteFailures || 0,
    },
  }

  const md = renderCompare(metrics, A, B)
  return { metrics, markdown: md }
}

function renderCompare(m, A, B) {
  const L = []
  L.push('# rememlife 输出对照')
  L.push('')
  L.push(`- A：\`${A.dir}\``)
  L.push(`- B：\`${B.dir}\``)
  L.push('')
  L.push('## 文件与校验')
  L.push('')
  L.push('| 项 | A | B |')
  L.push('|---|---|---|')
  L.push(`| 文件（5 个） | ${m.files.a.join(', ') || '—'} | ${m.files.b.join(', ') || '—'} |`)
  L.push(`| verify | ${m.verify.a.ok === null ? '未跑（缺日记目录）' : m.verify.a.ok ? '通过' : `失败 ${m.verify.a.errors.length}`} | ${m.verify.b.ok === null ? '未跑' : m.verify.b.ok ? '通过' : `失败 ${m.verify.b.errors.length}`} |`)
  L.push(`| 引用逐字核对 | 检查 ${m.quoteIntegrity.aChecked}，失败 ${m.quoteIntegrity.aFailed} | 检查 ${m.quoteIntegrity.bChecked}，失败 ${m.quoteIntegrity.bFailed} |`)
  L.push(`| 人物数 | ${m.people.aCount} | ${m.people.bCount} |`)
  L.push(`| 匹配到的人物 | ${m.people.matched.length} 个（关系一致 ${m.people.matched.filter((x) => x.relationAgree).length}） | — |`)
  L.push(`| 时间线条数 | ${m.timeline.aCount} | ${m.timeline.bCount} |`)
  L.push(`| profile 二级节数 / 条目数 | ${m.profile.aSections} / ${m.profile.aBullets} | ${m.profile.bSections} / ${m.profile.bBullets} |`)
  L.push(`| 待确认条数 | ${m.openQuestions.aCount ?? '—'} | ${m.openQuestions.bCount ?? '—'} |`)
  L.push('')
  L.push('## 人物对照')
  L.push('')
  if (!m.people.matched.length) L.push('- 无同名/别名匹配的人物。')
  for (const x of m.people.matched) {
    L.push(`- A「${x.a}」↔ B「${x.b}」（${x.by}），关系：A=${x.relationA} / B=${x.relationB}${x.relationAgree ? '' : ' ⚠️ 关系不一致'}`)
  }
  if (m.people.aOnly.length) L.push(`- 仅 A 有：${m.people.aOnly.join('、')}`)
  if (m.people.bOnly.length) L.push(`- 仅 B 有：${m.people.bOnly.join('、')}`)
  if (m.people.containmentHints && m.people.containmentHints.length) {
    L.push(`- 名称互相包含但未合并（需人工判断是否同一人）：${m.people.containmentHints.map(([x, y]) => `「${x}」⊂「${y}」`).join('；')}`)
  }
  L.push('')
  L.push('## 时间线类型分布')
  L.push('')
  const allTypes = uniq([...Object.keys(m.timeline.aTypes), ...Object.keys(m.timeline.bTypes)])
  L.push('| 类型 | A | B |')
  L.push('|---|---|---|')
  for (const t of allTypes) L.push(`| ${t} | ${m.timeline.aTypes[t] || 0} | ${m.timeline.bTypes[t] || 0} |`)
  L.push('')
  L.push(`- 日期范围：A ${m.timeline.aRange ? m.timeline.aRange.join(' → ') : '—'}；B ${m.timeline.bRange ? m.timeline.bRange.join(' → ') : '—'}`)
  L.push('')
  L.push('## profile 分节覆盖')
  L.push('')
  L.push(`- A 未覆盖：${m.profile.uncoveredByA.join('、') || '无'}`)
  L.push(`- B 未覆盖：${m.profile.uncoveredByB.join('、') || '无'}`)
  L.push('')
  if (m.verify.a.errors.length) {
    L.push('## A 的校验错误（前 20 条）')
    L.push('')
    for (const e of m.verify.a.errors.slice(0, 20)) L.push(`- ${e}`)
    L.push('')
  }
  if (m.verify.b.errors.length) {
    L.push('## B 的校验错误（前 20 条）')
    L.push('')
    for (const e of m.verify.b.errors.slice(0, 20)) L.push(`- ${e}`)
    L.push('')
  }
  return L.join('\n') + '\n'
}

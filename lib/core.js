/**
 * dsh-diary-lens · core engine (pure, offline, zero-dependency).
 *
 * Reads a folder of personal diary notes (Markdown), extracts:
 *   - output/profile.md          (extractive self-portrait, tagged 事实/推断/待确认)
 *   - output/relationships.json  (schema diary-lens/v1)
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
  EMOTION_GROUPS,
  ENGINE_VERSION,
  EVENT_WORDS,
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
  if (!firstLine) return text
  const idx = text.indexOf(firstLine)
  if (idx < 0) return text
  return text.slice(0, idx) + text.slice(idx + firstLine.length)
}

/**
 * Load notes from a diary folder.
 * Accepts either `<dir>/raw/*.md` + optional `<dir>/manifest.json`,
 * or a flat folder of `*.md` files.
 */
export function loadDiary(root, options = {}) {
  const dir = path.resolve(root)
  if (!fs.existsSync(dir)) throw new Error(`diary dir not found: ${dir}`)
  const rawDir = fs.existsSync(path.join(dir, 'raw')) ? path.join(dir, 'raw') : dir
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

  const files = fs
    .readdirSync(rawDir)
    .filter((f) => /\.(md|txt)$/i.test(f) && !/^README\.md$/i.test(f))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

  const entries = files.map((f, i) => {
    const abs = path.join(rawDir, f)
    const raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    const me = manifestByFile.get(f) || null
    const firstLine = (raw.split('\n').find((l) => l.trim()) || '').trim()
    const title = String((me && me.title) || firstLine.replace(/[｜|]\s*$/, '') || f).trim()
    return {
      index: me && Number(me.index) ? Number(me.index) : i + 1,
      basename: f,
      file: (rawDir === dir ? '' : 'raw/') + f,
      title,
      raw,
      body: stripTitleLine(raw, firstLine),
      order: i,
    }
  })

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
    let d = parseDateFromText(e.basename, defaultYear)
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
 * (or by diary-lens.config.json).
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
    if (!foreignKin) out.push(i)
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

  for (const spec of specs) {
    const mentioned = flat.filter((s) => findPeopleInText(s.text, [{ id: 'x', aliases: spec.aliases }]).length > 0)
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

  // Edges: user -> person
  const edges = []
  for (const p of people) {
    const st = stats.get(p.id)
    const top = st.sentences.slice().sort((a, b) => scoreEvidenceSentence(b.text, p.aliases) - scoreEvidenceSentence(a.text, p.aliases))[0]
    const q = top ? quoteAround(top.text, firstHit(top.text, p.aliases).word, 24) : p.evidence[0].quote
    edges.push({
      source: 'user',
      target: p.id,
      type: p.relation,
      dynamic: clip(`提及 ${st.mentions} 次，覆盖 ${st.noteCount} 篇；如「${q}」`, 80),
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
      if (!dynamic) dynamic = `文中同时出现 ${both.length} 次`
    } else if (tp.evidence && tp.evidence.length) {
      evidence = [tp.evidence[0]]
      if (!dynamic) dynamic = '文中分别出现，未检出同句提及'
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
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

const EMOTION_ALL = EMOTION_GROUPS.flatMap((g) => g.words)

function classifyTimelineType(text) {
  if (hitsOf(text, CONFLICT_WORDS).length) return 'conflict'
  if (hitsOf(text, DECISION_WORDS).length) return 'decision'
  if (hitsOf(text, [...EMOTION_ALL, ...POSITIVE_WORDS]).length) return 'emotion'
  if (hitsOf(text, ROUTINE_WORDS).length) return 'routine'
  if (hitsOf(text, REFLECTION_WORDS).length) return 'reflection'
  return 'event'
}

function scoreTimelineSentence(text) {
  let score = 0
  const type = classifyTimelineType(text)
  if (type === 'conflict') score += 5
  else if (type === 'decision') score += 4
  else if (type === 'emotion') score += 3
  else if (type === 'reflection') score += 2
  else if (type === 'routine') score += 1
  if (hitsOf(text, EVENT_WORDS).length) score += 2
  if (hitsOf(text, TIME_WORDS).length) score += 2
  if (text.includes('我')) score += 1
  if (text.length >= 16 && text.length <= 110) score += 1
  if (text.length > 150) score -= 2
  return { score, type }
}

export function buildTimeline(notes, people, options = {}) {
  const maxPerNote = options.maxPerNote || 3
  const maxTotal = options.maxTimeline || 80
  const chosenByNote = []
  for (const note of notes) {
    const sents = noteSentences(note)
    const scored = sents
      .filter((s) => s.text.length >= 12 && s.text.length <= 170)
      .map((s) => ({ s, ...scoreTimelineSentence(s.text) }))
      .sort((a, b) => b.score - a.score)
    const chosen = []
    for (const c of scored) {
      if (chosen.length >= maxPerNote) break
      if (chosen.some((x) => jaccard(x.s.text, c.s.text) > 0.6)) continue
      chosen.push(c)
    }
    if (!chosen.length && scored.length) chosen.push(scored[0])
    chosenByNote.push({ note, chosen })
  }

  // Enforce a global cap while keeping at least one entry per note.
  let total = chosenByNote.reduce((n, x) => n + x.chosen.length, 0)
  if (total > maxTotal) {
    for (let depth = maxPerNote - 1; depth >= 1 && total > maxTotal; depth--) {
      for (const item of chosenByNote) {
        while (item.chosen.length > depth && total > maxTotal) {
          item.chosen.pop()
          total--
        }
      }
    }
  }

  const out = []
  for (const { note, chosen } of chosenByNote) {
    for (const c of chosen) {
      const s = c.s
      const kwHit =
        firstHit(s.text, CONFLICT_WORDS).word ||
        firstHit(s.text, DECISION_WORDS).word ||
        firstHit(s.text, EMOTION_ALL).word ||
        firstHit(s.text, ROUTINE_WORDS).word ||
        firstHit(s.text, REFLECTION_WORDS).word ||
        firstHit(s.text, EVENT_WORDS).word ||
        firstHit(s.text, people.flatMap((p) => p.aliases)).word
      const quote = quoteAround(s.text, kwHit, 40)
      out.push({
        date: note.date,
        date_confidence: note.dateConfidence === 'exact' ? 'exact' : 'approx',
        type: c.type,
        summary: clip(s.text, 80),
        people: findPeopleInText(s.text, people),
        evidence: [{ file: s.file, quote }],
      })
    }
  }
  return out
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
  const flat = rel.flat
  const people = rel.relationships.people
  const stats = rel.stats
  const allText = rel.allText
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
    const st = stats.get(p.id)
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
      '在 diary-lens.config.json 的 people 里修正 relation / aliases',
    )
  }
  for (const c of rel.unconfirmedNames || []) {
    add(
      `规则检测到可能的姓名「${c.name}」，是否要纳入人物列表？`,
      `全文出现 ${c.count} 次，社交语境命中 ${c.hint} 次（纯规则候选，可能误报）`,
      '确认是姓名后写入 diary-lens.config.json；误报可忽略',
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
  lines.push(`- 配置：${meta.configUsed ? 'diary-lens.config.json（人工确认）' : '无（全自动候选，需确认）'}`)
  lines.push(`- 耗时：${meta.elapsedMs} ms`)
  lines.push(`- 输出统计：${meta.outputs.map((o) => `${o.file} ${o.chars} 字符`).join('；')}`)
  lines.push(`- 结构：人物 ${meta.people} 个 / 关系边 ${meta.edges} 条 / 时间线 ${meta.timeline} 条 / 待确认 ${meta.openQuestions} 条`)
  lines.push(`- 自查（verify）：${meta.verify.ok ? '通过' : '未通过'}（错误 ${meta.verify.errors.length}，警告 ${meta.verify.warnings.length}）`)
  lines.push('')
  lines.push('## 已知薄弱点')
  lines.push('- 本文件为离线规则抽取草稿：只反映字面可检索的线索；反讽、省略、跨篇记忆顺序无法处理。')
  lines.push('- 人格/关系相关小节（第 4/5/6/7/10 节）全部是【推断】或【待确认】，须本人核对后才能采用。')
  lines.push('- 规则的姓名候选与角色词可能误报或漏报，修改 `diary-lens.config.json` 后重跑即可更新。')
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
    schema: 'diary-lens-config/v1',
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

  const rel = buildRelationships(notes, cfg)
  const people = rel.relationships.people
  const timeline = buildTimeline(notes, people, { maxPerNote: cfg.maxPerNote, maxTimeline: cfg.maxTimeline })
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
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.date || ''))) errors.push(`timeline 第 ${i + 1} 行 date 非法：${t.date}`)
      if (!ALLOWED_CONFIDENCE.includes(t.date_confidence)) errors.push(`timeline 第 ${i + 1} 行 date_confidence 非法：${t.date_confidence}`)
      if (!ALLOWED_TIMELINE_TYPES.includes(t.type)) errors.push(`timeline 第 ${i + 1} 行 type 非法：${t.type}`)
      else types[t.type] = (types[t.type] || 0) + 1
      if (!t.summary || String(t.summary).length > 90) warnings.push(`timeline 第 ${i + 1} 行 summary 缺失或过长`)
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
  L.push('# diary-lens 输出对照')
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

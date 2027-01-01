/**
 * Read/search the original diary only, within the currently selected archive.
 * This is deliberately not loadDiary(): that scans imported sources too and
 * follows links. The reader resolves no arbitrary request path, writes nothing,
 * and has no model or network dependencies.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { parseDateFromText, parseFrontMatter } from './core.js'
import { diaryTextSha256, readDiaryTitles } from './diary-titles.js'

export const DIARY_PAGE_CHARS = 3200
const MAX_BYTES = 8 * 1024 * 1024
const MAX_HITS = 30
const RESERVED = new Set(['readme.md', 'agents.md', 'agent.md', 'skill.md', 'profile.md', 'open_questions.md', 'run_meta.md'])
const badArchive = () => ({ ok: false, message: '档案已切换或不可读，请重新打开档案。' })
const badFile = () => ({ ok: false, message: '找不到可读取的原始日记。该来源可能已移动、不是日记、过大或不可安全访问。' })
const canonical = p => fs.realpathSync.native(p)
const samePath = (a, b) => path.relative(a, b) === ''
const sameIdentity = (a, b) => a.dev === b.dev && a.ino === b.ino
const fold = s => String(s || '').normalize('NFKC').toLowerCase().trim()
const normalize = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')

function cleanName(name) {
  return typeof name === 'string' && !/^[.]|[\\/:\u0000-\u001f]/.test(name) && /\.(md|txt)$/i.test(name) && !RESERVED.has(name.toLowerCase())
}

function assertDir(dir) {
  const st = fs.lstatSync(dir)
  if (!st.isDirectory() || st.isSymbolicLink() || !samePath(canonical(dir), dir)) throw new Error('unsafe directory')
  return st
}

/**
 * Read through the opened file descriptor, not a second name lookup.
 * Reject symlinks and hardlinks, and validate the file and parent identities
 * again after open. On platforms lacking O_NOFOLLOW the lstat, realpath and
 * fd identity checks remain essential. Never read through an unsafe link.
 */
function readRegular(dir, name, max = MAX_BYTES) {
  if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/:\u0000-\u001f]/.test(name)) throw new Error('unsafe basename')
  const parent = assertDir(dir)
  const filename = path.join(dir, name)
  const first = fs.lstatSync(filename)
  if (!first.isFile() || first.isSymbolicLink() || first.nlink !== 1 || first.size > max || !samePath(canonical(filename), filename)) throw new Error('unsafe source')
  let fd
  try {
    fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0))
    const opened = fs.fstatSync(fd)
    const finalPath = fs.lstatSync(filename)
    if (!opened.isFile() || opened.nlink !== 1 || opened.size > max || !sameIdentity(opened, first) ||
        !sameIdentity(opened, finalPath) || finalPath.isSymbolicLink() || !sameIdentity(parent, assertDir(dir)) ||
        !samePath(canonical(filename), filename)) throw new Error('source changed')
    const bytes = Buffer.alloc(opened.size)
    let count = 0
    while (count < bytes.length) {
      const n = fs.readSync(fd, bytes, count, bytes.length - count, count)
      if (!n) break
      count += n
    }
    const after = fs.fstatSync(fd)
    if (count !== bytes.length || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs) throw new Error('source changed')
    // Refuse binary files and broken encodings rather than replacing bytes.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (text.includes('\0')) throw new Error('not a text diary')
    return normalize(text)
  } finally { if (fd !== undefined) fs.closeSync(fd) }
}

function listArchive(state, req) {
  if (!state?.diaryDir || req?.diaryDir !== state.diaryDir || !path.isAbsolute(state.diaryDir)) throw new Error('stale archive')
  const declared = path.resolve(state.diaryDir)
  const declaredStat = fs.lstatSync(declared)
  if (declaredStat.isSymbolicLink() || !declaredStat.isDirectory()) throw new Error('unsafe archive')
  const root = canonical(declared)
  assertDir(root)
  const raw = path.join(root, 'raw')
  let rawExists = false
  try { fs.lstatSync(raw); rawExists = true } catch (err) { if (err.code !== 'ENOENT') throw err }
  // A broken/unsafe raw folder is not permission to fall back to flat mode.
  const dir = rawExists ? raw : root
  assertDir(dir)
  const prefix = rawExists ? 'raw/' : ''
  const isConfig = n => !!state.configPath && samePath(path.resolve(declared, prefix + n), path.resolve(state.configPath))
  const names = fs.readdirSync(dir).filter(n => cleanName(n) && !isConfig(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const titles = new Map()
  try {
    const rows = JSON.parse(readRegular(root, 'manifest.json', 1024 * 1024))
    if (Array.isArray(rows)) for (const row of rows) {
      if (typeof row?.file !== 'string' || typeof row?.title !== 'string') continue
      // Only metadata for an already-authorized filename; never follow a path.
      const name = row.file.replace(/\\/g, '/').split('/').at(-1)
      if (!names.includes(name)) continue
      titles.set(name, titles.has(name) ? '' : row.title.slice(0, 160))
    }
  } catch { /* Safe optional metadata: an unavailable manifest is not a diary. */ }
  const years = [...names, ...titles.values()].flatMap(s => s.match(/20\d{2}/g) || [])
  return { root, dir, prefix, names, titles, diaryTitles: readDiaryTitles(root), defaultYear: years.length ? Math.max(...years.map(Number)) : null }
}

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false
  const d = new Date(s + 'T00:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s
}
function noteDate(fm, name, title, defaultYear) {
  if (validDate(fm.date)) return { date: fm.date, dateConfidence: 'exact' }
  const parsed = parseDateFromText(name, defaultYear || 2000) || parseDateFromText(title, defaultYear || 2000)
  if (!parsed || (parsed.source === 'monthday' && !defaultYear)) return { date: '', dateConfidence: 'unknown' }
  return {
    date: parsed.confidence === 'approx' ? parsed.date.slice(0, 7) : parsed.date,
    dateConfidence: parsed.source === 'monthday' ? 'approx' : parsed.confidence,
  }
}
function getNote(archive, name) {
  const text = readRegular(archive.dir, name)
  const fm = parseFrontMatter(text)
  if (/^(chat|recall|model|rule|rules|generated)$/i.test(String(fm.data.source || '')) || /^rememlife(?:-|\/)/i.test(String(fm.data.schema || ''))) throw new Error('not an original diary')
  const first = fm.body.split('\n').find(s => s.trim()) || ''
  const title = (archive.titles.get(name) || fm.data.title || first.replace(/^#+\s*/, '').trim() || name).toString().slice(0, 160)
  const file = archive.prefix + name
  const projected = archive.diaryTitles.get(file)
  const displayTitle = projected && projected.sourceSha256 === diaryTextSha256(text) ? projected.title : title
  return { file, title, displayTitle, ...noteDate(fm.data, name, title, archive.defaultYear), text, body: fm.body,
    bodyStart: text.length - fm.body.length, sourceRevision: createHash('sha256').update(file).update('\0').update(text).digest('hex') }
}

function matchQuote(note, quote) {
  const empty = status => ({ status, start: null, end: null })
  if (quote === undefined || quote === null || quote === '') return empty('none')
  if (typeof quote !== 'string' || quote.length > 1000 || !quote.trim()) return empty('missing')
  const q = normalize(quote)
  const first = note.body.indexOf(q)
  if (first === -1) return empty('missing')
  if (note.body.indexOf(q, first + 1) !== -1) return empty('ambiguous')
  const start = note.bodyStart + first
  return { status: 'unique', start, end: start + q.length }
}
const low = n => n >= 0xdc00 && n <= 0xdfff
const high = n => n >= 0xd800 && n <= 0xdbff
function boundary(text, n) {
  // Offsets are UTF-16 as in the client, but never split a surrogate pair.
  return n > 0 && low(text.charCodeAt(n)) && high(text.charCodeAt(n - 1)) ? n - 1 : n
}
function page(note, req) {
  let offset = req.offset
  const match = matchQuote(note, req.quote)
  const size = note.text.length
  if (offset === undefined || offset === null) {
    offset = 0
    if (match.status === 'unique') {
      offset = Math.floor(match.start / DIARY_PAGE_CHARS) * DIARY_PAGE_CHARS
      if (match.end > offset + DIARY_PAGE_CHARS) offset = Math.max(0, match.start - 200)
    }
  }
  if (!Number.isInteger(offset) || offset < 0 || (size ? offset >= size : offset !== 0)) return { ok: false, message: '此页已不存在，请回到原文首页。' }
  offset = boundary(note.text, offset)
  const end = boundary(note.text, Math.min(size, offset + DIARY_PAGE_CHARS))
  const pageMatch = match.status === 'unique' && match.start < end && match.end > offset ? {
    start: Math.max(0, match.start - offset), end: Math.min(end, match.end) - offset,
  } : null
  return { ok: true, file: note.file, title: note.title, displayTitle: note.displayTitle, date: note.date, dateConfidence: note.dateConfidence,
    sourceRevision: note.sourceRevision, text: note.text.slice(offset, end), offset, totalChars: size,
    previousOffset: offset ? boundary(note.text, Math.max(0, offset - DIARY_PAGE_CHARS)) : null,
    nextOffset: end < size ? end : null, match, pageMatch }
}

export function readDiarySource(state, req = {}) {
  let archive
  try { archive = listArchive(state, req) } catch { return badArchive() }
  // Match exact relative names from the directory, never use req.file as a path.
  const name = archive.names.find(n => archive.prefix + n === req.file)
  if (!name) return badFile()
  let note
  try { note = getNote(archive, name) } catch { return badFile() }
  if (req.sourceRevision != null && req.sourceRevision !== note.sourceRevision) return { ok: false, message: '原文已修改，请重新打开以免翻到旧位置。' }
  return page(note, req)
}

function snippet(note, words) {
  // Find a useful line, then anchor only a literal excerpt proved unique in
  // this note. Normalization expansion may shift approximate indices; verify
  // the resulting excerpt includes the searched word before emitting it.
  let best = null
  for (const line of note.body.split('\n')) {
    const f = fold(line)
    const contained = words.filter(w => f.includes(w))
    if (contained.length && (!best || contained.length > best.contained.length)) best = { line, f, contained }
  }
  if (!best) return { detail: note.body.trim().slice(0, 120), quote: '' }
  const { line, f, contained } = best
  const hit = Math.min(...contained.map(w => f.indexOf(w)))
  const start = boundary(line, Math.max(0, hit - 28))
  const end = boundary(line, Math.min(line.length, hit + 110))
  let detail = line.slice(start, end).trim()
  let quote = contained.some(w => fold(detail).includes(w)) && matchQuote(note, detail).status === 'unique' ? detail : ''
  // Fallback for unusual folding and very long lines: no unverified anchor.
  if (!contained.some(w => fold(detail).includes(w))) {
    detail = line.trim().slice(0, 120)
    quote = ''
  }
  return { detail, quote }
}

export function searchDiarySources(state, req = {}) {
  let archive
  try { archive = listArchive(state, req) } catch { return badArchive() }
  if (typeof req.query !== 'string' || req.query.length > 160) return { ok: false, message: '请输入不超过160字的搜索词。' }
  const query = fold(req.query)
  const words = [...new Set(query.split(/\s+/).filter(Boolean))]
  const offset = req.offset ?? 0
  if (!Number.isInteger(offset) || offset < 0) return { ok: false, message: '搜索分页无效，请重新搜索。' }
  if (!words.length) return { ok: true, total: 0, items: [], offset: 0, nextOffset: null, skipped: 0 }
  const results = []
  let skipped = 0
  for (const name of archive.names) {
    let note
    try { note = getNote(archive, name) } catch { skipped++; continue }
    const title = fold([note.title, note.displayTitle].filter(Boolean).join(' '))
    const body = fold(note.body)
    if (!words.every(w => title.includes(w) || body.includes(w) || String(note.date).includes(w))) continue
    const { detail, quote } = snippet(note, words)
    const score = (title === query ? 100 : words.every(w => title.includes(w)) ? 40 : 0) + words.filter(w => body.includes(w)).length
    results.push({ score, kind: 'diary', id: note.file, file: note.file, title: note.displayTitle || note.title, date: note.date, dateConfidence: note.dateConfidence,
      detail, quote, sourceRevision: note.sourceRevision })
  }
  results.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.file.localeCompare(b.file))
  const items = results.slice(offset, offset + MAX_HITS).map(({ score, ...item }) => item)
  return { ok: true, total: results.length, items, offset, nextOffset: offset + items.length < results.length ? offset + items.length : null, skipped }
}

// Shared safe, bounded local reading primitives for the opt-in memory index.
// Not a remote RPC: never accept unvalidated directory names from a client.
export { assertDir as assertArchiveDir, readRegular as readArchiveRegular, cleanName as isDiaryBasename }

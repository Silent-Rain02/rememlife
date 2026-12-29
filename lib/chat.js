/**
 * dsh-rememlife · 聊天记录导入（chat）
 *
 * 纯 Node、无 dsh 依赖、不联网。把常见聊天导出（微信/QQ 风格 txt、csv、json）
 * 归一成带时间、说话人、内容的对话，再写成 `chat/YYYY-MM-DD-<title>.md`
 * （front matter: date / source: chat / range），进入和日记一样的抽取流程。
 *
 * 只在本地读取：调用方传 `path`（读本机文件）或 `text`（浏览器选文件/粘贴）。
 */

import fs from 'node:fs'
import path from 'node:path'
import { slugify } from './recall.js'

const MAX_TEXT = 4 * 1024 * 1024

function pad2(n) { return String(n).padStart(2, '0') }

function cleanSpeaker(raw) {
  return String(raw || '').trim().replace(/[（(]\d+[)）]\s*$/, '').trim().slice(0, 32)
}

/** Normalise assorted timestamp shapes to `YYYY-MM-DD HH:mm` (or '' if unusable). */
export function fmtChatTime(raw) {
  if (raw === undefined || raw === null || raw === '') return ''
  let s = String(raw).trim()
  if (/^\d{10}$/.test(s)) s = Number(s) * 1000
  if (/^\d{13}$/.test(s) || typeof raw === 'number') {
    const n = Number(s)
    if (Number.isFinite(n) && n > 1e11) {
      const d = new Date(n)
      if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
    }
  }
  s = s.replace(/年|月/g, '-').replace(/日/g, ' ').replace(/[./]/g, '-').replace(/T/, ' ').replace(/\s+/g, ' ').trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/)
  if (m) {
    const date = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`
    return m[4] ? `${date} ${pad2(m[4])}:${m[5]}` : date
  }
  return s.slice(0, 24)
}

function dateOf(t) {
  const m = String(t || '').match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : ''
}

// WeChat / QQ desktop txt exports start with metadata lines such as
// `会话：...`, `导出时间：...`, `====`. They are not messages.
const EXPORT_HEADER_RE = /^(?:会话|聊天对象|导出时间|聊天时间|聊天记录)[：:]/
const EXPORT_RULE_RE = /^={4,}\s*$/

// Media placeholders, recalls and mini-program link spam carry no memory.
function isPlaceholder(text) {
  const s = String(text || '').trim()
  if (!s) return true
  if (/^\[[^\]]{1,20}\]$/.test(s)) return true
  if (/撤回了一条消息|撤回了.*消息/.test(s)) return true
  if (/^\[(?:小程序|文件|位置|链接|语音|图片|视频|动画表情|表情|应用消息)\]/.test(s)) return true
  if (/^https?:\/\/\S+$/.test(s) || /复制并打开|拼团|拼多多|⇥/.test(s)) return true
  if (/^[A-Za-z0-9_-]+\s*·\s*gh_[A-Za-z0-9_-]+@app/.test(s)) return true
  return false
}

/* ------------------------------- JSON ---------------------------------- */

function pickField(obj, names) {
  if (!obj || typeof obj !== 'object') return undefined
  const lower = {}
  for (const k of Object.keys(obj)) lower[k.toLowerCase()] = obj[k]
  for (const n of names) {
    if (n in obj) return obj[n]
    if (n.toLowerCase() in lower) return lower[n.toLowerCase()]
  }
  return undefined
}

function parseJsonChat(text) {
  let data
  try { data = JSON.parse(text) } catch (err) { return { ok: false, error: 'JSON 解析失败：' + (err && err.message ? err.message : '') } }
  let list = null
  if (Array.isArray(data)) list = data
  else if (data && typeof data === 'object') {
    for (const key of ['messages', 'message', 'data', 'list', 'records', 'chat', 'log', 'items']) {
      if (Array.isArray(data[key])) { list = data[key]; break }
    }
  }
  if (!list) return { ok: false, error: 'JSON 里没有找到消息数组（messages / data / records）' }
  const messages = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const sp = pickField(item, ['speaker', 'sender', 'from', 'name', 'author', 'nickname', 'user', 'StrTalker', 'talker'])
    const speaker = cleanSpeaker(typeof sp === 'object' && sp ? (sp.name || sp.nickname || '') : sp)
    const tx = pickField(item, ['text', 'content', 'message', 'body', 'msg', 'StrContent'])
    const textVal = typeof tx === 'string' ? tx : (tx && typeof tx === 'object' ? String(tx.text || tx.content || '') : '')
    if (!textVal.trim() || isPlaceholder(textVal)) continue
    const time = fmtChatTime(pickField(item, ['time', 'date', 'datetime', 'timestamp', 'ts', 'createTime', 'createdAt', 'CreateTime']))
    messages.push({ time, speaker: speaker || '（未知）', text: textVal.replace(/\r\n?/g, '\n').trim().slice(0, 2000) })
  }
  return messages.length ? { ok: true, format: 'json', messages } : { ok: false, error: 'JSON 里没有可识别的消息（需要说话人 + 内容字段）' }
}

/* ------------------------------- CSV ----------------------------------- */

function splitDelimited(line, delim) {
  const cells = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === delim) { cells.push(cur); cur = '' }
    else cur += ch
  }
  cells.push(cur)
  return cells.map((c) => c.trim())
}

function parseCsvChat(text) {
  const lines = text.split('\n').filter((l) => l.trim())
  if (!lines.length) return { ok: false, error: 'CSV 是空的' }
  const first = lines[0]
  const delim = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ','
  const rows = lines.map((l) => splitDelimited(l, delim))
  const header = rows[0].map((h) => h.toLowerCase().replace(/^utf-8\s*/, ''))
  const find = (re) => header.findIndex((h) => re.test(h))
  let iTime = find(/^(time|date|datetime|timestamp|ts|createtime|createdat|发送时间|时间|日期)$/)
  let iSpeaker = find(/^(speaker|sender|from|name|author|nickname|strtalker|talker|发送者|昵称|发言人|姓名|发送人)$/)
  let iText = find(/^(text|content|message|body|msg|strcontent|消息|内容)$/)
  let start = 1
  if (iSpeaker < 0 || iText < 0) {
    // No recognised header row: assume time, speaker, text columns.
    iTime = 0
    iSpeaker = 1
    iText = 2
    start = 0
  }
  const messages = []
  for (let r = start; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length < 2) continue
    const speaker = cleanSpeaker(row[iSpeaker])
    const body = String(row[iText] === undefined ? '' : row[iText]).trim()
    if (!body || isPlaceholder(body)) continue
    messages.push({ time: fmtChatTime(row[iTime]), speaker: speaker || '（未知）', text: body.replace(/\r\n?/g, '\n').slice(0, 2000) })
  }
  return messages.length ? { ok: true, format: 'csv', messages } : { ok: false, error: 'CSV 里没有可识别的消息行' }
}

/* ------------------------------- TXT ----------------------------------- */

const TIME_RE = /^\[?(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?[ T]+(\d{1,2}):(\d{2})(?::\d{2})?\]?\s*(.*)$/
const SPEAKER_FIRST_RE = /^([^\d\s][^\n]{0,29}?)\s+\[?(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?\s+(\d{1,2}):(\d{2})(?::\d{2})?\]?\s*(.*)$/
const PLAIN_RE = /^([^\s:：]{1,24})\s*[:：]\s*(.*)$/

function parseTxtChat(text) {
  const messages = []
  let cur = null
  const flush = () => {
    if (cur && cur.speaker && cur.text.trim() && !isPlaceholder(cur.text)) {
      messages.push({ time: cur.time, speaker: cur.speaker, text: cur.text.trim().slice(0, 2000) })
    }
    cur = null
  }
  const lines = text.split('\n')
  let start = 0
  while (start < lines.length) {
    const l = lines[start].replace(/\r$/, '').trim()
    if (!l || EXPORT_HEADER_RE.test(l) || EXPORT_RULE_RE.test(l)) start++
    else break
  }
  for (const lineRaw of lines.slice(start)) {
    const line = lineRaw.replace(/\r$/, '')
    if (!line.trim()) { if (cur && cur.text) cur.text += '\n'; continue }
    let m = line.match(TIME_RE)
    if (m) {
      flush()
      const time = fmtChatTime(`${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`)
      const rest = (m[6] || '').trim()
      if (!rest) { cur = { time, speaker: '', text: '' }; continue }
      const colon = rest.match(/^([^:：]{1,30}?)\s*[:：]\s*(.*)$/)
      if (colon) {
        const speaker = cleanSpeaker(colon[1])
        const body = colon[2].trim()
        cur = { time, speaker: speaker || '（未知）', text: body }
      } else if (rest.length <= 30) {
        cur = { time, speaker: cleanSpeaker(rest), text: '' }
      } else {
        cur = { time, speaker: '（系统）', text: rest }
      }
      continue
    }
    m = line.match(SPEAKER_FIRST_RE)
    if (m) {
      flush()
      const time = fmtChatTime(`${m[2]}-${m[3]}-${m[4]} ${m[5]}:${m[6]}`)
      const speaker = cleanSpeaker(m[1])
      const rest = (m[7] || '').replace(/^[:：]\s*/, '').trim()
      cur = { time, speaker, text: rest }
      continue
    }
    if (!cur || !cur.time) {
      m = line.match(PLAIN_RE)
      if (m) {
        flush()
        cur = { time: '', speaker: cleanSpeaker(m[1]), text: m[2].trim() }
        continue
      }
    }
    if (!cur) continue
    cur.text += (cur.text ? '\n' : '') + line.trim()
  }
  flush()
  return messages.length ? { ok: true, format: 'txt', messages } : { ok: false, error: '没有识别到聊天消息（支持「时间 说话人 / 内容」、CSV 或 JSON）' }
}

function looksLikeCsv(text) {
  const first = text.split('\n').find((l) => l.trim()) || ''
  if (first.includes(',')) {
    const low = first.toLowerCase()
    return /time|date|speaker|sender|nickname|content|message|strtalker|strcontent|时间|发送者|昵称|内容/.test(low)
  }
  if (first.includes('\t')) return /time|speaker|sender|nickname|content|message|时间|发送者|昵称|内容/.test(first.toLowerCase())
  return false
}

/** Parse a chat export into normalised messages. */
export function parseChat(input, options = {}) {
  const text = String(input || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!text.trim()) return { ok: false, error: '没有内容可导入' }
  if (text.length > MAX_TEXT) return { ok: false, error: '文件太大（超过 4 MB），可以先截取其中一段' }
  let format = String(options.format || 'auto').toLowerCase()
  const trimmed = text.trim()
  if (format === 'auto') {
    if (/^[[{]/.test(trimmed)) format = 'json'
    else if (looksLikeCsv(text)) format = 'csv'
    else format = 'txt'
  }
  let out
  if (format === 'json') out = parseJsonChat(trimmed)
  else if (format === 'csv') out = parseCsvChat(text)
  else if (format === 'txt') out = parseTxtChat(text)
  else return { ok: false, error: '不支持的格式：' + format }
  if (!out.ok) return out
  const counts = new Map()
  for (const m of out.messages) counts.set(m.speaker, (counts.get(m.speaker) || 0) + 1)
  const speakers = [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
  const dates = out.messages.map((m) => dateOf(m.time)).filter(Boolean).sort()
  return {
    ok: true,
    format: out.format,
    messages: out.messages,
    speakers,
    range: { start: dates[0] || '', end: dates[dates.length - 1] || '' },
  }
}

export function buildChatNote({ title, messages, range, sourceName = '' }) {
  const n = messages.length
  const lines = []
  lines.push('---')
  lines.push(`date: ${range.end || range.start || ''}`)
  lines.push('source: chat')
  lines.push(`messages: ${n}`)
  if (range.start || range.end) lines.push(`range: ${range.start || '?'}..${range.end || '?'}`)
  lines.push('---')
  lines.push('')
  lines.push(`# 聊天记录 · ${title}`)
  lines.push('')
  const meta = [range.start || range.end ? `${range.start || '?'} → ${range.end || '?'}` : '', `${n} 条`, sourceName ? `来自 ${sourceName}` : ''].filter(Boolean).join(' · ')
  lines.push(`> ${meta}`)
  lines.push('')
  for (const m of messages) {
    const t = m.time ? m.time + ' ' : ''
    lines.push(`${t}${m.speaker}：${String(m.text).replace(/\n/g,'\n    ')}`)
  }
  return lines.join('\n') + '\n'
}

function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function uniquePath(dir, base, ext = '.md') {
  let p = path.join(dir, base + ext)
  let n = 2
  while (fs.existsSync(p)) { p = path.join(dir, `${base}-${n}${ext}`); n++ }
  return p
}

/**
 * Write an imported chat note into `<diaryDir>/chat/`.
 * Input: `{ text }` or `{ path }`, optional `{ title, fileName, format }`.
 */
export function writeChatNote(diaryDir, req = {}) {
  const root = path.resolve(String(diaryDir || ''))
  if (!root || !fs.existsSync(root)) return { ok: false, message: '日记目录不存在' }
  let text = typeof req.text === 'string' ? req.text : ''
  let sourceName = String(req.fileName || '').trim()
  if (!text && req.path) {
    const p = path.resolve(String(req.path))
    let st
    try { st = fs.statSync(p) } catch { return { ok: false, message: '找不到这个文件：' + p } }
    if (!st.isFile()) return { ok: false, message: '请选择一个聊天记录文件' }
    if (st.size > MAX_TEXT) return { ok: false, message: '文件太大（超过 4 MB），可以先截取其中一段' }
    text = fs.readFileSync(p, 'utf8')
    if (!sourceName) sourceName = path.basename(p)
  }
  const parsed = parseChat(text, { format: req.format || 'auto' })
  if (!parsed.ok) return { ok: false, message: parsed.error || '没有识别到聊天消息' }

  const others = parsed.speakers.map((s) => s.name).filter((n) => n !== '我' && n !== '本人' && n !== 'me')
  const fallbackTitle = (others.length ? others : parsed.speakers.map((s) => s.name)).slice(0, 2).join('、') || '聊天记录'
  const title = String(req.title || '').trim().slice(0, 24) ||
    (sourceName ? sourceName.replace(/\.[A-Za-z0-9]+$/, '') : '') ||
    fallbackTitle
  const date = parsed.range.end || parsed.range.start || localDate()
  const dir = path.join(root, 'chat')
  fs.mkdirSync(dir, { recursive: true })
  const abs = uniquePath(dir, `${date}-${slugify(title, 'chat')}`)
  fs.writeFileSync(abs, buildChatNote({ title, messages: parsed.messages, range: parsed.range, sourceName }), 'utf8')
  return {
    ok: true,
    abs,
    file: `chat/${path.basename(abs)}`,
    title,
    format: parsed.format,
    count: parsed.messages.length,
    speakers: parsed.speakers.slice(0, 12),
    range: parsed.range,
  }
}

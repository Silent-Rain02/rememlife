/**
 * Optional read-only projection of concise diary titles.
 *
 * The archive may carry a local `diary-titles.json` next to `manifest.json`:
 *   { "schema": "rememlife/diary-titles-v1",
 *     "titles": [{ "file": "raw/01_….md", "source_sha256": "…", "title": "…" }] }
 * A title is used only when the diary text still matches its source hash.
 * Missing, malformed, stale or oversize projections are ignored; raw diaries
 * are never modified and no model is called from here.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const DIARY_TITLES_SCHEMA = 'rememlife/diary-titles-v1'
export const DIARY_TITLES_FILE = 'diary-titles.json'
export const DIARY_TITLE_MAX = 30
const MAX_BYTES = 256 * 1024
const cleanTitle = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= DIARY_TITLE_MAX && !/[\u0000-\u001f]/.test(value)

export function diaryTextSha256(text) {
  const normalized = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  return createHash('sha256').update(normalized, 'utf8').digest('hex')
}

/**
 * Read `<archive>/diary-titles.json`. Never follows symlinks, never reads past
 * the size cap, and returns an empty map for any malformed optional file.
 */
export function readDiaryTitles(root) {
  const empty = new Map()
  try {
    if (typeof root !== 'string' || !root) return empty
    const file = path.join(root, DIARY_TITLES_FILE)
    const link = fs.lstatSync(file)
    if (!link.isFile() || link.isSymbolicLink() || link.size > MAX_BYTES) return empty
    let fd
    try {
      fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0))
      const st = fs.fstatSync(fd)
      if (!st.isFile() || st.size > MAX_BYTES || st.dev !== link.dev || st.ino !== link.ino) return empty
      const bytes = Buffer.alloc(st.size)
      let count = 0
      while (count < bytes.length) {
        const n = fs.readSync(fd, bytes, count, bytes.length - count, count)
        if (!n) break
        count += n
      }
      if (count !== bytes.length) return empty
      const data = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))
      if (!data || data.schema !== DIARY_TITLES_SCHEMA || !Array.isArray(data.titles) || data.titles.length < 1 || data.titles.length > 500) return empty
      const map = new Map()
      for (const item of data.titles) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return empty
        if (Object.keys(item).sort().join(',') !== 'file,source_sha256,title') return empty
        const { file: name, source_sha256: sourceSha, title } = item
        if (typeof name !== 'string' || !name || name.length > 250 || name.startsWith('/') || name.includes('\\') ||
            name.split('/').includes('..') || /[\u0000-\u001f]/.test(name)) return empty
        if (typeof sourceSha !== 'string' || !/^[0-9a-f]{64}$/.test(sourceSha)) return empty
        if (!cleanTitle(title) || title !== title.trim() || /[\r\n]/.test(title)) return empty
        if (map.has(name)) return empty
        map.set(name, { title, sourceSha256: sourceSha })
      }
      return map
    } finally { if (fd !== undefined) fs.closeSync(fd) }
  } catch { return empty }
}

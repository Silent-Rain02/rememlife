/**
 * IDs belong to the original source, never to the display order or edited text.
 * Only read previous rule output to carry forward unambiguous legacy IDs.
 * Missing/corrupt output must never cause an old sequence number to be reissued.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const personKey = (p) => String(p.name || '').trim().normalize('NFC')
function eventKey(t) {
  const first = t.evidence?.[0]
  if (!first?.file || !first.quote || !t.type) return ''
  return JSON.stringify([t.type, first.file.replaceAll('\\', '/'), first.quote])
}

function previous(dir, file, parse) {
  if (!dir) return []
  try {
    const rows = parse(fs.readFileSync(path.join(dir, file), 'utf8'))
    return Array.isArray(rows) && rows.every(x => x && typeof x === 'object') ? rows : []
  } catch { return [] }
}

function counts(keys) {
  const map = new Map()
  for (const key of keys) map.set(key, (map.get(key) || 0) + 1)
  return map
}

function assign(rows, old, prefix, keyFor, disambiguate) {
  const oldKeys = old.map(keyFor)
  const oldCounts = counts(oldKeys)
  const oldIds = old.map((row, i) => row.id ?? (prefix === 't' ? 't' + (i + 1) : ''))
  const idCounts = counts(oldIds)
  const legacy = new Map()
  const sequence = new RegExp('^' + prefix + '[1-9][0-9]*$')
  oldKeys.forEach((key, i) => {
    const id = oldIds[i]
    if (key && oldCounts.get(key) === 1 && sequence.test(id) && idCounts.get(id) === 1) legacy.set(key, id)
  })

  const keys = rows.map(keyFor)
  const multiplicity = counts(keys)
  const used = new Set()
  rows.forEach((row, i) => {
    const key = keys[i]
    const unique = multiplicity.get(key) === 1
    const seed = unique ? key : JSON.stringify([key, disambiguate(row)])
    const id = (unique && legacy.get(key)) ||
      prefix + '-' + createHash('sha256').update(seed).digest('hex').slice(0, 24)
    if (used.has(id)) {
      throw new Error(prefix === 'p' ? '人物配置里有无法区分的同名人物，请使用不同的姓名或别名' : '同一出处有无法区分的重复事件，请检查原文')
    }
    used.add(id)
    row.id = id
  })
}

export function identifyPeople(people, stats, dir) {
  const old = previous(dir, 'relationships.json', text => JSON.parse(text).people)
  const values = people.map(p => stats.get(p.id))
  assign(people, old, 'p', personKey, p => [...p.aliases].sort())
  stats.clear()
  people.forEach((p, i) => stats.set(p.id, values[i]))
}

export function identifyEvents(timeline, dir) {
  const old = previous(dir, 'timeline.jsonl', text =>
    text.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line)))
  assign(timeline, old, 't', eventKey, t => [t.date, t.title, t.evidence])
}

export function timelineId(row, index) {
  return typeof row.id === 'string' && /^t(?:[1-9]\d*|-[a-f0-9]{24})$/.test(row.id) ? row.id : 't' + (index + 1)
}

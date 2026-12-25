import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadDiary, runLens } from '../lib/core.js'
import { buildRecallNote, HOME_TOPICS, PERSON_TOPICS, RECALL_MAX_QUESTIONS, recallNext, topicSummaries, writeRecallNote } from '../lib/recall.js'
import { archiveSourceNote, buildSnapshot, importChat, recallNext as hostRecallNext, savePersonEdit, saveRecall, saveState } from '../lib/ui-data.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(ROOT, 'demo')

function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-lens-recall-'))
  const home = path.join(tmp, 'dsh-home')
  const diary = path.join(tmp, 'diary')
  fs.mkdirSync(home, { recursive: true })
  fs.cpSync(DEMO, diary, { recursive: true })
  process.env.DSH_HOME = home
  const outDir = path.join(diary, 'output-rules')
  const configPath = path.join(diary, 'diary-lens.config.json')
  runLens({ diaryDir: diary, outDir, configPath, write: true })
  saveState({ diaryDir: diary, outDir, configPath })
  return { tmp, home, diary, outDir }
}

function walk(topicId, { pick, max = 8, person } = {}) {
  const answers = []
  const asked = []
  for (let i = 0; i < max; i++) {
    const step = recallNext({ topicId, answers, personName: person && person.name })
    if (step.done) break
    asked.push(step.question.q)
    assert.ok(step.question.q.length <= 140)
    assert.ok(step.question.options.length <= 6)
    const a = pick ? pick(step.question, i) : '大概是这样'
    answers.push({ q: step.question.q, a })
  }
  return { answers, asked }
}

test('recall wizard asks one question at a time, follows keywords, and stops at 5', () => {
  const first = recallNext({ topicId: 'evening-study' })
  assert.equal(first.ok, true)
  assert.equal(first.done, false)
  assert.equal(first.step, 0)
  assert.ok(first.total <= RECALL_MAX_QUESTIONS)
  assert.match(first.question.q, /晚自习/)
  assert.ok(first.question.options.length >= 2)

  // Keyword follow-up: an answer mentioning lights inserts one extra question.
  const a1 = first.question
  const second = recallNext({ topicId: 'evening-study', answers: [{ q: a1.q, a: '暖黄的灯，安安静静' }] })
  assert.equal(second.done, false)
  assert.match(second.question.q, /声音|听见/)

  // Skipping a question still advances (empty answer kept in the trail).
  const skipped = recallNext({ topicId: 'evening-study', answers: [{ q: a1.q, a: '' }] })
  assert.notEqual(skipped.question.q, a1.q)

  const { answers, asked } = walk('evening-study', { pick: () => '暖黄的灯，安安静静' })
  assert.ok(answers.length <= RECALL_MAX_QUESTIONS)
  assert.ok(answers.length >= 3)
  assert.equal(new Set(asked).size, asked.length)
  const done = recallNext({ topicId: 'evening-study', answers })
  assert.equal(done.done, true)

  assert.equal(recallNext({ topicId: 'nope' }).ok, false)
})

test('custom topic and person topics are phrased with the person name', () => {
  const custom = recallNext({ topicId: 'custom' })
  assert.match(custom.question.q, /想回忆一件什么事/)
  const p = recallNext({ topicId: 'person-memory', personName: '林夏' })
  assert.match(p.question.q, /林夏/)

  const topics = topicSummaries()
  assert.ok(topics.home.some((t) => t.id === 'evening-study'))
  assert.ok(topics.person.some((t) => t.id === 'person-memory'))
  assert.ok(HOME_TOPICS.length >= 5)
  assert.ok(PERSON_TOPICS.length >= 3)
  // No internal regex leaks into the snapshot.
  assert.equal(JSON.stringify(topics).includes('followups'), false)
})

test('recall note is written to interviews/, enters the archive, and keeps front matter', () => {
  const { diary } = setup()
  const before = buildSnapshot()
  const notesBefore = before.stats.notes

  const r = saveRecall({
    topicId: 'evening-study',
    answers: [
      { q: '高中晚自习的教室，是什么样子的？', a: '暖黄的灯，大家在写卷子。' },
      { q: '你一般坐在哪个位置？周围是谁？', a: '' },
      { q: '有没有一个画面，现在还记得？', a: '窗外下着小雨。' },
    ],
  })
  assert.equal(r.ok, true)
  assert.match(r.file, /^interviews\/\d{4}-\d{2}-\d{2}-.+\.md$/)
  assert.ok(fs.existsSync(path.join(diary, r.file)))
  const text = fs.readFileSync(path.join(diary, r.file), 'utf8')
  assert.match(text, /source: recall/)
  assert.match(text, /topic: 高中晚自习/)
  assert.match(text, /people: \[\]/)
  assert.match(text, /答：窗外下着小雨。/)
  assert.equal(text.includes('你一般坐在哪个位置'), false)

  const snap = r.snapshot
  assert.ok(snap.stats.notes >= notesBefore + 1)
  const card = snap.sources.find((s) => s.file === r.file)
  assert.ok(card)
  assert.equal(card.kind, 'recall')
  assert.equal(card.turns.length, 2)
  assert.equal(card.turns[0].a, '暖黄的灯，大家在写卷子。')
  assert.equal(snap.verify.ok, true)
  assert.equal(snap.stats.interviews >= 1, true)

  // Same content again does not overwrite the first note.
  const r2 = saveRecall({ topicId: 'evening-study', answers: [{ q: '高中晚自习的教室，是什么样子的？', a: '又写了一遍。' }] })
  assert.equal(r2.ok, true)
  assert.notEqual(r2.file, r.file)

  // Empty answers are rejected.
  const bad = saveRecall({ topicId: 'evening-study', answers: [{ q: 'x', a: '  ' }] })
  assert.equal(bad.ok, false)
})

test('new person card + person-bound recall + suggestion + archive (revertible)', () => {
  const { diary } = setup()
  const created = savePersonEdit({ create: { name: '陈小满', relation: 'friend' } })
  assert.equal(created.ok, true)
  assert.equal(created.created, true)
  assert.ok(created.id)
  const p = created.snapshot.people.find((x) => x.id === created.id)
  assert.equal(p.name, '陈小满')
  assert.equal(p.relationLabel, '朋友')
  assert.equal(p.createdByUser, true)

  // Person-bound wizard wording.
  const q1 = hostRecallNext({ topicId: 'person-memory', personName: '陈小满' })
  assert.match(q1.question.q, /陈小满/)

  const saved = saveRecall({
    topicId: 'person-memory',
    personId: created.id,
    personName: '陈小满',
    answers: [
      { q: q1.question.q, a: '第一次见面是在社团招新，她递给我一张传单。' },
      { q: '那件事大概发生在什么时候、在哪儿？', a: '大一刚开学。' },
    ],
  })
  assert.equal(saved.ok, true)
  assert.match(saved.file, /^interviews\//)
  assert.ok(saved.suggestion)
  assert.match(saved.suggestion.title, /陈小满/)
  assert.deepEqual(saved.suggestion.people, [created.id])
  const raw = fs.readFileSync(path.join(diary, saved.file), 'utf8')
  assert.match(raw, new RegExp(`people: \\[${created.id}\\]`))
  const card = saved.snapshot.sources.find((s) => s.file === saved.file)
  assert.deepEqual(card.peopleNames, ['陈小满'])

  // A second re-run of the rules keeps both the person and the recall source.
  const after = buildSnapshot()
  assert.ok(after.people.some((x) => x.id === created.id && x.name === '陈小满'))
  assert.ok(after.sources.some((s) => s.file === saved.file))

  // Archive moves the note to interviews/.trash and removes it from the snapshot.
  const arch = archiveSourceNote({ file: saved.file })
  assert.equal(arch.ok, true)
  assert.match(arch.moved, /^interviews\/\.trash\//)
  assert.equal(fs.existsSync(path.join(diary, saved.file)), false)
  assert.ok(fs.existsSync(path.join(diary, arch.moved)))
  assert.equal(arch.snapshot.sources.some((s) => s.file === saved.file), false)
  // Cannot archive raw diaries.
  const denied = archiveSourceNote({ file: 'raw/01.md' })
  assert.equal(denied.ok, false)
})

test('note markdown is readable and front matter parses on load', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-lens-note-'))
  const topic = HOME_TOPICS[0]
  const md = buildRecallNote({
    topic,
    title: topic.title,
    date: '2026-12-25',
    answers: [{ q: '高中晚自习的教室，是什么样子的？', a: '白炽灯管，亮得发白。' }],
  })
  assert.match(md, /^---\ndate: 2026-12-25\nsource: recall/)
  const w = writeRecallNote(tmp, { topicId: topic.id, date: '2026-12-25', answers: [{ q: '高中晚自习的教室，是什么样子的？', a: '白炽灯管，亮得发白。' }] })
  assert.equal(w.ok, true)
  const loaded = loadDiary(tmp)
  assert.equal(loaded.notes.length, 1)
  assert.equal(loaded.notes[0].date, '2026-12-25')
  assert.equal(loaded.notes[0].frontMatter.source, 'recall')
  assert.match(loaded.notes[0].raw, /^# 回忆 · 高中晚自习/)
})

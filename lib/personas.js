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

export const PERSONA_SCHEMA = 'rememlife-personas/v1'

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
    body: str(v.body, 800),
    howToGetAlong: str(v.howToGetAlong, 400),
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

function textOk(...parts) {
  for (const p of parts) if (findForbidden(p)) return false
  return true
}

/* --------------------------- supplemental Q&A ---------------------------- */

/** Fixed, light questions (one at a time in the UI; each optional). */
export const PERSONA_QUESTIONS = {
  self: [
    { q: '做重要决定时，你更常靠什么？', options: ['自己先想清楚', '找人聊聊再定', '先做着看', '凭直觉'] },
    { q: '累了的时候，你一般怎么缓过来？', options: ['一个人待着', '找人说话', '出门走走', '睡一觉再说'] },
    { q: '和在意的人有分歧时，你更像哪一种？', options: ['先忍着不说', '当下就说出来', '先冷静再谈', '看对方状态'] },
  ],
  person: [
    { q: '你们更多是哪种相处？', options: ['能说心里话', '互相帮得上忙', '一起玩、开心', '客气但有距离'] },
    { q: 'TA 身上，你最先想到的是？', options: ['嘴硬心软', '靠谱、能兜底', '安静、想得多', '说不清，就是合得来'] },
    { q: '想到 TA，你最先想起哪件事？', options: ['吵过一架', '一起做了件大事', '被 TA 帮过一次', '很久没联系了'] },
  ],
}

export function extrasText(extras) {
  const list = normExtras(extras)
  if (!list.length) return ''
  return list.map((x) => `- ${x.q} ${x.a || '（跳过）'}`).join('\n')
}

/* ----------------------------- rule drafts ------------------------------- */

function clip(s, n) {
  const t = String(s || '').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

function tlLine(t) {
  const when = t.period || (t.date ? String(t.date).slice(0, 7) : '时间未定')
  const why = t.why ? `（${clip(t.why, 30)}）` : ''
  return `${when} ${clip(t.title || t.summary, 40)}${why}`
}

function secByTitle(profile, re) {
  const sec = (profile.sections || []).find((s) => re.test(String(s.title || '')))
  if (!sec) return null
  return (sec.items || []).map((x) => clip(x.text, 110)).filter(Boolean)
}

function joinBody(parts) {
  const list = Array.isArray(parts) ? parts : [parts]
  return list.filter(Boolean).join(' ').slice(0, 640)
}

/** Narrative self-portrait from rule output only (no model needed). */
export function ruleSelfPersona(snapshot, extras) {
  const profile = snapshot.profile || { sections: [] }
  const timeline = snapshot.timeline || []
  const sections = []

  const landmarks = timeline.filter((t) => t.type === 'move' || t.type === 'milestone' || t.type === 'relationship' || t.type === 'decision').slice(0, 5)
  if (landmarks.length) {
    sections.push({ title: '我是谁（眼下的坐标）', body: joinBody(['这一段时间里，记下的大事有：' + landmarks.map(tlLine).join('；') + '。']) })
  } else if (timeline.length) {
    sections.push({ title: '我是谁（眼下的坐标）', body: joinBody(['这段时间里记下的几件事：' + timeline.slice(0, 4).map(tlLine).join('；') + '。']) })
  }

  const rel = secByTitle(profile, /亲密关系|关系模式/)
  if (rel && rel.length) sections.push({ title: '我在关系里的样子', body: joinBody(['日记里谈到在意的人时，常出现这些说法：', rel.slice(0, 4).join('；') + '。']) })
  const mot = secByTitle(profile, /动机|需要/)
  if (mot && mot.length) sections.push({ title: '什么在推着我', body: joinBody(['让你有劲的，多半和这几件事有关：', mot.slice(0, 4).join('；') + '。']) })
  const abc = secByTitle(profile, /解释风格|归因/)
  if (abc && abc.length) sections.push({ title: '遇到事情时，我怎么解释', body: joinBody(['事情不顺时，你的解释常类似：', abc.slice(0, 3).join('；') + '。']) })
  const nar = secByTitle(profile, /自我叙事/)
  if (nar && nar.length) sections.push({ title: '我怎么讲自己的故事', body: joinBody([nar.slice(0, 3).join('；') + '。']) })
  const ten = secByTitle(profile, /张力|未解决/)
  if (ten && ten.length) sections.push({ title: '我身上的几股拉力', body: joinBody(['同时存在的两股劲：', ten.slice(0, 4).join('；') + '。']) })
  const emo = secByTitle(profile, /情绪|压力/)
  if (emo && emo.length) sections.push({ title: '压力来的时候', body: joinBody([emo.slice(0, 3).join('；') + '。']) })

  const extraLines = normExtras(extras).filter((x) => x.a)
  if (extraLines.length) {
    sections.push({ title: '你补充的', body: joinBody(extraLines.map((x) => `${x.q.replace(/[？?]$/, '')}：${x.a}`).join('；') + '。') })
  }
  if (!sections.length) {
    sections.push({ title: '先记下这些', body: '日记里能提取的线索还不多。可以点「改一改」写下你想记住的自己，或者再补几篇日记后重来。' })
  }

  const questions = []
  const tenItems = ten || []
  for (const t of tenItems.slice(0, 3)) questions.push(`「${clip(t.replace(/[。；;]$/, ''), 36)}」——这件事上，你现在更想保住哪一头？`)
  if (questions.length < 2) questions.push('如果不用向任何人解释，你眼下最想改的是生活里的哪一件小事？')
  if (questions.length < 3) questions.push('这一年里，有哪件事你还会不时想起？它当时让你在意的是什么？')

  const decisions = [
    { title: '要不要做一件没把握的事', body: '问自己：如果没人知道结果，我还想做吗？如果只是怕别人失望，我在怕谁？' },
    { title: '要不要把话说开', body: '问自己：我想要的是对方认错，还是想让对方知道我的感受？如果两样都要不到，我想要的结果是什么？' },
    { title: '要不要停下来歇一阵', body: '问自己：我是真的累了，还是在躲一件让我不舒服的事？前一种，休息不是退步；后一种，歇完它还在。' },
  ]
  return {
    sections: sections.map((s) => ({ title: oneLine(s.title, 30), body: str(s.body, 700) })),
    questions: questions.slice(0, 5),
    decisions,
  }
}

/** A readable paragraph about a person from rule output + user's own notes. */
export function rulePersonPersona(person, snapshot, extras) {
  const p = person || {}
  const name = p.name || 'TA'
  const relLabel = p.relationLabel || '其他人'
  const parts = []
  if (p.tagline) parts.push(`${name} 是你的${relLabel}——${p.tagline.replace(/。$/, '')}。`)
  else parts.push(`${name} 是你的${relLabel}。`)
  if (p.impression) parts.push(p.impression)
  if (p.tags && p.tags.length) parts.push(`你给 TA 的印象标签：${p.tags.slice(0, 5).join('、')}。`)
  const tl = (snapshot.timeline || []).filter((t) => (t.people || []).includes(p.id)).slice(0, 4)
  if (tl.length) parts.push('你们之间记得的大事了：' + tl.map((t) => `${tlLine(t)}`).join('；') + '。')
  const events = (p.events || []).filter((e) => e.title).slice(0, 3)
  if (events.length) parts.push('一起经历的事：' + events.map((e) => [e.period, e.title].filter(Boolean).join(' ')).join('；') + '。')
  const ex = normExtras(extras).filter((x) => x.a)
  if (ex.length) parts.push('你补充的：' + ex.map((x) => x.a).join('；') + '。')
  if (parts.length === 1 && !p.impression && !ex.length && !tl.length && !events.length) {
    parts.push('日记里大多是零散的提及，还拼不出一段完整的画像。可以先写下你对 TA 的印象，或者补充一两件一起经历的事，再来生成。')
  }
  const body = joinBody(parts)
  const how = p.relationNote ? str(p.relationNote, 380) : (ex.length ? joinBody(ex.map((x) => x.a)) : '')
  return { body, howToGetAlong: how }
}

/* ------------------------------- prompts --------------------------------- */

const SELF_TITLES = ['我是谁（眼下的坐标）', '我在关系里的样子', '什么在推着我', '遇到事情时，我怎么解释', '我身上的几股拉力', '眼下的路怎么走']

export function buildSelfMaterial(snapshot, extras) {
  const lines = []
  const tl = snapshot.timeline || []
  if (tl.length) {
    lines.push('【记下的大事】')
    for (const t of tl.slice(0, 24)) lines.push('- ' + tlLine(t))
  }
  const people = (snapshot.people || []).filter((p) => p.tagline || p.impression || (p.tags && p.tags.length)).slice(0, 12)
  if (people.length) {
    lines.push('【重要的人】')
    for (const p of people) lines.push(`- ${p.name}（${p.relationLabel || '其他人'}）${p.tagline ? '：' + p.tagline : ''}${p.impression ? ' 印象：' + clip(p.impression, 120) : ''}`)
  }
  const profile = snapshot.profile || { sections: [] }
  for (const sec of profile.sections || []) {
    if (/速览/.test(sec.title || '')) continue
    const texts = (sec.items || []).map((x) => clip(x.text, 90)).filter(Boolean).slice(0, 6)
    if (texts.length) lines.push(`【${sec.title}】\n- ` + texts.join('\n- '))
  }
  const ex = extrasText(extras)
  if (ex) lines.push('【本人补充的回答】\n' + ex)
  return lines.join('\n').slice(0, 16000)
}

export function selfPersonaPrompts(snapshot, extras) {
  const system = [
    '你是「RememLife」的画像撰写者。你帮用户把散落的日记、事件和几句补充回答，整理成一份本人可以读、可以改的自我画像——像一封写给自己的、诚实而克制的信，而不是测评报告。',
    '写作要求：',
    '1. 用第二人称「你」对本人说话；口吻平静、具体、温暖但不煽情，不用学术腔、不用「赋能/洞察/闭环」这类词。',
    '2. 只依据材料里出现的事实与说法，不编造人名、时间、事件；拿不准时用「看起来 / 有时 / 可能 / 也许」。',
    '3. 可以点到具体的事，但不要逐条复述原句，不要出现任何统计数字（不提「N 篇日记」「N 次」）。',
    '4. 不诊断、不贴人格标签、不打分：不写「焦虑型依恋」「回避型」「抑郁倾向」「内向型人格」；说倾向时写成可以讨论的话，例如「在…的时候，你似乎更习惯先自己消化一会儿」。',
    '5. 不给命令式建议：不写「你应该」「建议你」「必须」；可以指出两股力量的拉扯、代价，以及可以想一想的问题。',
    '6. 每节 2–4 句，把一两点写透，不面面俱到。材料少的节写短一点，不要硬凑。',
    '只输出一个 JSON 对象，不要 markdown 代码块，不要解释：',
    `{"sections":[{"title":"${SELF_TITLES[0]}","body":"…"}, {"title":"${SELF_TITLES[1]}","body":"…"}, {"title":"${SELF_TITLES[2]}","body":"…"}, {"title":"${SELF_TITLES[3]}","body":"…"}, {"title":"${SELF_TITLES[4]}","body":"…"}, {"title":"${SELF_TITLES[5]}","body":"…"}],`,
    '"questions":["3–5 个开放、不带评判的问题，可以是你想和本人一起想一想的"],',
    '"decisions":[{"title":"面对某类决定时的简短名字","body":"1–2 句可以对照着问自己的话"}，共 3–4 条]}',
  ].join('\n')
  const user = '以下是关于这位用户生活档案的摘要（来自日记提取与本人补充）：\n\n' + buildSelfMaterial(snapshot, extras)
  return { system, user }
}

export function buildPersonMaterial(person, snapshot, extras) {
  const p = person || {}
  const lines = [`【人物】${p.name}，关系：${p.relationLabel || '其他人'}`]
  if (p.aliases && p.aliases.length) lines.push(`又名：${p.aliases.slice(0, 4).join('、')}`)
  if (p.tagline) lines.push(`一句话：${p.tagline}`)
  if (p.tags && p.tags.length) lines.push(`印象标签：${p.tags.join('、')}`)
  if (p.impression) lines.push(`主人写下的印象：${p.impression}`)
  if (p.relationNote) lines.push(`主人写下的相处：${p.relationNote}`)
  const basics = (p.basics || []).filter((b) => b.value).map((b) => `${b.label} ${b.value}`)
  if (basics.length) lines.push(`基本信息：${basics.join('；')}`)
  const events = (p.events || []).filter((e) => e.title || e.detail).slice(0, 10)
  if (events.length) {
    lines.push('【一起经历的事（主人记的）】')
    for (const e of events) lines.push(`- ${[e.period, e.title, e.detail].filter(Boolean).join(' · ')}`)
  }
  const tl = (snapshot.timeline || []).filter((t) => (t.people || []).includes(p.id)).slice(0, 10)
  if (tl.length) {
    lines.push('【记在时间线上的相关大事】')
    for (const t of tl) lines.push('- ' + tlLine(t))
  }
  const edges = (snapshot.edges || []).filter((e) => e.source === p.id || e.target === p.id)
  if (edges.length) {
    lines.push('【关系】')
    for (const e of edges.slice(0, 8)) {
      const other = e.source === p.id ? e.targetName : e.sourceName
      lines.push(`- ${e.sourceName} — ${e.targetName}（${e.typeLabel}）${e.dynamic ? '：' + clip(e.dynamic, 80) : ''}${other ? '' : ''}`)
    }
  }
  const ex = extrasText(extras)
  if (ex) lines.push('【主人补充的回答】\n' + ex)
  return lines.join('\n').slice(0, 12000)
}

export function personPersonaPrompts(person, snapshot, extras) {
  const name = (person && person.name) || 'TA'
  const system = [
    '你是「RememLife」的画像撰写者。你帮用户为一位他/她记在生活档案里的人写一小段理解：这个人是什么样的人、和 TA 相处时什么方式更顺、关系里的张力可能在哪。读者是记录这段关系的主人。',
    '写作要求：',
    '1. 用第二人称「你」对主人说话、用「TA」或姓名指对方；口吻自然、克制，像朋友帮你梳理，不像分析报告。',
    '2. 只依据材料里的事实与说法，不编造细节、对话、心理活动；不确定时用「也许 / 看起来 / 有时」。',
    '3. 不贴标签、不诊断（不写「回避型」「控制欲强」「NPD」等）；写人时用可以讨论的说法，如「吵架后 TA 似乎更需要一点安静的时间」。',
    '4. 不给命令式建议（不写「你应该」「赶紧」「必须」）；不要列建议清单。需要说相处方式时，用「也许可以试试」「有时可以」这种口气，最多 2 句。',
    '5. 不出现统计数字；不复述日记原句。',
    '只输出一个 JSON 对象，不要 markdown 代码块，不要解释：',
    '{"body":"关于 TA 的一段话（120–260 字）：TA 大致是怎样的人、在意什么、和你在一起时通常是什么状态","howToGetAlong":"和 TA 相处时可以留意的地方（60–140 字，具体、克制，不是命令）"}',
  ].join('\n')
  const user = `以下是关于「${name}」的全部材料：\n\n` + buildPersonMaterial(person, snapshot, extras)
  return { system, user }
}

/* ----------------------------- model result ------------------------------ */

export function parseModelJson(text) {
  let s = String(text || '').trim()
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('模型没有返回 JSON')
  return JSON.parse(s.slice(a, b + 1))
}

/** Validate + normalize a self persona from model output; throws when unusable. */
export function validateSelfModel(obj) {
  const raw = (Array.isArray(obj.sections) ? obj.sections : [])
    .map((s) => ({ title: oneLine(s && s.title, 30), body: str(s && s.body, 700) }))
    .filter((s) => s.title && s.body)
  if (!raw.length) throw new Error('模型返回的画像没有可用小节')
  const sections = []
  for (const s of raw) {
    if (!textOk(s.title, s.body)) throw new Error('模型返回的画像触发了红线词')
    sections.push(s)
  }
  const questions = (Array.isArray(obj.questions) ? obj.questions : []).map((x) => oneLine(x, 140)).filter((x) => x && textOk(x)).slice(0, 5)
  const decisions = (Array.isArray(obj.decisions) ? obj.decisions : [])
    .filter((d) => d && typeof d === 'object')
    .map((d) => ({ title: oneLine(d.title, 30), body: str(d.body, 300) }))
    .filter((d) => d.title && d.body && textOk(d.title, d.body))
    .slice(0, 4)
  return { sections: sections.slice(0, 8), questions, decisions }
}

/** Validate + normalize a person persona from model output; throws when unusable. */
export function validatePersonModel(obj) {
  const body = str(obj && obj.body, 800)
  if (body.length < 20) throw new Error('模型返回的画像太短')
  const howToGetAlong = str(obj && obj.howToGetAlong, 400)
  if (!textOk(body, howToGetAlong)) throw new Error('模型返回的画像触发了红线词')
  return { body, howToGetAlong }
}

/** Write a user edit onto a self persona (keeps origin info, marks edited). */
export function cleanSelfEdit(patch, prev) {
  const p = patch && typeof patch === 'object' ? patch : {}
  const base = prev ? normSelf(prev) : { generatedAt: '', updatedAt: '', source: 'rule', provider: '', edited: false, sections: [], questions: [], decisions: [], extras: [] }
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
  const base = prev ? normPerson(prev) : { generatedAt: '', updatedAt: '', source: 'rule', provider: '', edited: false, body: '', howToGetAlong: '', extras: [] }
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

/**
 * dsh-diary-lens · 口述回忆引导（recall）
 *
 * 纯 Node、无 dsh 依赖。把「一次一个问题」的引导回忆落成可读的
 * `interviews/YYYY-MM-DD-<topic>.md`（front matter: date / people / source: recall），
 * 之后由 core.loadDiary 正常读入、交给规则引擎抽取。
 *
 * 约定：
 *   - 固定话题模板 + 关键词追问；总轮数 ≤ 5；每题都可跳过（空答案）。
 *   - 一次只问一个问题，不评价、不追问隐私、不编造细节。
 *   - 落盘只写 `<diaryDir>/interviews/`；「撤掉」移动到 `interviews/.trash/`，不硬删。
 */

import fs from 'node:fs'
import path from 'node:path'

export const RECALL_MAX_QUESTIONS = 5

const GENERIC_PLACEHOLDER = '用自己的话写两句，也可以跳过'

/** Topics offered from the top bar「回忆一下」. */
export const HOME_TOPICS = [
  {
    id: 'evening-study',
    title: '高中晚自习',
    hook: '教室是哪种灯？你一般坐哪儿？',
    questions: [
      {
        key: 'room',
        q: '高中晚自习的教室，是什么样子的？',
        options: ['白炽灯管，亮得发白', '暖黄的灯，安安静静', '那会儿很漫长，只记得累', '记不清了'],
      },
      {
        key: 'seat',
        q: '你一般坐在哪个位置？周围是谁？',
        options: ['靠窗', '后排', '前排', '同桌和前后桌是谁，我还记得'],
      },
      {
        key: 'doing',
        q: '那段时间的晚自习，你大多在做什么？',
        options: ['埋头写卷子', '偷偷看闲书', '和同桌传纸条', '发呆、听歌'],
      },
      {
        key: 'moment',
        q: '有没有一个画面，现在还记得？',
        options: ['某天窗外的天色', '某次考完的松口气', '和某个人说过的一句话', '说不上来，只是一种感觉'],
      },
    ],
    followups: [
      { key: 'room-f', after: 'room', match: /灯|白|暖|暗|亮/, q: '那盏灯下，最常听见的声音是什么？', options: ['翻卷子声', '风扇声', '有人小声说话', '很安静'] },
      { key: 'doing-f', after: 'doing', match: /闲书|纸条|歌|发呆/, q: '那时候偷偷做的那件事，后来还记得吗？', options: ['被老师发现了', '成了习惯', '现在想起来会笑', '早忘了'] },
    ],
  },
  {
    id: 'moved-cities',
    title: '搬过的城市',
    hook: '住过的地方，窗外能看到什么？',
    questions: [
      {
        key: 'city',
        q: '你搬过几次家、换过几个城市？先说一个最想说的。',
        options: ['从小长大的地方', '上学去的城市', '工作去的城市', '换过好几次'],
      },
      {
        key: 'view',
        q: '那个地方，窗外或楼下能看到什么？',
        options: ['一条马路', '树或院子', '别的楼', '很空旷'],
      },
      {
        key: 'reason',
        q: '那次搬过去，是因为什么？',
        options: ['上学', '工作', '和家人一起', '自己的选择'],
      },
      {
        key: 'leaving',
        q: '后来离开那里的时候，是什么感觉？',
        options: ['舍不得', '松了一口气', '没来得及告别', '当时没觉得什么'],
      },
    ],
    followups: [
      { key: 'city-f', after: 'city', match: /多次|好几次|换过/, q: '哪一次搬家最折腾？', options: ['行李特别多', '时间很赶', '一个人搬的', '记不清了'] },
    ],
  },
  {
    id: 'recent-fight',
    title: '最近一次吵架',
    hook: '为什么吵起来的？后来怎么样了？',
    questions: [
      {
        key: 'with',
        q: '最近一次吵架，是和谁？',
        options: ['家人', '伴侣', '朋友', '同事或同学'],
      },
      {
        key: 'cause',
        q: '是因为一件什么小事吵起来的？',
        options: ['被一句话刺到了', '习惯合不来', '时间安排', '都忘了为什么'],
      },
      {
        key: 'after',
        q: '吵完之后，你们是怎么收场的？',
        options: ['很快就和好了', '冷战了一阵', '有人先低头', '到现在还没说开'],
      },
      {
        key: 'now',
        q: '现在回头看，最想记住的是什么？',
        options: ['当时自己真正在意的是什么', '对方其实也不容易', '下次想换个说法', '先不想了'],
      },
    ],
    followups: [
      { key: 'after-f', after: 'after', match: /冷战|没|没和好|没说话/, q: '那几天里，有没有哪个瞬间差点就想开口了？', options: ['吃到一样东西', '看到一条消息', '对方先给了个台阶', '没有'] },
    ],
  },
  {
    id: 'college-dorm',
    title: '本科宿舍',
    hook: '床铺在哪个位置？室友们晚上都在聊什么？',
    questions: [
      {
        key: 'bed',
        q: '本科宿舍，你的床铺在哪个位置？',
        options: ['靠门下铺', '靠门上铺', '靠窗下铺', '靠窗上铺'],
      },
      {
        key: 'roommates',
        q: '室友们是什么样的人？先想起谁？',
        options: ['有个特别能聊的', '有个很安静的', '有个作息很规律的', '大家各忙各的'],
      },
      {
        key: 'night',
        q: '晚上熄灯以后，宿舍里最常发生什么？',
        options: ['卧谈会', '各刷各的手机', '一起吃东西', '很快就睡了'],
      },
      {
        key: 'one',
        q: '有没有一件只有你们宿舍才有的小事？',
        options: ['一起点外卖', '一起赶作业', '一次闹别扭', '一个只有你们懂的梗'],
      },
    ],
    followups: [
      { key: 'roommates-f', after: 'roommates', match: /能聊|安静|规律/, q: '和这位室友，后来还有联系吗？', options: ['一直有联系', '偶尔点个赞', '渐渐断了', '说不清'] },
    ],
  },
  {
    id: 'first-internship',
    title: '第一份实习',
    hook: '第一天坐在哪儿？谁带你熟悉环境？',
    questions: [
      {
        key: 'first',
        q: '第一份实习的第一天，你做了什么？',
        options: ['办入职、领电脑', '被带着认人', '直接上手工做起来了', '有点手足无措'],
      },
      {
        key: 'help',
        q: '有谁带过你吗？',
        options: ['一个很耐心的前辈', '同龄的同事', '基本自己摸索', '不太记得了'],
      },
      {
        key: 'hard',
        q: '那段时间最难的一件事是什么？',
        options: ['不熟悉业务', '不习惯通勤', '不敢问问题', '哈哈，好像都还好'],
      },
      {
        key: 'gain',
        q: '回头看，那份实习留下了什么？',
        options: ['一门手艺', '几个朋友', '对自己适不适合的判断', '一段挺辛苦但值得的经历'],
      },
    ],
    followups: [
      { key: 'help-f', after: 'help', match: /前辈|同事/, q: '还记得对方教你的第一件事吗？', options: ['怎么和同事沟通', '一个具体的小技能', '别紧张，慢慢来', '想不起来了'] },
    ],
  },
]

/** Topics offered inside a person card / drawer (recall bound to a person). */
export const PERSON_TOPICS = [
  {
    id: 'person-memory',
    title: '和 TA 的一件小事',
    hook: '一件具体的小事，比一个大标签更靠近 TA。',
    questions: [
      {
        key: 'memory',
        q: '记得 {name} 的一件小事吗？从哪儿想起都行。',
        options: ['TA 说过的一句话', 'TA 的一个习惯', '一起做过的一件事', '其实还不太熟'],
      },
      {
        key: 'when',
        q: '那件事大概发生在什么时候、在哪儿？',
        options: ['上学的时候', '刚工作那阵', '就最近', '记不清时间了'],
      },
      {
        key: 'how',
        q: '当时 {name} 是什么反应？',
        options: ['很自然地就做了', '笑了一下', '我一直记得 TA 的语气', '记不清细节了'],
      },
      {
        key: 'impression',
        q: '这件事让你对 {name} 的印象是什么？',
        options: ['靠谱，靠得住', '嘴硬心软', '很有意思的人', '和我想的不太一样'],
      },
    ],
    followups: [
      { key: 'memory-f', after: 'memory', match: /话|习惯/, q: '这句话（或这个习惯）现在还常见到吗？', options: ['经常想起', '偶尔会遇到', '后来变了', '说不上来'] },
    ],
  },
  {
    id: 'person-first-meet',
    title: '怎么认识的',
    hook: '把认识的那天重新想起来。',
    questions: [
      {
        key: 'where',
        q: '你和 {name} 第一次见面，是在什么场合？',
        options: ['学校', '工作场合', '朋友介绍', '网上认识'],
      },
      {
        key: 'speak',
        q: '第一句话是谁先说的？说了什么？',
        options: ['TA 先开的口', '我先开的口', '不记得谁先开口了', '当时其实没怎么说话'],
      },
      {
        key: 'feeling',
        q: '当时对 {name} 的第一印象是什么？',
        options: ['挺热情', '有点酷、不太理人', '很靠谱', '紧张，没顾上看'],
      },
      {
        key: 'change',
        q: '后来的相处，和第一印象一样吗？',
        options: ['差不多', '反差挺大', '是一点点熟起来的', '还谈不上了解'],
      },
    ],
  },
  {
    id: 'person-now',
    title: 'TA 最近的样子',
    hook: 'TA 现在在做什么？你们最近一次说话是什么时候？',
    questions: [
      {
        key: 'doing',
        q: '{name} 现在大概在做什么？',
        options: ['在上学', '在工作', '换了城市', '不太清楚'],
      },
      {
        key: 'last',
        q: '你们最近一次聊天，聊了什么？',
        options: ['随便寒暄了几句', '聊了工作或学业', '聊了点私事', '有一阵没联系了'],
      },
      {
        key: 'worry',
        q: '最近有没有什么事，让你有点惦记 {name}？',
        options: ['TA 太累了', 'TA 最近情绪不太好', '没什么，只是想起', '不太好说'],
      },
      {
        key: 'next',
        q: '下次见到 {name}，你最想和 TA 说什么？',
        options: ['好久不见', '问一句最近怎么样', '谢谢 TA 之前的帮忙', '还没想好'],
      },
    ],
  },
]

const CUSTOM_TOPIC = {
  id: 'custom',
  title: '自己写一个话题',
  hook: '想回忆什么就写什么，一句话就行。',
  questions: [
    { key: 'title', q: '想回忆一件什么事？用一句话说说。', options: ['一次旅行', '一顿饭', '一个告别', '一件很小的事'], placeholder: '比如：大二那次去海边' },
    { key: 'when', q: '大概是什么时候？那时你多大、在哪儿？', options: ['就这两三年', '上学那会儿', '很久以前了', '记不清具体时间'] },
    { key: 'scene', q: '画面里印象最深的是什么？', options: ['一个地方', '一句话', '一个动作', '天气或光线'] },
    { key: 'who', q: '当时还有谁在？', options: ['就我自己', '和朋友', '和家人', '和 TA'] },
    { key: 'now', q: '现在再想起来，是什么感觉？', options: ['有点想笑', '有点想念', '已经放下了', '说不上来'] },
  ],
}

function allTopics() {
  return [...HOME_TOPICS, ...PERSON_TOPICS, CUSTOM_TOPIC]
}

export function findTopic(topicId) {
  return allTopics().find((t) => t.id === String(topicId || '')) || null
}

/** Lightweight topic list for the snapshot (no regexes / internal keys). */
export function topicSummaries() {
  const slim = (t) => ({ id: t.id, title: t.title, hook: t.hook })
  return {
    home: [...HOME_TOPICS.map(slim), slim(CUSTOM_TOPIC)],
    person: PERSON_TOPICS.map(slim),
  }
}

function fill(text, personName) {
  return String(text || '').replace(/\{name\}/g, personName || 'TA')
}

/** Trail of asked questions, including skipped ones (a === ''). */
function normTrail(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({ q: String(x.q || '').trim().slice(0, 140), a: String(x.a === undefined || x.a === null ? '' : x.a).replace(/\r\n/g, '\n').trim().slice(0, 600) }))
    .filter((x) => x.q)
    .slice(0, RECALL_MAX_QUESTIONS + 1)
}

/** Answers to keep (non-empty). */
function normAnswers(list) {
  return normTrail(list).filter((x) => x.a)
}

/**
 * Expand the topic into the exact ordered questions for the answers so far:
 * base questions in order, with one keyword-triggered follow-up after the
 * answer that matches it. Capped at RECALL_MAX_QUESTIONS.
 */
function planQuestions(topic, answers) {
  const ansByQ = new Map(answers.map((x) => [x.q, x.a]))
  const seq = []
  const used = new Set()
  for (const base of topic.questions || []) {
    if (seq.length >= RECALL_MAX_QUESTIONS) break
    seq.push(base)
    const a = ansByQ.get(base.q)
    if (a && Array.isArray(topic.followups)) {
      for (const f of topic.followups) {
        if (f.after !== base.key || used.has(f.key)) continue
        if (f.match && !f.match.test(a)) continue
        used.add(f.key)
        if (seq.length < RECALL_MAX_QUESTIONS) seq.push(f)
        break
      }
    }
  }
  return seq.slice(0, RECALL_MAX_QUESTIONS)
}

/**
 * Return the next question for a recall conversation, or `{ done: true }`.
 * `answers` is the list asked so far: [{ q, a }] (empty `a` = skipped).
 */
export function recallNext(req = {}) {
  const topic = findTopic(req.topicId)
  if (!topic) return { ok: false, message: '找不到这个话题' }
  const answers = normTrail(req.answers)
  const personName = String(req.personName || '').trim().slice(0, 24)
  const seq = planQuestions(topic, answers)
  const answered = new Set(answers.map((x) => x.q))
  const idx = seq.findIndex((x) => !answered.has(fill(x.q, personName)))
  if (idx < 0 || answers.length >= RECALL_MAX_QUESTIONS) {
    return { ok: true, done: true, step: answers.length, total: seq.length, topic: topic.title }
  }
  const cur = seq[idx]
  return {
    ok: true,
    done: false,
    step: answers.length,
    total: seq.length,
    topic: topic.title,
    question: {
      key: cur.key,
      q: fill(cur.q, personName),
      options: Array.isArray(cur.options) ? cur.options.slice() : [],
      placeholder: cur.placeholder || GENERIC_PLACEHOLDER,
      last: idx >= seq.length - 1,
    },
  }
}

function cleanStr(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max)
}

function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function slugify(raw, fallback = 'recall') {
  const s = cleanStr(raw, 60)
    .replace(/[\\/:*?"<>|\n\r\t]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 24)
  return s || fallback
}

/** Build the readable markdown for one recall note (exported for tests). */
export function buildRecallNote({ topic, title, answers, date, person = null }) {
  const lines = []
  lines.push('---')
  lines.push(`date: ${date}`)
  lines.push('source: recall')
  lines.push(`topic: ${title}`)
  lines.push(person && person.id ? `people: [${person.id}]` : 'people: []')
  lines.push('---')
  lines.push('')
  lines.push(`# 回忆 · ${title}`)
  lines.push('')
  const meta = [date, person && person.name ? `与 ${person.name}` : ''].filter(Boolean).join(' · ')
  lines.push(`> ${meta}`)
  for (const a of answers) {
    if (!a.a) continue
    lines.push('')
    lines.push(`**问：${a.q}**`)
    lines.push(`答：${a.a}`)
  }
  return lines.join('\n') + '\n'
}

function uniquePath(dir, base, ext = '.md') {
  let p = path.join(dir, base + ext)
  let n = 2
  while (fs.existsSync(p)) { p = path.join(dir, `${base}-${n}${ext}`); n++ }
  return p
}

/**
 * Write the recall note into `<diaryDir>/interviews/` and return its relative path.
 * Never overwrites an existing interview.
 */
export function writeRecallNote(diaryDir, req = {}) {
  const root = path.resolve(String(diaryDir || ''))
  if (!root || !fs.existsSync(root)) return { ok: false, message: '日记目录不存在' }
  const topic = findTopic(req.topicId)
  if (!topic) return { ok: false, message: '找不到这个话题，换一个试试' }
  const answers = normAnswers(req.answers)
  if (!answers.length) return { ok: false, message: '这次还没有写下任何内容，可以再聊两句或换一个话题' }

  let title = cleanStr(req.title, 24)
  if (topic.id === 'custom') {
    const first = answers.find((a) => a.q === CUSTOM_TOPIC.questions[0].q)
    if (!title && first) title = cleanStr(first.a.split('\n')[0], 16)
    if (!title) title = '一件小事'
  } else if (!title) {
    title = topic.title
  }

  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.date || '')) ? String(req.date) : localDate()
  const pid = cleanStr(req.personId, 40)
  const pname = cleanStr(req.personName, 24)
  const person = pid ? { id: pid, name: pname } : null

  const dir = path.join(root, 'interviews')
  fs.mkdirSync(dir, { recursive: true })
  const base = `${date}-${slugify(title)}`
  const abs = uniquePath(dir, base)
  const markdown = buildRecallNote({ topic, title, answers, date, person })
  fs.writeFileSync(abs, markdown, 'utf8')
  return {
    ok: true,
    abs,
    file: `interviews/${path.basename(abs)}`,
    title,
    date,
    turns: answers.length,
    topicId: topic.id,
  }
}

/** Move a user-generated source note (`interviews/…` or `chat/…`) into `<sub>/.trash/`. */
export function archiveSource(diaryDir, relFile) {
  const root = path.resolve(String(diaryDir || ''))
  const rel = String(relFile || '').replace(/\\/g, '/')
  const m = rel.match(/^(interviews|chat)\/([^/]+\.(?:md|txt))$/i)
  if (!m) return { ok: false, message: '只能撤掉自己记下的回忆或导入的聊天' }
  const from = path.join(root, m[1], m[2])
  if (!fs.existsSync(from)) return { ok: false, message: '找不到这条记录' }
  const trash = path.join(root, m[1], '.trash')
  fs.mkdirSync(trash, { recursive: true })
  const to = uniquePath(trash, path.basename(from, path.extname(from)), path.extname(from))
  fs.renameSync(from, to)
  return { ok: true, moved: `${m[1]}/.trash/${path.basename(to)}` }
}

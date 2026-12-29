/**
 * Personal evidence view. The original diary/chat/recall remains available as
 * loaded by core.js; this is a non-persisted view for self-attributed analysis.
 * A message or interview answer is its own evidence unit. Do not borrow a
 * speaker, date, cause or resolution from a different chat message/answer.
 */
const SELF_SPEAKERS = ['我', '本人', 'me']
const CHAT_LINE = /^(?:(\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})?\s+)?([^：:\n]{1,32})[：:]\s*([^\n]*)$/

function validDate(raw) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw || '')) return ''
  const d = new Date(raw + 'T00:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : ''
}

export function sourceKind(note) {
  const fm = note.frontMatter || {}
  if (fm.source === 'chat' || String(note.file).startsWith('chat/')) return 'chat'
  if (fm.source === 'recall' || String(note.file).startsWith('interviews/')) return 'recall'
  return 'diary'
}

function sourcePart(note, kind, text, date) {
  return {
    ...note, body: text, raw: text,
    sourceKind: kind,
    date: date || note.date,
    dateConfidence: date ? 'exact' : 'approx',
    dateSource: date ? 'message' : 'inferred',
  }
}

export function personalEvidenceNotes(notes, config = {}) {
  const self = new Set([...SELF_SPEAKERS,
    ...(Array.isArray(config.selfChatSpeakers) ? config.selfChatSpeakers.filter(x => typeof x === 'string') : [])
  ].map(x => x.trim().toLowerCase()).filter(Boolean))
  const parts = []
  for (const n of notes) {
    // User-reviewed Agent prose is not direct testimony. The memory index labels it separately.
    if(n.frontMatter?.record_type==='agent-recollection')continue
    const kind = sourceKind(n)
    if (kind === 'diary') { parts.push(n); continue }
    if (kind === 'chat') {
      // buildChatNote serializes subsequent lines with four spaces. Interpret
      // those before attempting to recognize a speaker header: the content of
      // a message may itself start with a name, colon or a timestamp.
      let message = null
      const flush = () => {
        if (message && self.has(message.speaker) && message.text.trim()) {
          parts.push(sourcePart(n, kind, message.text, validDate(message.date)))
        }
        message = null
      }
      for (const rawLine of String(n.body).split('\n')) {
        if (rawLine.startsWith('    ')) {
          if (message) message.text += '\n' + rawLine.slice(4)
          continue
        }
        // Other indentation is not a new message header either.
        if (/^\s/.test(rawLine) || !rawLine || /^[#>]/.test(rawLine)) continue
        const m = rawLine.match(CHAT_LINE)
        if (!m) continue
        flush()
        message = { date: m[1], speaker: m[2].trim().toLowerCase(), text: m[3] }
      }
      flush()
    } else {
      // Recall questions are interviewer text, not assertions by the author.
      // The saved date is the recording date, not the date of the recalled event.
      let answer = []
      const flush = () => {
        if (answer.length) parts.push(sourcePart(n, kind, answer.join('\n'), ''))
        answer = []
      }
      let inAnswer = false
      for (const raw of String(n.body).split('\n')) {
        const line = raw.trim()
        if (/^\*\*问：.*\*\*$/.test(line)) { flush(); inAnswer = false; continue }
        const m = line.match(/^答：\s*(.*)$/)
        if (m) { flush(); inAnswer = true; if (m[1]) answer.push(m[1]); continue }
        if (inAnswer && line && !/^([#>]|---)/.test(line)) answer.push(line)
      }
      flush()
    }
  }
  return parts.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)
}

// Imported speech is especially likely to contain questions, tentative plans
// and unconfirmed results. Abstain from promoting them into completed events.
// A deliberate decision can still be recorded under the existing decision type.
export function importedAssertion(text) {
  // A named speaker's statement can itself describe someone else's event.
  // Require first-person event language or a tightly bounded elliptical verb.
  const subject = text.replace(/^(?:(?:今天|昨天|前天|刚才|刚刚|后来|终于|之前|当时|那时|去年|今年|上周|上个月|这两天|这几天|[0-9]{4}年|\d{1,2}月\d{1,2}日)[，,：:\s]*)*/, '')
  if (!/^(?:我(?!们?(?:的|妈|爸|哥|姐|弟|妹|朋友|同学|同事|室友|舍友|女友|男友|对象|导师|老师|老板|领导|实验室|组|学校|班|家|听|看见|看到|想象|说|问))|(?:刚|已|已经|顺利|终于)?(?:收到了?|拿到|获得|通过|完成|搬到|搬进|回到|入职|离职|分手|复合|考上|决定))/.test(subject)) return 'none'
  // "我先去吵架了" / "我去吃饭了" describe an immediate action, not a settled life event.
  if (/^我(?:先|马上|这就|现在)?去(?:吵|打|闹|吃|买|拿|找|见|逛|玩|睡)/.test(subject)) return 'none'
  if (/[？?]$|(?:吗|么|是不是|是否)[。！!]*$/.test(text)) return 'none'
  if (/(?:如果|假如|万一|假设|还没|尚未|未能|并未|没能|没有收到|没有拿到|不知道|不确定|不清楚|不知能否|听说|据说|梦见|梦到|再说|以后再说|之后再说|再谈|待定|看情况|视情况)/.test(text)) return 'none'
  if (/(?:打算|计划|准备|希望|想要|想去|想搬|将要|即将|预计|可能|下周|明天|后天|下个月|还要|能否|会不会)/.test(text)) return /(?:我|我们)?已经决定|我决定|我们决定/.test(text) ? 'decision' : 'none'
  if (/^(?:我|我们)?决定/.test(text)) return 'decision'
  return 'assertion'
}

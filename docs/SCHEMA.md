# 输出结构（schema `rememlife/v1`）

`rememlife run` 与外部 Agent 的处理提示词使用同一套文件名与字段，便于 `compare` 对照。
本文件是字段与枚举的唯一约定。

## 目录

```
<out>/
  profile.md
  relationships.json
  timeline.jsonl
  open_questions.md
  run_meta.md
```

### 输入来源：`<diaryDir>`（`loadDiary` 扫描顺序）

```
<diaryDir>/
  raw/*.md | *.txt          原始日记（可配 manifest.json）
  interviews/*.md           口述回忆（source: recall）
  chat/*.md                 导入的聊天记录（source: chat）
  diary-titles.json         可选的日记概括标题投影（只读，见 DIARY_TITLES）
  rememlife-edits.json           用户编辑（不进 output-rules）
  rememlife-personas.json        画像
  rememlife.config.json    已确认人物/关系配置
```

- 三处都是可选目录，按上表顺序读入，`evidence.file` 分别是 `raw/…`、`interviews/…`、`chat/…`；没有 `raw/` 时退回平铺目录。
- 新式笔记可带最小 YAML front matter（`---` 开头）：`key: value` 或 `key: [a, b]`；解析后从正文剥离，不参与抽取/引文核对，`date` 优先作为笔记日期。
- 口述回忆笔记格式：`interviews/YYYY-MM-DD-<slug>.md`，front matter `date / source: recall / topic / people`；正文 `# 回忆 · <topic>` + `> 日期 [· 与 人名]` + 若干 `**问：…**` / `答：…`。每题答案 ≤ 600 字，最多 5 问。
- 聊天笔记格式：`chat/YYYY-MM-DD-<slug>.md`，front matter `date / source: chat / messages / range`；正文 `# 聊天记录 · <标题>` + 每行 `YYYY-MM-DD HH:mm 说话人：内容`（无时间的行省略时间）。支持 txt（`时间 说话人` 换行内容 / `时间 说话人: 内容` / `说话人 时间` / `说话人：内容`）、csv（`time/speaker/text` 或 `CreateTime/StrTalker/StrContent` 等表头）、json（消息数组或 `{messages|data|list|records}`）。

## relationships.json

```json
{
  "schema": "rememlife/v1",
  "generated_at": "2026-12-25T12:44:25.000Z",
  "generator": "rememlife-rules/0.1.1",
  "people": [
    {
      "id": "p1",
      "name": "女朋友",
      "aliases": ["女朋友", "女友", "宝宝"],
      "relation": "partner",
      "summary": "伴侣｜提及 77 次 / 11 篇｜2026-06-04 → 2026-12-25",
      "first_seen": "2026-06-04",
      "last_seen": "2026-12-25",
      "evidence": [
        { "file": "raw/02_2026.11.08.md", "quote": "昨天和林夏吵架了" }
      ]
    }
  ],
  "edges": [
    {
      "source": "user",
      "target": "p1",
      "type": "partner",
      "dynamic": "如「…」",
      "evidence": [{ "file": "raw/01_12月25日，圣诞节.md", "quote": "…" }]
    }
  ]
}
```

- `relation` / `type` 枚举：`partner`、`family`、`friend`、`classmate`、`colleague`、`other`
- `id`：新规则人物为 `p-<24 位十六进制>`，仍兼容唯一匹配时保留的旧 `p1…`。不随展示顺序重编号。详情见 [升级说明](UPGRADE.md)。
- `source` / `target`：`"user"` 或 `people[].id`
- 每个人至少 1 条 `evidence`；没有证据的人物不出现
- `first_seen` / `last_seen`：`YYYY-MM-DD` 或 `null`
- `summary` ≤ 60 字；`dynamic` ≤ 80 字
- 额外字段（`generator` 等）允许；校验只要求上述字段存在且合法

## timeline.jsonl

每行一个 JSON 对象。**只记大事**（R3）：迁徙、里程碑、冲突/和好、关系变化、重要决定。情绪、反思、日常不再抽取，也不展示。

```json
{"id":"t-000000000000000000000001","date":"2026-11-07","date_confidence":"exact","type":"conflict","title":"和林夏吵架","summary":"因为周末安排没说清楚，后来和好了","period":"2026-11","major":true,"why":"周末安排没说清楚","people":["p1"],"evidence":[{"file":"raw/02_2026.11.08.md","quote":"昨天和林夏吵架了"}]}
```

| 字段 | 约束 | 说明 |
|---|---|---|
| `id` | 新规则 `t-<24 位十六进制>` 或旧 `t1…` | 新版本显式赋值；旧版删除/缺少该字段时按旧文件原行序兼容读取。不可据新顺序重新挂手改 |
| `date` | `YYYY-MM-DD` | 事件日期候选；在月份、范围或未知日期状况下也可能是内部排序占位，须结合 `period`、`date_confidence`、`undated`，不得当精确事实 |
| `date_confidence` | `exact` \| `approx` | 规则推定的精度，不是正确性证明 |
| `type` | `move` / `milestone` / `conflict` / `decision` / `relationship` / `other` | 大事类型。旧值 `event / emotion / reflection / routine / goal` 仍可校验（兼容旧输出），但界面一律不展示 |
| `title` | 非空，≤ 20 字（校验允许到 24） | 一眼看懂发生了什么，如「回到深圳」「转正答辩」「和女朋友冷战」 |
| `summary` | ≤ 90 字 | 一句补充；冲突为「因为…（，后来和好了）」；无补充时可与 `title` 相同 |
| `period` | `YYYY-MM` 或 `YYYY-MM..YYYY-MM` 或留空 | 不精确到日的时间段；未写日期的回顾篇为空，并在界面归入「时间未定」 |
| `major` | 布尔，默认 `true` | 是否大事；`false` 不展示 |
| `why` | 可选，≤ 80 字 | 冲突原因（一句话） |
| `undated` | 可选布尔 | 事件时间无法可靠推定（界面归入「时间未定」）；即使有日记/导入日期也可能未知 |
| `people` | 人物 id 数组，可为空 | 涉及人物 |
| `evidence` | 至少 1 条 `{file, quote}` | 溯源用；`quote` ≤ 40 字，界面不再直接贴出 |

界面 `timeline` 视图还会合并用户编辑（§ 用户编辑 `rememlife-edits.json` 的 `timeline` / `timelineNew`），以及隐藏 `emotion / reflection / routine / event / goal` 类型的旧条目。

## profile.md

- 至少 10 个 `## ` 二级小节；推荐标题：
  1. 一页速览
  2. 生活坐标与当前处境
  3. 情绪与压力：什么时候会波动
  4. 亲密关系模式
  5. 动机与需要
  6. 对事件的解释风格
  7. 自我叙事与身份
  8. 支持网络与社会资本
  9. 资源、优势与反复出现的应对方式
  10. 张力与未解决处
- 条目格式：`- 【事实|推断|待确认】结论 —「原文引文」— \`raw/xx.md\``
  - 统计类条目允许不带引文，但必须带 `（统计）` 标记
  - 生成文本里提到关键词用 `『』`，`「」` 只留给逐字引文
  - 表格行（`| … |`）不按条目校验
- 禁止：临床标签（见 `lib/lexicons.js` 的 `CLINICAL_TERMS`）与命令式措辞（`BANNED_PHRASES`）

## open_questions.md

两种编号写法都接受：

- 编号列表：`1. **问题**`（规则引擎默认）
- 带编号的二级标题：`## 01. 问题`（外部 Agent 基线使用）

建议 ≥ 8 条。每条最好附「依据 / 待确认」；若带原文引用，写成 `—「引文」— \`raw/xx.md\``，`verify` 会逐字核对（引文 ≥ 4 字，含省略号的引文跳过）。
规则引擎会列出：人物别名/关系、未确认姓名候选、近似日期、证据偏少的小节、高危表达提醒、代词指代等。

## run_meta.md

引擎版本 / 是否用模型 / 输入规模 / 耗时 / 输出字数 / 自查结果 / 已知薄弱点。

## 配置文件 `rememlife.config.json`

```json
{
  "schema": "rememlife-config/v1",
  "defaultYear": 2026,
  "minRoleMentions": 3,
  "maxNameCandidates": 12,
  "maxPerNote": 3,
  "maxTimeline": 80,
  "people": [
    { "name": "女朋友", "relation": "partner", "aliases": ["女朋友", "女友", "宝宝"], "note": "未具名" }
  ],
  "edges": [
    { "source": "林夏", "target": "周予安", "type": "friend", "dynamic": "朋友" }
  ]
}
```

- `people` 存在时**替换**自动人物列表（角色词 + 姓名候选），`edges` 引用 `name` 或 alias 或 `id`，`source` 可为 `"user"`。
- 自动检测到的姓名若未被 `people` 覆盖，会写进 `open_questions.md` 作为候选。
- `node lib/cli.js init --in <日记目录>` 会生成一份初始配置。

## 校验规则（`verify`）

| 检查 | 级别 |
|---|---|
| 五个文件中的四个（不含 `run_meta.md`）存在 | error |
| `relationships.json` 合法 JSON / `schema == rememlife/v1` | error |
| relation / type / date_confidence / timeline type 枚举合法 | error |
| 所有 evidence 的 `quote` 在对应文件（去空白后）逐字存在 | error |
| `profile.md` 二级小节 ≥ 10；每条有标签、有引文（统计条目除外） | error |
| profile 引文逐字存在 | error |
| 临床标签 / 命令式措辞 | error |
| timeline `summary` 过长、引用过长、open_questions < 8 | warning |

> 引文匹配忽略空白差异（`\s+` 折叠），其余逐字比较；带省略号 `…` 的引文跳过核对（仅 warning 逻辑不检查）。

## 用户编辑：`<diaryDir>/rememlife-edits.json`（schema `rememlife-edits/v1`）

覆盖规则引擎输出，但**不改** `output-rules/` 原件；重跑 `runLens` 不会动它。字段出现即覆盖（空串也算），未出现则沿用规则值。

```json
{
  "schema": "rememlife-edits/v1",
  "people": {
    "p5": {
      "name": "林夏",
      "relation": "partner",
      "aliases": ["夏夏"],
      "tagline": "在读研究生，讲话直接，总替别人算清楚代价",
      "tags": ["直率", "细心"],
      "impression": "每次视频都会问我今天吃了什么；我嘴硬的时候她能听出来。",
      "relationNote": "异地，约定每周至少见一次面；吵架时先冷静再说。",
      "basics": { "gender": "女", "age": "24", "birthday": "", "city": "上海", "school": "某某大学", "org": "", "metWhen": "2025.09", "metHow": "朋友介绍" },
      "events": [ { "id": "e1", "period": "2026.11", "title": "周末一起吃了顿饭", "detail": "聊到很晚" } ],
      "hidden": false,
      "updatedAt": "2026-12-25T14:30:00.000Z",
      "source": "user"
    }
  }
}
```

| 字段 | 约束 | 说明 |
|---|---|---|
| `name` | ≤ 60，非空才生效 | 显示名（改后搜索/图谱同步） |
| `relation` | `partner / family / friend / colleague / other` | 其他值忽略 |
| `aliases` | ≤ 8 个，每个 ≤ 40 | 数组或按 `、，,` 分隔的字符串 |
| `tagline` | ≤ 160 | 一句话：TA 是谁 |
| `tags` | ≤ 8 个，每个 ≤ 24 | 我对 TA 的印象标签 |
| `impression` | ≤ 1200 | 我对 TA 的印象（可换行） |
| `relationNote` | ≤ 600 | 我们之间：怎么相处、边界、习惯 |
| `basics` | 仅 `gender / age / birthday / city / school / org / metWhen / metHow`，每个 ≤ 80 | 空值不显示 |
| `events` | ≤ 40 条；`{id, period≤40, title≤120, detail≤400}`，全空的行丢弃 | 一起经历的事：时间/时段 + 一句话 |
| `hidden` | 布尔 | 预留（暂不参与渲染） |

写入入口：Web 面板编辑 → typert remote `rememlife.edit({ id, patch })` → `savePersonEdit()`（`lib/ui-data.js`）。返回 `{ ok, id, person, snapshot }`，失败 `{ ok: false, message }`。

`peopleNew` 存用户「新建人物」建出的卡片（规则引擎不认识的人物）：

```json
{ "id": "uabc123", "name": "许知远", "relation": "friend", "createdAt": "…", "updatedAt": "…", "source": "user" }
```

- `edit({ create: { name, relation } })` 写入一条并返回 `{ ok: true, id, created: true, person, snapshot }`；`name` 必填（≤ 24 字），`relation` 非法时落 `other`。
- 读取时排在规则人物之后，快照带 `createdByUser: true`；同样可被 `edit({ id, patch })` 编辑，`hidden`/`edited` 等语义与普通人物一致。

### 时间线编辑 `timeline` / 新增 `timelineNew`

```json
{
  "timeline": {
    "t12": { "title": "一次争执", "why": "周末安排", "period": "2026-12", "type": "conflict", "hidden": false, "updatedAt": "…", "source": "user" }
  },
  "timelineNew": [
    { "id": "uabc123", "title": "从深圳搬到北京", "type": "move", "period": "2026-06..2026-08", "summary": "从深圳搬到北京", "why": "", "date": "2026-06-01", "people": ["p2"], "createdAt": "…", "source": "user" }
  ]
}
```

- `timeline` 以条目显式 id 为键（新 `t-…` 与唯一匹配继承的旧 `tN`；对无 id 的旧结果按原行号兼容读取）。旧结果不是可随意删除的缓存，改动原始来源或配置可能改变身份映射；不自动猜配遗留修改。只覆盖出现的字段；`hidden: true` 从界面移除但不删原文件。
- `timelineNew` 存用户自己补记的大事（`custom: true`，界面标「自记」）；删除即 `hidden: true`。
- 时段输入会规范化：`2026.6` → `2026-06`，`2026.06~2026.08` → `2026-06..2026-08`。

## 画像：`rememlife-personas.json`（已实现，schema `rememlife-personas/v1`）

放在日记目录下（跟记忆走、可迁移/备份；不写 `output-rules/`；不进 git）。

```json
{
  "schema": "rememlife-personas/v1",
  "self": {
    "generatedAt": "2026-12-25T14:44:00.000Z",
    "updatedAt": "",
    "source": "model",
    "provider": "OpenAI 兼容模型 / GLM-4.5-Flash",
    "edited": false,
    "sections": [ { "title": "我是谁（眼下的坐标）", "body": "…" } ],
    "questions": ["值得想一想的问题…"],
    "decisions": [ { "title": "面对关系冲突", "body": "我是在坚持自己，还是在尝试理解对方？" } ],
    "extras": [ { "q": "做重要决定时，你更常靠什么？", "a": "自己先想清楚", "at": "" } ]
  },
  "people": {
    "p5": {
      "generatedAt": "…", "updatedAt": "", "source": "rule", "provider": "", "edited": false,
      "body": "TA 是个…", "howToGetAlong": "…",
      "extras": []
    }
  }
}
```

- `source`：`model`（模型生成）或 `rule`（模型不可用时的规则底稿）；`provider` 是展示用的来源（如 `OpenAI 兼容模型 / GLM-4.5-Flash`），不存密钥。
- `edited: true` 表示用户改过（`updatedAt` 记录改动时间）；此时重新生成必须带 `force: true`，否则返回 `{ needConfirm: true }` 且不覆盖。
- `self.sections` 6 节左右（标题 ≤ 30 字、正文 ≤ 700 字）；`questions` ≤ 5 条；`decisions` ≤ 4 条；`people` 只保留仍存在的人物 id，每人 `body` ≤ 800 字、`howToGetAlong` ≤ 400 字。
- `extras` 是引导提问的回答（≤ 8 条），重新生成时默认带入；`qa` 为空记录不入库。
- 写入入口：remote `personaGenerate({ target: 'self'|'person', id?, answers?, force? })`、`personaSave({ target, id?, patch })`；返回 `{ ok, source, provider, modelError?, snapshot }` 或 `{ ok, needConfirm: true, message }`。

## 口述回忆与聊天导入（remote：`recallNext` / `recallSave` / `chatImport` / `sourceArchive`）

```json
{
  "recallNext": { "topicId": "evening-study", "personName": "", "answers": [ { "q": "…", "a": "…" } ] },
  "recallNext →": { "ok": true, "done": false, "step": 0, "total": 5, "question": { "key": "room", "q": "…", "options": ["…"], "placeholder": "…", "last": false } },
  "recallSave": { "topicId": "person-memory", "personId": "p5", "personName": "林夏", "title": "", "answers": [ { "q": "…", "a": "…" } ] },
  "recallSave →": { "ok": true, "file": "interviews/2026-12-25-….md", "title": "…", "turns": 3, "suggestion": { "title": "和林夏的一次回忆", "type": "other", "people": ["p5"], "summary": "", "why": "", "period": "" }, "snapshot": {} },
  "chatImport": { "text": "…", "fileName": "聊天.txt" },
  "chatImport →": { "ok": true, "file": "chat/2026-12-01-林夏.md", "count": 3, "format": "txt", "speakers": [ { "name": "林夏", "count": 2 } ], "matchedPeople": ["林夏"], "snapshot": {} },
  "sourceArchive": { "file": "interviews/2026-12-25-….md" }
}
```

- 话题固定为「我的」：`evening-study / moved-cities / recent-fight / college-dorm / first-internship / custom`；「人物」：`person-memory / person-first-meet / person-now`（另可加 `custom`）。`personName` 会替换题目里的 `{name}`。
- 规则：一次只问 1 问；基础题 + 每题至多 1 条关键词追问；总轮数 ≤ 5（`RECALL_MAX_QUESTIONS`）；跳过的题在 `answers` 中以空串保留，仍推进且占 1 轮，但落盘时忽略；至少 1 条非空答案才成功。
- `recallSave` 写 `interviews/` 后自动重跑 `runLens` 并返回新快照；带 `personId` 且非 `custom` 时返回 `suggestion`（供界面弹「记到时间线」预填，不直接写）。
- `chatImport` 接受 `text`（浏览器读出的文本或粘贴）或 `path`（本机文件，≤ 4 MB）；写 `chat/` 后自动重跑并返回 `matchedPeople`（说话人里能对上快照人物名/别名的）。`title` 优先级：入参 > 文件名去扩展名 > 去掉「我/本人」后的前两位说话人。
- `sourceArchive` 只接受 `interviews/<file>` 或 `chat/<file>`，移动到同目录 `.trash/`（不硬删）并重跑；`raw/` 一律拒绝。
- 快照新增：`sources[]`（`{file, kind: 'recall'|'chat', title, date, people, peopleNames, turns[] | items[], count?, range?, topicId?}`，聊天 `items` 最多 120 条）、`recallTopics{home[], person[]}`、`stats.sources / interviews / chats / createdPeople`。

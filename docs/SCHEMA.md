# 输出结构（schema `diary-lens/v1`）

`diary-lens run` 与外部 Agent 的处理提示词使用同一套文件名与字段，便于 `compare` 对照。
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

## relationships.json

```json
{
  "schema": "diary-lens/v1",
  "generated_at": "2026-12-25T12:44:25.000Z",
  "generator": "diary-lens-rules/0.1.1",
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
        { "file": "raw/01_12月25日，圣诞节.md", "quote": "今天刚因为做饭的事情跟女朋友大吵了一架" }
      ]
    }
  ],
  "edges": [
    {
      "source": "user",
      "target": "p1",
      "type": "partner",
      "dynamic": "提及 77 次，覆盖 11 篇；如「…」",
      "evidence": [{ "file": "raw/01_12月25日，圣诞节.md", "quote": "…" }]
    }
  ]
}
```

- `relation` / `type` 枚举：`partner`、`family`、`friend`、`classmate`、`colleague`、`other`
- `source` / `target`：`"user"` 或 `people[].id`
- 每个人至少 1 条 `evidence`；没有证据的人物不出现
- `first_seen` / `last_seen`：`YYYY-MM-DD` 或 `null`
- `summary` ≤ 60 字；`dynamic` ≤ 80 字
- 额外字段（`generator` 等）允许；校验只要求上述字段存在且合法

## timeline.jsonl

每行一个 JSON 对象：

```json
{"date":"2026-12-25","date_confidence":"exact","type":"conflict","summary":"今天刚因为做饭的事情跟女朋友大吵了一架","people":["p1"],"evidence":[{"file":"raw/01_12月25日，圣诞节.md","quote":"今天刚因为做饭的事情跟女朋友大吵了一架"}]}
```

- `date`：`YYYY-MM-DD`
- `date_confidence`：`exact` | `approx`
- `type`：`event` | `emotion` | `conflict` | `decision` | `routine` | `reflection`
- `summary`：≤ 80 字（校验允许到 90，超出给 warning）
- `people`：人物 id 数组，可为空
- `evidence`：至少 1 条 `{file, quote}`，`quote` ≤ 40 字（校验允许到 45）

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

## 配置文件 `diary-lens.config.json`

```json
{
  "schema": "diary-lens-config/v1",
  "defaultYear": 2026,
  "minRoleMentions": 3,
  "maxNameCandidates": 12,
  "maxPerNote": 3,
  "maxTimeline": 80,
  "people": [
    { "name": "女朋友", "relation": "partner", "aliases": ["女朋友", "女友", "宝宝"], "note": "未具名" }
  ],
  "edges": [
    { "source": "女朋友", "target": "魏子欣", "type": "friend", "dynamic": "好友" }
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
| `relationships.json` 合法 JSON / `schema == diary-lens/v1` | error |
| relation / type / date_confidence / timeline type 枚举合法 | error |
| 所有 evidence 的 `quote` 在对应文件（去空白后）逐字存在 | error |
| `profile.md` 二级小节 ≥ 10；每条有标签、有引文（统计条目除外） | error |
| profile 引文逐字存在 | error |
| 临床标签 / 命令式措辞 | error |
| timeline `summary` 过长、引用过长、open_questions < 8 | warning |

> 引文匹配忽略空白差异（`\s+` 折叠），其余逐字比较；带省略号 `…` 的引文跳过核对（仅 warning 逻辑不检查）。

## 用户编辑：`<diaryDir>/lens-edits.json`（schema `diary-lens-edits/v1`）

覆盖规则引擎输出，但**不改** `output-rules/` 原件；重跑 `runLens` 不会动它。字段出现即覆盖（空串也算），未出现则沿用规则值。

```json
{
  "schema": "diary-lens-edits/v1",
  "people": {
    "p5": {
      "name": "陈彦熙",
      "relation": "friend",
      "aliases": ["陈妍希"],
      "tagline": "女友在学校新交的朋友",
      "tags": ["自来熟", "嘴硬心软"],
      "impression": "见面的次数不多，但每次都很自在。",
      "relationNote": "通过女友认识，三人一起吃过几次饭。",
      "basics": { "gender": "女", "age": "", "birthday": "", "city": "北京", "school": "清华", "org": "", "metWhen": "2025", "metHow": "女友介绍" },
      "events": [ { "id": "e1", "period": "2026.10", "title": "三个人一起吃了顿饭", "detail": "聊到很晚" } ],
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

写入入口：Web 面板编辑 → typert remote `diaryLens.edit({ id, patch })` → `savePersonEdit()`（`lib/ui-data.js`）。返回 `{ ok, id, person, snapshot }`，失败 `{ ok: false, message }`。

## 画像（规划，尚未落盘）：`lens-personas.json`

```json
{
  "schema": "diary-lens-personas/v1",
  "self": { "generatedAt": "…", "source": "model", "sections": [ { "title": "…", "body": "…" } ], "questions": ["…"] },
  "people": { "p5": { "generatedAt": "…", "source": "model", "body": "…", "howToGetAlong": "…" } }
}
```

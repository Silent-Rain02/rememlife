---
name: rememlife
description: 把个人日记（Markdown 文件夹）整理成可审阅的自我画像 profile.md、人际关系 relationships.json、事件与情绪时间线 timeline.jsonl、不确定清单 open_questions.md。离线规则抽取、零依赖、每条结论带可逐字核对的原文引文，不做心理/医学诊断。用于：用户想整理自己的日记、从日记里总结个人画像或人际关系图谱、给日记做时间线、对照不同 Agent 对同一批日记的分析，或给陪聊/记忆类应用准备只读的画像底稿。
---

# RememLife · rememlife

把一批日记 → 一份**可核对**的自我整理草稿。机器只提供结构化线索 + 原文引文，结论由本人确认。

## 何时用

- 用户提供自己的日记/随笔文件夹（`.md` / `.txt`），想得到个人画像、人物关系、时间线；
- 需要给"陪聊/建议生成"准备一份只读的个人背景底稿；
- 需要对照两份对同一批日记的分析（例如外部大模型写的 vs 规则版），检查引文是否真实、结构是否齐全。

## 不做什么（硬边界）

1. **不上传、不联网、不调用模型**：CLI 与规则引擎是纯本地规则计算，不要在云端处理用户日记。（dsh Web 面板里的「生成我的画像 / TA 的画像」是显式可选操作：只有用户点击且本机配置了模型时，才把摘要发给该模型接口；未配置时用规则草稿。）
2. **不做心理/医学诊断**：不写临床标签（抑郁症、回避型依恋等），不打分、不排名、不贴"人格类型"。
3. **每条结论必须能回到原文**：引文在 `verify` 中逐字核对；找不到原文的话一律不写。
4. **命令式建议禁止**：不写"你应该…""赶紧分手"。只给观察、原文线索和待确认项。
5. **高危表达**：只在 `open_questions.md` 记一句"建议留意，需本人确认"，不给危机干预指令、不扩写。
6. **第三方人物**：只做"文中如是说"的整理，不做人品定性。

## 快速开始

```bash
# 1) （可选）扫描日记，生成人物候选配置，人工确认 relation / aliases / edges
node lib/cli.js init --in <日记目录>

# 2) 抽取：写出 5 个文件到 <输出目录>（默认 <日记目录>/output-rules）
node lib/cli.js run --in <日记目录> --out <输出目录> [--config rememlife.config.json]

# 3) 校验：结构、枚举、逐字引文、禁用措辞
node lib/cli.js verify --in <日记目录> --out <输出目录>

# 4) 对照两份输出（例如规则版 vs 外部大模型版）
node lib/cli.js compare --a <输出A> --b <输出B> --in <日记目录> --out compare.md
```

也可以把整个目录作为技能放进支持 `SKILL.md` 的 Agent（WorkBuddy / Codex / Claude Code 等），Agent 会按本说明调用 `lib/cli.js`；在 DeepSeek Harness 中则直接用插件工具 `rememlife_run` / `rememlife_verify` / `rememlife_compare`。

## 输入约定

- `<日记目录>/raw/*.md` + 可选 `manifest.json`（`file` / `title` / `index`），或直接平铺的 `*.md`；
- 另外两类来源也会被一起读入：`<日记目录>/interviews/*.md`（dsh 面板口述回忆生成，front matter `date / source: recall / topic / people`）与 `<日记目录>/chat/*.md`（dsh 面板导入的聊天记录，`source: chat`，每行 `时间 说话人：内容`）；可带最小 YAML front matter（`key: value` 或 `key: [a, b]`），解析后剥离、不参与抽取与引文核对；
- 文件名或首行带日期最好：`2026.12.25`、`2026年6月6日`、`20260720`、`12月25日`（年份取全批最大年份或配置 `defaultYear`）；
- 没有日期的篇目会沿用相邻篇日期，并在 `open_questions.md` 中要求确认；
- 日记只读，工具不会改动原始文件。

## 输出（写到 `--out` 目录）

| 文件 | 内容 |
|---|---|
| `profile.md` | 10 节自我整理草稿，每条 `【事实/推断/待确认】` + 「原文引文」 + 出处文件；第 4/5/6/7/10 节是理论透镜下的**推断**（依恋理论 / 自我决定论 / ABC 认知评价 / 叙事同一性 / 社会支持网络），全部标 `【推断】`，须本人确认 |
| `relationships.json` | `schema: rememlife/v1`：`people[]`（id/name/aliases/relation/summary/first_seen/last_seen/evidence）+ `edges[]`（user→人物、人物↔人物；type ∈ partner/family/friend/classmate/colleague/other） |
| `timeline.jsonl` | 只记大事：type ∈ move / milestone / conflict / decision / relationship / other，字段 title / summary / period(YYYY-MM 或 YYYY-MM..YYYY-MM) / why / major / people / evidence（旧 event/emotion/reflection/routine/goal 数据仍可校验但不抽出、不展示） |
| `open_questions.md` | 不确定与待确认清单（人物指代、姓名候选、近似日期、证据不足的小节、高危表达提醒等） |
| `run_meta.md` | 引擎版本、输入规模、耗时、输出统计、自查结果、已知薄弱点 |

字段与枚举定义见 `docs/SCHEMA.md`。在 dsh Web 面板里还有可编辑层（`rememlife-edits.json`：人物卡片 / 时间线改与自记 / 新建人物 `peopleNew`）、画像层（`rememlife-personas.json`：我的画像、他者画像）以及回忆与聊天来源（`interviews/`、`chat/`，可在「回忆」页回看、记到时间线或撤到 `.trash/`），重跑规则不会覆盖 edits 与 personas；`verify` 只核对规则输出。

## 确认人物（提高质量的关键一步）

`init` 会给出人物候选配置（`people[]` / `edges[]`）。确认后写入 `rememlife.config.json`：

```json
{
  "schema": "rememlife-config/v1",
  "defaultYear": 2026,
  "people": [
    { "name": "女朋友", "relation": "partner", "aliases": ["女朋友", "女友", "宝宝"] },
    { "name": "周予安", "relation": "friend", "aliases": ["周予安"] }
  ],
  "edges": [
    { "source": "林夏", "target": "周予安", "type": "friend", "dynamic": "一起打球的朋友" }
  ]
}
```

不配也能跑（全自动候选），但会自动识别的人名/角色词可能误报漏报，`open_questions.md` 会逐条列出。**别把自动候选当事实直接引用。**

## 工作流建议（给 Agent）

1. 先只读扫描：`ls` 日记目录、`manifest.json`，确认文件数量和日期范围；
2. `run`（不带配置）→ 阅读 `open_questions.md` 和人物候选，向用户确认 1–3 个关键问题（谁是伴侣、谁是谁的什么人、哪些姓名候选），不要一次抛十几个问题；
3. 写出 `rememlife.config.json` 后重跑 `run --config`；
4. `verify` 必须通过（0 error）；把 `profile.md` 中你读起来觉得值得展开的地方标出来，但**不要替用户下结论**；
5. 若要和别的 Agent 的输出对照：`compare` 生成差异报告，重点看人物匹配/关系一致性/引文是否真实。

## 常见坑

- 日记里 `「」` 用于引文，生成文本里的关键词用 `『』`，`verify` 只把 `「」` 当作原文引文核对；
- 引文长度 6–40 字，逐字来自原文（允许跨标点但不要改写）；
- 规则引擎对反讽、省略、跨篇回忆顺序无能为力——这些写在 `run_meta.md` 的已知薄弱点里，不要假装覆盖了；
- 不要在公开仓库、issue、commit 里粘贴真实日记或输出；
- `demo/` 里是虚构的合成日记，可用 `npm test` 做回归。

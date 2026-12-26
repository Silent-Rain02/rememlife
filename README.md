<div align="center">

# RememLife

**Reconstruct Your Life**

把散落的日记、聊天记录和口述回忆，重建成一部**可编辑**、能对话的个人生活档案——人物卡片、关系图谱、只记大事的时间线，还有一份属于你自己的画像。

[![License](https://img.shields.io/badge/License-MIT-6366f1.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/Tests-30%20%2F%2030-10b981.svg)](#快速演示)
[![Node](https://img.shields.io/badge/Node-%E2%89%A520-3b82f6.svg)](package.json)
[![dsh plugin](https://img.shields.io/badge/DeepSeek%20Harness-%E6%8F%92%E4%BB%B6-f43f5e.svg)](#1-deepseek-harness首推)

[它重建的四件事](#它重建的四件事) · [三种入口](#三种入口) · [界面](#界面) · [安装](#安装) · [先有尺子](#先有尺子再谈生成) · [CLI](#3-纯-cli) · [数据格式](docs/SCHEMA.md)

</div>

---

## Reconstruct Your Life

我们记得的从来不是一整本日记，而是几个画面、几个人、几件真正改变过方向的事。

RememLife（**remember + life**）做的事很简单：把你已经写下的（日记文件）、已经聊过的（微信 / QQ 等聊天记录）、和随口想起来的（一次只问一个问题的口述向导），收进同一个地方，重建成四个你会真的去翻的东西——

| | 它是什么 | 长什么样 |
|---|---|---|
| **人** | 每段重要关系一张卡片：TA 是谁、我对 TA 的印象、怎么认识、一起经历过什么；点开是人物抽屉 | 人物页、图谱、抽屉 |
| **事** | 只记大事：迁徙、里程碑、吵架（带一句原因）、重要决定；不出现情绪、反思与日常 | 时间线 |
| **线** | 搬过的城市、换过的阶段、和谁在什么时候并肩；以「我」为中心的关系图谱 | 图谱 |
| **我** | 属于你自己的画像：一段可读的自我叙述、几个值得想一想的问题、做决定时可以对照的几条 | 画像页 |

它不是把原文机械地摘录一遍。**每条结论都带原文引文**，但卡片、画像、时间线都可以由你改写；你不认的，以你为准。也不做临床诊断、不给任何人打分、不写「你应该……」——它是自我整理的工具，不是评估工具。

<p align="center"><img src="docs/screenshots/memories.png" alt="RememLife · 回忆页" width="760"></p>

## 它重建的四件事

- **人物卡片**：只放真正有意义的内容——关系、一句话概括、我对 TA 的印象（标签 + 2–4 句）、基本信息、我们之间、一起经历的事。不展示「提及次数 / 覆盖篇数 / 活跃期 / 关系链」这类统计噪音；原文折叠在「出处」里。
- **人物抽屉**：从卡片或图谱点开：TA 的画像（可选生成）、一起经历的事、关于 TA 的回忆；也能顺手「补一段回忆」。
- **关系图谱**：以「我」为中心的力导向图；拖动任一节点，周围节点隔着力导向弹簧弹性跟随，松手后回弹稳定；点节点看详情，滚轮缩放、按关系类别显隐。
- **时间线**：只记大事（`move / milestone / conflict / decision / relationship / other`）；时间可以是「2026-06」也可以是「2026.06..2026.08」；每条可编辑、可隐藏，也能自己「记一件大事」。
- **我的画像**：模型生成 6 节可读叙述 + 3–5 个值得想一想的问题 + 3–4 条做决定时可对照的几条；也可以手写，也可以完全离线走规则底稿。
- **待确认**：规则引擎拿不准的地方（人物指代、近似日期、证据不足的小节）全部留在这里，由你标「已确认 / 忽略」。

## 三种入口

记忆不只从日记里长出来，所以有三种输入方式，落盘后统一参与抽取：

| 写过的 | 聊过的 | 想起来的 |
|---|---|---|
| 把日记 Markdown 放进 `raw/`；日期从 front matter、文件名或标题读取 | 在「回忆」页导入 txt / csv / json 聊天记录，自动认出已有人物 | 点「回忆一下」，从高中晚自习、搬过的城市、最近一次吵架等话题开始，一次只问一个问题，最多 5 问 |

**口述向导**（`interviews/`）：选题 → 一次一问 → 每题可选预设 chips 或自己写 → 每题最多一句关键词追问 → 可随时「先到这里」。写完后可一键把它「记到时间线」，时间线会按问答内容预填草稿，可改可撤。

**聊天导入**（`chat/`）：支持微信 / QQ 风格 txt（`时间 说话人`、`时间 说话人: 内容`、`说话人 时间`）、带表头的 csv（`time/speaker/text`、`CreateTime/StrTalker/StrContent` 等）和消息数组 json。只在浏览器本机解析，不联网上传；撤掉时会移到 `.trash/`，不硬删。

**新建人物**：人物页「新建人物」只填姓名和关系；建完可以直接进入「和 TA 的一件小事」向导，把一段回忆记在 TA 名下。

## 界面

DeepSeek Harness 网页 / 桌面端左下角点 **RememLife**，打开全屏覆盖层，六个标签页共用同一份数据：

| 标签页 | 内容 |
|---|---|
| 人物 | 可编辑卡片 + 新建人物；点卡片进抽屉 |
| 关系图谱 | 力导向图，点节点看详情 |
| 时间线 | 只记大事，按月分组，可按类型筛选 / 搜索 / 正倒序，可编辑或自记 |
| 回忆 | 口述回忆与聊天记录，按时间倒序；可记到时间线、撤掉、展开长聊天 |
| 画像 | 我的画像：生成 / 改一改 / 手写；下方折叠 10 节规则底稿 |
| 待确认 | 规则引擎的待处理项，标已确认 / 忽略 |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/recall-wizard.png" alt="口述回忆：一次只问一个问题"></td>
    <td width="50%"><img src="docs/screenshots/timeline.png" alt="时间线：只记大事"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/drawer.png" alt="人物抽屉：TA 的画像与关于 TA 的回忆"></td>
    <td><img src="docs/screenshots/chat-import.png" alt="导入聊天记录"></td>
  </tr>
</table>

> 截图裁自演示库（人物均为虚构：林夏、周予安、许知远、妈妈、爸爸、导师），不含真实日记。

## 先有尺子，再谈生成

- **规则 + 引文**：SVO 抽取全部来自规则词表（情绪 / 冲突 / 决策 / 反思 / 依恋 / SDT / ABC / 支持类型等），每条结论后面都带「引文」与出处文件；`verify` 会把引文拿回原文逐字匹配。
- **三类陈述分开**：事实（原文直述 / 统计）、推断（理论透镜下的模式，标注了透镜名）、待确认（`open_questions.md`）。
- **红线圈进校验**：禁临床标签、禁命令式措辞（「你应该…」）；发现高危表达只留一句「建议留意，需本人确认」。
- **编辑层独立**：你的改写存在 `<日记目录>/rememlife-edits.json` 和 `rememlife-personas.json`，重跑规则不覆盖；人物新建写成 `peopleNew`。
- **模型是可选项**：画像可以走模型（OpenAI 兼容接口，如免费云端 `GLM-4.5-Flash`；或 `{"mode":"dsh"}` 用 dsh 里配置的默认模型），也可以完全离线走规则底稿；模型不可用会自动回退并标出来。
- **隐私是本机优先**：日记只读；回忆与聊天只写进你自己的日记目录；不联网上传（只有你主动点「生成画像」且配置了模型时，才把摘要发送给该模型接口）。

## 它不是什么

- 不是心理评估或诊断工具，不贴临床标签、不打分；
- 不是聊天机器人，不主动给人生建议；
- 不是全自动的「记忆黑盒」——规则拿不准的地方会明确列在「待确认」，等你改；
- 不是要把你的日记交给云端——默认全程离线，模型只在生成画像时按需调用。

## 安装

### 1) DeepSeek Harness（首推）

需要 dsh `0.3.0-rc.4` 及以上（建议 Node ≥ 22）。

```bash
# 1) 先把仓库放到本地
git clone https://github.com/Silent-Rain02/rememlife.git

# 2) 链接到 dsh 的 web profile
dsh plugin --profile web add link:"/绝对路径/rememlife"
```

装好后重启 `dsh --profile web`，会话里即可用三个工具：

- `rememlife_run`：`diary_dir` / `out_dir`（默认 `<diary_dir>/output-rules`）/ `config`（可选）
- `rememlife_verify`：`out_dir` / `diary_dir`
- `rememlife_compare`：`a_dir` / `b_dir` / `diary_dir`（可选）

> 若 dsh 提示插件版本范围不兼容，按提示执行 `dsh plugin allow-version ... --accept-risk`（本插件依赖 `@deepseek-ai/dsh-tools >= 0.3.0-rc.4`）。

首次打开面板时填写日记目录即可（默认配置 `rememlife.config.json`、输出 `output-rules/`）。状态与模型配置保存在 `$DSH_HOME/rememlife/`（`state.json`、`llm.json`、`reviews.json`）。支持直达某个标签：`#rememlife/graph`、`#rememlife/timeline`、`#rememlife/memories`、`#rememlife/profile`、`#rememlife/review`，以及直达某个人物 `#rememlife/people/p5`（加 `/edit` 进入编辑）。

**画像用的模型**（可选）：优先读 `$DSH_HOME/rememlife/llm.json`：

```json
{"baseUrl":"https://…/v1","apiKey":"…","model":"GLM-4.5-Flash","thinking":"off"}
```

写成 `{"mode":"dsh"}` 或删除该文件时改用 dsh 默认模型；都不可用则回退规则底稿。提示词、问题与红线见 [`docs/PERSONA_PROMPTS.md`](docs/PERSONA_PROMPTS.md)。

### 2) 其他 Agent（WorkBuddy / Claude Code / Codex 等）

把本仓库目录链接到 Agent 的技能目录（目录里有 `SKILL.md` 即会被识别）：

```bash
ln -s /path/to/rememlife ~/.workbuddy/skills/rememlife   # 或直接复制目录
```

也可以不用技能机制，直接让 Agent 跑 CLI。

### 3) 纯 CLI

无需安装依赖，`node >= 20` 即可：

```bash
node lib/cli.js init    --in <日记目录>                 # 生成人物候选配置
node lib/cli.js run     --in <日记目录> --out <输出目录> [--config rememlife.config.json]
node lib/cli.js verify  --in <日记目录> --out <输出目录>
node lib/cli.js compare --a <输出A> --b <输出B> --in <日记目录> --out compare.md
```

### 快速演示

仓库自带 4 篇**虚构**日记 `demo/`，可直接跑：

```bash
npm run demo          # → demo/output-rules/
npm run verify:demo   # 引文逐字核对
npm test              # 30 个测试，全部离线（模型调用用假 caller，不发网络请求）
```

## 输出示例

`profile.md`：

```md
## 4. 亲密关系模式

- 【事实】伴侣相关表述（林夏）：提及 5 次，覆盖 3 篇（统计）
- 【推断】亲密关系叙述中『寻求亲近/陪伴』类表述最多（3 条）；透镜：依恋理论，只作模式描述，不贴临床标签 —「她说下周要来看我，我嘴上说路太远别折腾」— `raw/01_2026.12.20｜冬至.md`
```

`timeline.jsonl` 一行：

```json
{"date":"2026-11-08","date_confidence":"exact","type":"conflict","title":"和林夏吵架","summary":"因为周末安排没说清楚，后来和好了","period":"2026-11","major":true,"why":"周末安排没说清楚","people":["p1"],"evidence":[{"file":"raw/02_2026.11.08.md","quote":"昨天和林夏吵架了"}]}
```

输出文件：

| 文件 | 说明 |
|---|---|
| `profile.md` | 10 节自我整理草稿：一页速览 / 生活坐标 / 情绪与压力 / 亲密关系模式 / 动机与需要 / 解释风格 / 自我叙事 / 支持网络 / 资源与应对 / 张力与未解决处 |
| `relationships.json` | `schema: rememlife/v1`：人物列表 + 关系边（我→人物、人物↔人物），枚举 `partner / family / friend / classmate / colleague / other` |
| `timeline.jsonl` | 只记大事；枚举 `move / milestone / conflict / decision / relationship / other`；字段 `title / summary / period / why / major / people / evidence` |
| `open_questions.md` | 不确定与待确认清单 |
| `run_meta.md` | 运行记录：引擎版本、输入规模、耗时、自查结果 |

完整字段与编辑层契约见 [`docs/SCHEMA.md`](docs/SCHEMA.md)；理论透镜词表见 [`docs/LENSES.md`](docs/LENSES.md)；产品概念与文案见 [`docs/VISION.md`](docs/VISION.md)。

## 目录

```
rememlife/
├── SKILL.md              # 通用 Agent 技能说明（WorkBuddy / Claude Code / Codex 等）
├── README.md             # 本页
├── package.json          # dsh 插件元数据 + CLI bin
├── cordis.patch.yml      # dsh 0.3.x bundle patch
├── lib/
│   ├── core.js           # 离线引擎：加载 / 人物 / 时间线 / 画像 / 校验 / 对照
│   ├── lexicons.js       # 中文词表与理论透镜词集
│   ├── ui-data.js        # host 数据层：快照、编辑、画像、remote 服务
│   ├── personas.js       # 画像：读写、规则底稿、提示词、红线检查
│   ├── recall.js         # 口述回忆：固定话题 + 关键词追问、写 interviews/、移到 .trash
│   ├── chat.js           # 聊天记录：txt / csv / json 解析、写 chat/
│   ├── llm.js            # 模型通道：OpenAI 兼容（llm.json）或 dsh 默认模型
│   ├── client.js         # Web 面板（ModuleLoader 单文件 React）
│   ├── cli.js            # node lib/cli.js init|run|verify|compare
│   └── index.js          # dsh 插件入口：3 个工具 + remote
├── docs/
│   ├── SCHEMA.md         # 输出 schema（rememlife/v1）、编辑层与画像契约
│   ├── LENSES.md         # 理论透镜与规则词表说明
│   │   ├── PERSONA_PROMPTS.md # 画像提示词、补充问题与红线
│   ├── VISION.md         # Reconstruct Your Life 概念与文案
│   └── screenshots/      # README 配图（虚构 demo 库截取）
├── demo/                 # 虚构合成日记（4 篇）+ 配置，供演示与测试
└── test/                 # node --test（core / edits / personas / recall / chat / plugin）
```

## 隐私与边界

- 日记是高度敏感的个人资料：规则抽取**只读**原始日记，输出写到由你指定的位置；口述回忆与导入的聊天记录只写在你自己的日记目录（`interviews/`、`chat/`），聊天文本只在浏览器与本地 host 之间传递、不联网上传；请勿把真实日记、回忆或输出提交到公开仓库 / issue。
- 本工具是「自我整理」的机器草稿，不是心理评估，不含诊断、评分或人生建议；发现高危表达时只写一句「建议留意，需本人确认」。
- MIT License。

<div align="center">

**RememLife** · remember + life · Reconstruct Your Life

</div>

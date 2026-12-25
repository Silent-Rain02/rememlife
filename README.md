# dsh-diary-lens

> **Reconstruct Your Life**：把散落的日记、聊天和口述回忆，重建成一部**可编辑**、能对话的个人生活档案——人物卡片、关系图谱、只记大事的时间线、属于你自己的画像。
> 介绍页（可直接开 GitHub Pages）：[`docs/index.html`](docs/index.html) ｜ 概念与文案：[`docs/VISION.md`](docs/VISION.md) ｜ 开发约定与后续路线：[`AGENTS.md`](AGENTS.md)。
> 第一入口是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（dsh）插件，同时也可作为通用 Agent Skill 或任意 shell 里的 CLI 使用。当前离线规则版是这条路的底稿：零依赖、不调用模型；每条结论都带原文引文，可用内置 `verify` 逐字核对。

## 它做什么

输入一批日记，输出五个文件：

| 文件 | 说明 |
|---|---|
| `profile.md` | 10 节自我整理草稿：一页速览 / 生活坐标 / 情绪与压力 / 亲密关系模式 / 动机与需要 / 解释风格 / 自我叙事 / 支持网络 / 资源与应对 / 张力与未解决处。每条 `【事实/推断/待确认】` + 「原文引文」 + 出处文件 |
| `relationships.json` | `schema: diary-lens/v1`：人物列表 + 关系边（用户→人物、人物↔人物），关系枚举 `partner / family / friend / classmate / colleague / other` |
| `timeline.jsonl` | 只记大事的时间线：枚举 `move / milestone / conflict / decision / relationship / other`；字段 `title`（≤20 字）、`summary`、`period`（`YYYY-MM` 或 `YYYY-MM..YYYY-MM`）、`why`（冲突原因）、`major`、`people`；不抽取情绪/反思/日常 |
| `open_questions.md` | 不确定与待确认清单（人物指代、姓名候选、近似日期、证据不足的小节、高危表达提醒） |
| `run_meta.md` | 运行记录：引擎版本、输入规模、耗时、自查结果、已知薄弱点 |

**它不做什么**：不上传日记（文本只留在本机；只有点「生成画像」且本机配置了模型时，才把摘要发给该模型接口）；不做心理/医学诊断、不给任何人打分或贴临床标签；不写命令式建议（"你应该…"）。规则命中只是候选，结论由本人确认。

### 画像（`lens-personas.json`，可选模型）

- **我的画像**：在「画像」页点「生成我的画像」→ 每次一个问题（共 3 个轻量问题，可跳过、可自己写）→ 生成 6 节可读叙述 + 3–5 个「值得想一想的问题」+ 3–4 条「做决定时可以对照的几条」；点「改一改」可随时重写，重跑规则不丢。也可以「手写一份」不用模型。
- **TA 的画像**：在人物卡片 / 抽屉 / 图谱详情里点「生成 TA 的画像」，可选生成一段「TA 是什么样的人 + 怎么相处」，显示在卡片、抽屉里；同样可编辑、可重新生成。
- **用什么模型**：优先读 `$DSH_HOME/diary-lens/llm.json`（OpenAI 兼容接口，如免费云端 `GLM-4.5-Flash`，`{"baseUrl":"…/v1","apiKey":"…","model":"GLM-4.5-Flash","thinking":"off"}`）；写成 `{"mode":"dsh"}` 或删除该文件时，改用 dsh 里配置的默认模型；都不可用则回退规则草稿（`source: "rule"`，来源徽标会标出来）。
- 重新生成会覆盖旧版本，除非你先手动改过（`edited: true`）——这时会先让你确认。提示词、红线与固定问题见 [`docs/PERSONA_PROMPTS.md`](docs/PERSONA_PROMPTS.md)。

### 回忆与聊天记录（`interviews/` 与 `chat/`，三种输入方式）

除日记之外，记忆还可以从另外两个入口长出来，落盘后和日记一起参与抽取（不整体重跑也不丢）：

- **口述回忆（引导提问）**：三个入口——顶部「回忆一下」/ 「回忆」页（选话题：高中晚自习、搬过的城市、最近一次吵架、本科宿舍、第一份实习、自己写一个）；人物抽屉「补一段回忆」；人物页「新建人物」→ 写姓名与关系 → 顺手记一件 TA 的小事。规则是**一次只问一个问题**、最多 5 问、每题都可跳过、可中途「先到这里」结束；固定话题 + 关键词追问，离线可用。存档为 `interviews/YYYY-MM-DD-<topic>.md`（front matter：`date` / `source: recall` / `topic` / `people`）；从人物发起的回忆存完后会弹出一条可改可撤的「记到时间线」建议。
- **历史聊天记录**：在「回忆」页点「导入聊天记录」，支持微信 / QQ 风格 txt（`时间 说话人` + 内容、`时间 说话人: 内容`、`说话人 时间`）、带表头的 csv（`time/speaker/text`、`CreateTime/StrTalker/StrContent` 等）以及消息数组 json。只在浏览器本机读取文本并交给本地 host，归一成带时间、说话人、内容的对话，写成 `chat/YYYY-MM-DD-<title>.md`（`source: chat`、`messages`、`range`），并报告匹配到的已有人物。
- 「回忆」页列出所有回忆与聊天来源，可展开长聊天、点人物打开抽屉、对回忆「记到时间线」；点「撤掉」会把文件移到 `interviews/.trash/` 或 `chat/.trash/`（不硬删），随后重新扫描。

## 安装

### 1) DeepSeek Harness（首推）

需要 dsh `0.3.0-rc.4` 及以上（`node --version` 建议 ≥ 22）。

```bash
# 本地源码链接（开发 / 未发布时）
dsh plugin --profile web add link:"/绝对路径/dsh-diary-lens"

# 发布到 npm 或 GitHub 之后（把 dsh-diary-lens 换成实际包名 / git 地址）
dsh plugin --profile web add dsh-diary-lens
```

装好后重启 `dsh web --profile web`，会话里即可用三个工具：

- `diary_lens_run`：`diary_dir` / `out_dir`（默认 `<diary_dir>/output-rules`）/ `config`（可选）
- `diary_lens_verify`：`out_dir` / `diary_dir`
- `diary_lens_compare`：`a_dir` / `b_dir` / `diary_dir`（可选）

> dsh 的插件默认可能限制版本范围；若提示不兼容，按 dsh 的提示使用 `dsh plugin allow-version ... --accept-risk`（本插件依赖 `@deepseek-ai/dsh-tools >= 0.3.0-rc.4`）。

#### Web 面板（dsh 0.3.x）

重启 `dsh --profile web` 后在网页或桌面端左下角点 **日记透镜**（`sidebar.footer.action` 入口），会打开一个全屏覆盖层（`shell.overlay`）：

| 标签页 | 内容 |
|---|---|
| 人物 | 每个角色一张**可编辑**卡片，只放真正有意义的东西：关系、一句话（TA 是谁）、我对 TA 的印象（标签 + 2–4 句）、基本信息（性别/年龄/学校/城市/认识于/怎么认识…）、我们之间、一起经历的事（一句话事件）；不展示提及次数、覆盖篇数、活跃期、关系链与原文堆砌；原文折叠在「出处」里 |
| 关系图谱 | 以「我」为中心的力导向图；可拖拽节点、滚轮缩放、按关系类别显隐；点节点看详情 |
| 时间线 | 只记大事：迁徙（深圳→北京→河北）、里程碑（转正答辩/论文中稿/转正/奖学金/结束实习）、吵架与和好（带一句原因）、关系变化、重要决定；按月分组，可按类型筛选/搜索/正倒序；每条可点铅笔编辑，或点「记一件大事」补记一条（时间可写单个年月或 `2026.06..2026.08` 时段，可关联人物） |
| 回忆 | 口述回忆与导入的聊天记录：按时间倒序列出，回忆显示「问 / 答」，聊天按时间 + 说话人逐条显示（默认 10 条，可展开）；可「记到时间线」「撤掉」；顶部可「回忆一下」「导入聊天记录」 |
| 画像 | 「我的画像」：可读的自我叙述（模型或规则草稿）、值得想一想的问题、做决定时可以对照的几条，可生成 / 改一改 / 手写；下方折叠保留 10 节规则底稿（带原文出处） |
| 待确认 | 规则引擎的待处理项，可点「已确认 / 忽略」；标记只写入 `$DSH_HOME/diary-lens/reviews.json`，不改日记与配置 |

首次使用在面板里填写日记目录即可（默认配置 `diary-lens.config.json`、输出 `output-rules/` 与目录内一致）；状态保存在 `$DSH_HOME/diary-lens/state.json`。也支持直达某个标签：`#diary-lens/graph`、`#diary-lens/timeline`、`#diary-lens/memories`、`#diary-lens/profile`、`#diary-lens/review`，以及直达某个人物 `#diary-lens/people/p5`（加 `/edit` 直接进入编辑）。

**编辑怎么存**：卡片右上角铅笔、人物抽屉、图谱右侧面板都能进入编辑（姓名 / 关系 / 一句话 / 印象标签 / 印象 / 我们之间 / 基本信息 / 一起经历的事）；时间线每条可编辑或隐藏，也能新增自己的大事（标题 / 类型 / 时段 / 原因 / 人物）；「新建人物」写入 `peopleNew`。改写保存在 `<日记目录>/lens-edits.json`（`people` / `timeline` / `timelineNew` / `peopleNew`）；画像与补充回答保存在 `<日记目录>/lens-personas.json`；口述回忆与聊天记录分别保存在 `<日记目录>/interviews/` 与 `chat/`。这些文件都跟记忆一起迁移；重新运行规则抽取不会覆盖前两者。`lens-edits.json` 里出现的字段覆盖规则输出，未出现的沿用规则值。

面板通过 host 侧 typert remote `diaryLens`（`get / run / configure / review / edit / timelineEdit / personaGenerate / personaSave / recallNext / recallSave / chatImport / sourceArchive`）读取与写回数据，复用了 `lib/ui-data.js` 的纯 Node 数据层，同一份输出也可被 CLI / 其他 Agent 复用。

### 2) 其他 Agent（Claude Code / WorkBuddy / Codex 等）

把本仓库目录链接到 Agent 的技能目录（目录里有 `SKILL.md` 即会被识别）：

```bash
# WorkBuddy / Claude Code 用户级技能目录示例
ln -s /path/to/dsh-diary-lens ~/.workbuddy/skills/dsh-diary-lens   # 或直接复制目录
```

也可以完全不用技能机制，直接让 Agent 跑 CLI：

```bash
node lib/cli.js run --in <日记目录> --out <输出目录>
```

### 3) 纯 CLI

不需要安装依赖，`node >= 20` 即可：

```bash
node lib/cli.js init    --in <日记目录>                 # 生成人物候选配置
node lib/cli.js run     --in <日记目录> --out <输出目录> [--config diary-lens.config.json]
node lib/cli.js verify  --in <日记目录> --out <输出目录>
node lib/cli.js compare --a <输出A> --b <输出B> --in <日记目录> --out compare.md
```

## 快速演示（合成日记，不含真实数据）

仓库自带 4 篇**虚构**日记 `demo/`，可直接跑：

```bash
npm run demo          # → demo/output-rules/
npm run verify:demo   # 校验（引文逐字核对）
npm test              # 30 个测试，全部离线（模型调用用假 caller，不发网络请求）
```

## 输出示例（节选）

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

## 设计要点

- **规则 + 引文，而非生成**：SVO 抽取全部来自规则词表（情绪/冲突/决策/反思/依恋/SDT/ABC/支持类型等），每条 `- 【事实/推断】… —「引文」— 文件`；`verify` 会把每条引文拿回原文做逐字匹配，并拦截临床标签与命令式措辞。
- **三类陈述分开**：事实（原文直述/统计）、推断（理论透镜下的模式，标注了透镜名）、待确认（`open_questions.md`）。
- **人物识别保守**：常见角色词（≥3 次）+ 姓氏候选（≥3 次且 ≥4 次社交语境命中，过滤常见词）；最终以 `diary-lens.config.json` 人工确认的结果为准，未纳入的候选写进 `open_questions.md`。
- **理论透镜**：依恋理论（亲密关系模式）、自我决定论（自主/胜任/联结）、ABC 认知评价（解释风格）、叙事同一性（自我叙事）、社会支持与强弱关系（支持网络）。只作为"检索与表述框架"，不做诊断、不贴标签。
- **日期解析**：`2026.12.25` / `2026年6月6日` / `20260720` / `12月25日` / 仅月份 → `exact` 或 `approx`；无日期沿用相邻篇并标记 `inferred`。
- **对照模式**：`compare` 用来比较规则版和外部大模型版（人物匹配、关系一致性、时间线类型分布、profile 分节覆盖、引文完整性），便于判断外部 Agent 哪部分值得采纳、哪部分引文不实。

## 目录

```
dsh-diary-lens/
├── SKILL.md              # 通用 Agent 技能说明（WorkBuddy / Claude Code / Codex 等）
├── README.md
├── package.json          # dsh 插件元数据 + CLI bin
├── cordis.patch.yml      # dsh 0.3.x bundle patch
├── lib/
│   ├── core.js           # 纯离线引擎：加载/人物/时间线/画像/校验/对照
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
│   ├── index.html        # 介绍页（Reconstruct Your Life，单文件，可直接开 Pages）
│   ├── screenshots/      # 介绍页用图（虚构 demo 库截取，已裁去窗口边框）
│   ├── SCHEMA.md         # 输出 schema（diary-lens/v1）与枚举
│   ├── LENSES.md         # 理论透镜与规则词表说明
│   ├── PERSONA_PROMPTS.md # 画像提示词、补充问题与红线
│   └── VISION.md         # Reconstruct Your Life 概念与介绍页文案
├── demo/                 # 虚构合成日记（4 篇）+ 配置，供演示与测试
└── test/                 # node --test（core / edits / personas / recall / chat / plugin）
```

## 隐私与边界

- 日记是高度敏感的个人资料：规则抽取**只读**原始日记，输出写到由你指定的位置；口述回忆与导入的聊天记录只写在你自己的日记目录（`interviews/`、`chat/`），聊天文本只在浏览器与本地 host 之间传递、不联网上传；请勿把真实日记、回忆或输出提交到公开仓库 / issue。
- 本工具是"自我整理"的机器草稿，不是心理评估，不含诊断、评分或人生建议；发现高危表达时只写一句"建议留意，需本人确认"。
- MIT License。

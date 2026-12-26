# AGENTS.md · dsh-rememlife 开发指引

> 给任何接手这个仓库的会话（人或 AI）。**先读完这一页，再动手。**
> 最后更新：2026-12-26 00:55 ｜ 版本 0.3.0（已改名 RememLife；最新提交见 git log）

---

## 0. 定位：Reconstruct Your Life

**把散落的日记、聊天和口述回忆，重建成一部可编辑、可生长的个人生活档案；让人在数字回忆里挖掘、解构、思考，重新认识过去，也更从容地对待现在的生活。**

一句话给用户：**过去的日子正在变模糊；在 personal agent 时代，帮你把回忆留下来、连起来、想明白。**

- 它不是「引文检索器」或「离线统计工具」——0.1.x 的规则抽取只是底稿。它是用户自己的**外置记忆**：可以改、可以补、可以追问、可以删。
- 价值不在「引文对得准」，而在**回忆被重新组织、被看见、被想清楚**。
- 面向个人 agent 时代：agent 帮人记住并整理，**人保留最终解释权**。

对外介绍页就是 [`README.md`](README.md)（GitHub 渲染），概念底稿与文案在 [`docs/VISION.md`](docs/VISION.md)。

---

## 1. 仓库与边界

| 东西 | 在哪 | 进 git？ |
|---|---|---|
| dsh 插件（host + web client）、CLI、SKILL.md、docs、demo | 本仓库 `dsh-plugins/dsh-rememlife/` | ✅ 是 |
| 真实日记、配置、输出、金标准问答、截图 | `C:/Users/29245/WorkBuddy/DSH-Memory/40_日记/` | ❌ 否（隐私） |
| 运行时状态（目录、待确认标记、用户编辑、偏好） | `$DSH_HOME/rememlife/`（本机 `~/.dsh/rememlife/`） | ❌ 否 |

- **一个标准仓库**：dsh 插件 + CLI + Agent Skill 全在这里，单一 package、单一版本号，别拆子包。
- GitHub：`https://github.com/Silent-Rain02/rememlife`（public，main 分支；2026-12-26 首次推送）。
- 另外两个插件 `dsh-agent-cockpit`、`dsh-memory-vault` 由并行 agent 开发，不在本仓库，**不要动**。
- 真实数据：18 篇日记 / 54,753 字。仓库里只有 `demo/` 的 4 篇虚构日记，**不要**把真实日记片段写进仓库、测试或提交信息。

### 1.1 数据流

```
raw/*.md（日记）──┐
interviews/*.md ─┼─→ loadDiary ─→ 规则引擎 core.js ─→ outDir/{profile.md, relationships.json, timeline.jsonl, open_questions.md}
chat/*.md ───────┘                                       │
（聊天/口述写入后自动重跑）                                  ├─→ ui-data.buildSnapshot()（合并 edits / personas / sources）
rememlife-edits.json（用户编辑，含 people / timeline / peopleNew）─┤          │
rememlife-personas.json（画像）────────────────────────────────┘          ▼
                                                    client.js（侧栏「RememLife」→ shell.overlay 六个标签页：人物/图谱/时间线/回忆/画像/待确认）
lib/index.js：3 个 tool（rememlife_*）+ typert remote rememlife{get,run,configure,review,edit,timelineEdit,personaGenerate,personaSave,recallNext,recallSave,chatImport,sourceArchive}
```

### 1.2 文件职责

| 文件 | 职责 | 注意 |
|---|---|---|
| `lib/core.js` | 规则引擎：`loadDiary` / `buildRelationships` / `buildTimeline` / `buildProfile` / `runLens` / `verifyOutput` / `compareOutputs` | 纯函数、零依赖；`runLens` 只写 outDir，**不许碰用户编辑** |
| `lib/lexicons.js` | 词表（情绪/冲突/决定/透镜词…） | 改词表跑 `npm test` |
| `lib/ui-data.js` | 纯 Node 数据层：state、reviews、**edits**、personas、sources、`buildSnapshot`、`RememLifeService`（含 persona / recall / chat / archive 方法） | 不 import dsh；可单测、可被其他 host 复用 |
| `lib/recall.js` | 口述回忆：固定话题 + 关键词追问（≤5 轮）、写 `interviews/`、`archiveSource` 移到 `.trash/` | 不调网络；`recallNext` 纯函数可单测 |
| `lib/chat.js` | 聊天记录：txt / csv / json 解析、写 `chat/` | 只读本机传入文本/路径；不联网 |
| `lib/personas.js` | 画像：`rememlife-personas.json` 读写、规则底稿、提示词、红线检查、用户编辑清洗 | 不调网络；模型输出必须过 `validateSelfModel/validatePersonModel` |
| `lib/llm.js` | 模型通道：OpenAI 兼容（`$DSH_HOME/rememlife/llm.json`）或 dsh 默认模型（`makeDshCaller`） | 密钥只在本机读，不进快照/日志/仓库 |
| `lib/index.js` | host 面：`Config`、3 个 tool、typert remote 注册、注入模型 caller | service 必须带 `typertRemote`；`setLlmCaller` 只在这里调 |
| `lib/client.js` | Web 面板：ModuleLoader 单文件 React，**无 JSX、无打包**，~2850 行 | 单文件是契约，见 §1.3 |
| `lib/cli.js` | `run / verify / compare / init` | |
| `docs/` | `SCHEMA.md`、`LENSES.md`（理论透镜）、`VISION.md`（概念文案） | |
| `test/` | `node --test`，当前 30 个（`core` / `edits` / `personas` / `recall` / `chat` / `plugin`） | 每加一个功能至少一条测试 |

### 1.3 dsh 契约（踩过的坑，别重踩）

- `client.js` 必须写成 `window.__ModuleLoader__.load({ id: 'dsh-rememlife', factory(require){…} })`，**id 必须等于包名**；`exports.inject = ['slots','remote']`；挂在 `sidebar.footer.action`（入口）与 `shell.overlay`（全屏面板）。
- **remote 返回值是 envelope `{ok, value, error}`**：`client.js` 里所有 `api.xxx()` 都要先过 `unwrap()`（见文件里的 `function unwrap`），否则快照变成 envelope，界面会永远停在 Onboarding。service 方法直接返回普通对象即可，typert 自动包 envelope。
- 新增 remote 方法：`RememLifeService` 加方法 → `client.js` 的 `REMOTE_CONTRIBUTION.descriptors` 与 `lib/index.js` 的 `REMOTE_DESCRIPTORS` 两边都加 `descriptor('方法名')` → client 调 `api.方法名(req)`。
- 改完 `client.js` 必须**重启 dsh web** 才生效（客户端是静态 bundle，rev 变了才有新文件）。
- 本机启动（后台）：
  `HTTP_PROXY=http://127.0.0.1:7890 HTTPS_PROXY=http://127.0.0.1:7890 NO_PROXY=127.0.0.1,localhost dsh --profile web --no-open --port 3080`
  启动日志给出带 token 的地址；**token 每次重启都变**。旧进程被 kill 后报 exit 127 属正常。
- `node_modules/@deepseek-ai/{schemastery,dsh-tools}` 是指向全局 dsh 的 Junction（本地加载测试用）。
- 验证 UI（headless Chrome）：
  `chrome.exe --headless=new --disable-gpu --hide-scrollbars --user-data-dir=<临时目录> --window-size=1600,1000 --virtual-time-budget=12000 --screenshot=<png> "http://127.0.0.1:3080/?token=<token>#rememlife/<tab>"`
  tab ∈ `people | graph | timeline | profile | review`。截完图一定肉眼看一遍。
- 不要用 PowerShell 工具（本机安全策略会拦）；进程用 `netstat -ano | grep :3080` + `taskkill //PID <pid> //F` 或后台任务停止。

---

## 2. 产品红线（不可违反）

1. **隐私**：日记、聊天、口述内容只在本地；不联网上传；不进 git；不把真实文本写进测试 fixture。
2. **不做诊断、不打分、不贴标签**：不输出「焦虑型依恋」「抑郁倾向」这类临床/人格判定。可以借心理学框架来组织问题和反思，但结论用「在…时你倾向于…」这种可讨论的说法。**不做人格分数、不做维度雷达打分。**
3. **不给命令式建议**（「你应该…」）；给的是选项、权衡、可以想一想的点；「决策建议」也用对照的方式呈现。
4. **用户编辑永远优先**：用户改过的内容 > 模型生成 > 规则输出。重跑抽取、重新生成画像都**不能覆盖**用户已确认/编辑的内容；要更新就显式询问或另存新版本。
5. **不为自己的结果自证**：界面不出现「离线规则不调用模型，也不做任何心理诊断」这类免责长条（见 R2）；文档不写防御性长句。
6. **不把用户当观测对象**：这是「我的记忆库」，不是「分析报告」。措辞用日常话、第一/第二人称，不用报告体、学术腔。
7. **成本**：能用免费云端模型（Paratera GLM-4.5-Flash 等）或本地模型时优先；抽取/分析成本高的（逐句情绪、逐条反思）**不进默认流程**。
8. **引文不是硬门槛**：展示以可读为先；原文证据退到「可展开的出处」。`verify` 保留为诊断/对照工具，不再是界面必须 100% 通过的前置条件。
9. 红线继承 `School/AGENTS.md`：模型只输出参数值，阈值/取最大等一律代码层 `max()`；不写「模型遗忘」式拟人因果；先结论后证据。

---

### 2.5 展示原则：什么值得出现在用户面前（2026-12-25 补充，最高频引用）

用户反馈（原话要点）：从**第一性原理**出发、从**产品角度**审视哪些数据展示给用户是有意义的。反例——活跃时间（从日记推不出来：女友实际 2023.07 就认识，日记里无从考察）、关系链（没必要全展开）、速览属性/提及次数/覆盖篇数（只是叙事文字的差异；尤其覆盖篇数；记忆来源不一定是日记，可能是各种形态）、相关事件（只摘原文，根本不知道发生了什么）。真正有意义的：基本信息（年龄 / 性别 / 学校）、我对 TA 的印象……

**判断一条内容该不该上屏，问三件事：**
1. 它说的是**生活里发生了什么**，还是只是**文本里出现了什么**？后者（计数、词频、覆盖篇数、活跃期、原文堆叠）默认不上屏。
2. 用户看到它，能**多认出这个人 / 这件事一点**吗？不能就不放。
3. 它是**用户告诉我们的、确认过的**，还是从字面推的？推出来的只能当"待确认建议"，不能当事实展示。

**永远不上屏（红线）**：提及次数、覆盖篇数、活跃期 / 首末出现、人物关系链全展开、把原文句子当"事件"、按提及量决定节点大小或排序、任何以"篇 / 次 / 字"为单位的人物速览。诊断、打分、标签同 §2。
（`test/plugin.test.mjs` 有一条断言守着这些词不再出现在 `client.js`。）

**人物卡（v2，已实现）只回答四个问题：**

| 区块 | 内容 | 来源 |
|---|---|---|
| **TA 是谁** | 姓名、关系、一句话 `tagline`；基本事实 chips：性别 / 年龄 / 生日 / 城市 / 学校 / 单位 / 认识于 / 怎么认识 | 用户填写或确认；AI 只能提议并标注待确认 |
| **我对 TA 的印象** | 3–5 个 `tags` + 2–4 句 `impression` | 用户写 / AI 草稿经用户改 |
| **我们之间** | `relationNote`：怎么相处、边界、习惯 | 用户写 |
| **一起经历的事** | 每件一句话：时间或时段 + 发生了什么（可带一句细节） | 用户补录 / 口述回忆引导 / 模型多来源提炼后经确认 |

- 原文只做**折叠的「出处」**；不作为事件、不进默认视野。
- 时间是"认识于 / 某件事发生的时间"，由用户给出或确认；**不要**拿日记首末提及日期冒充活跃期。
- 关系图谱：节点**等大**、只画关系线；关系类型来自用户确认；"共现"只当待确认候选，不当关系展示。
- 画像页同理：重写时主体是可读叙述（性格倾向、关系模式、动机与需要、决策参考），统计只留页眉一句"这份记忆包含 N 篇 / N 字 / 时间跨度"，不下沉到各节；旧的「一页速览」整节要被换掉。
- 记忆来源将不止日记（聊天、口述、回忆引导），**任何依赖"你写了多少"的指标都会随来源漂移**，永远不做语义展示。

---

## 3. 本轮需求 R1–R6（2026-12-25 用户反馈，逐条转成规格与验收）

> 用户原话要点：总结归纳只是机械引用原文，可读性差；角色卡片要可编辑、可展开（卡片页与图谱页都能打开）；记忆系统是可编辑的，不一定要 100% 对照原文，避免 agent 读取误差被持续保留；展示过于冗杂，移除各种备注；时间线希望记大事（如从深圳到北京、从北京到河北），时间不明确用时间段，吵架记简短原因，反思和情绪不出现；自己的画像必须生成（性格分析、决策建议等），其他角色画像可选生成并同步到人物卡片页，同样用对话索要信息（可选），参考心理学/认知学理论避免 agent 自由发挥，不要让补充信息像填表单；概念叫 Reconstruct Your Life；输入方式三种：日记文件 / 历史聊天记录 / fancy 的对话式引导回忆（例如回忆高中晚自习，从时间、人物、事件角度打开，可在新建人物卡片或直接对话时发起）。

### R1 记忆可编辑、可读优先

**问题**：0.2.0 的卡片与画像只是把规则命中的原文句子贴出来，读起来像病历，不像一个人。

**规格**
- 人物有 `headline`（一句话：这人是谁）与 `story`（2–4 句可读归纳）；画像每节也有可读叙述。
- 人物卡片、人物抽屉、**图谱节点详情**都能直接编辑：姓名 / 关系 / 一句话 / 归纳 / 备注 / 别名；卡片支持「展开全部」。图谱与卡片页打开的是同一个抽屉组件。
- 任何文本都能被用户改写；改写存 `rememlife-edits.json`（§4.1），**不改** `output-rules/` 原件；重跑规则后编辑仍在。
- 原文引文保留但折叠为「出处」展开，不占默认视野。

**验收**：卡片页改一个字段 → 图谱页/抽屉/刷新后一致；重新生成后改写还在；`node --test` 覆盖 edits 合并与持久化。

**已落（2026-12-25 22:45）**：卡片按 §2.5 人物卡 v2 重做（去掉统计、活跃期、关系链、原文摘录）；host 加 `edit` remote，编辑存 `<diaryDir>/rememlife-edits.json`；卡片右上角铅笔、抽屉、图谱右侧面板都能进入编辑；深链 `#rememlife/people/p5`、`#rememlife/people/p5/edit`；测试 `test/edits.test.mjs`。

### R2 去冗杂

**问题**：界面到处是说明性备注（例：「怎么读这份画像：每条结论来自日记里逐字可查的原句…」），像产品说明书贴满屏。

**规格**
- 删除所有解释性横条：画像页横幅、待确认页横幅、卡片/抽屉里的冗长提示；只留操作（按钮、筛选、计数）。
- 空状态一句话；不写「离线规则不调用模型…」之类自证。
- 屏幕上的每句话要么是用户的记忆内容，要么是操作。

**验收**：`grep -n "怎么读这份画像\|离线规则不调用模型" lib/client.js` 为空；截图复查无横幅。

### R3 时间线只记大事

**规格**
- 只保留**重大事件**：迁徙/城市变化（深圳→北京、北京→河北）、升学/入学/毕业/答辩、实习/工作/转正/离职、搬家/租房、重要关系变化（在一起/争吵/和好/分手/见家长）、重大决定与里程碑、印象深刻的冲突。
- **吵架保留**，但只写一句话原因 + 结果（如「因做饭的事和女友大吵」），不贴整句原文。
- 时间不精确用**时间段** `period: "2026-06..2026-08"` 或留空；不硬凑日。
- **不展示** `emotion`（情绪）/ `reflection`（反思）/ `routine`（日常）；抽取时也不为它们花成本。
- 新类型枚举：`move | milestone | conflict | decision | relationship | other`。旧数据兼容：旧 `emotion / reflection / routine` 一律不展示。
- 时间线页默认只显示大事；可筛选，但情绪/反思永不出现。

**验收**：真实日记默认时间线 ≤ 30 条且每条都能一眼看懂「发生了什么」；「从深圳到北京」「到河北」这类迁徙用 `period` 不造具体日；搜索/筛选可用。

### R4 画像：我是必选项，他人是可选项

**规格**
- **「我的画像」必须生成**：可读叙述 + 可讨论的洞察 + 决策参考（性格倾向、关系模式、压力与恢复、动机与需要、自我叙事、眼下张力）；配「值得想一想的问题」和「决策时可对照的几条」，供自我分析/心理对话用；措辞守红线（可讨论、非诊断、非命令）。
- **他者画像可选**：对某个角色点「生成 TA 的画像」→ 一段关于 TA 的理解（TA 是什么样的人、怎么相处、关系里的张力），生成后显示在人物卡片/抽屉和图谱详情。
- **画像补充对话（可选）**：生成前/后用 2–3 个轻量问题邀请补充（「最近一次和 TA 吵架是因为什么？」），**一次一个问题、带可点选项 + 跳过**，不是表单。理论框架见 `docs/LENSES.md`（依恋、自我决定论、ABC 认知评价、叙事同一性、社会支持、生命历程），提示词沉淀到 `docs/`，不要只埋在代码里。
- 生成方式：**先用免费云端模型**（Paratera `GLM-4.5-Flash`）；**正式版直接调用 dsh 配置的模型**（从 dsh 的模型配置/服务取当前对话模型，不写死 provider/key），失败或未配置时回退规则底稿，并标明 `source: rule | model`。画像内容同样受 §2.5 约束：叙述与洞察为主，不堆引文，不出现统计栏。
- 画像落盘 `rememlife-personas.json`（§4.2）。

**验收**：点「生成我的画像」得到一段人话；给任一人物生成画像后卡片页/抽屉可见；补充对话 ≤ 3 轮可跳过；模型不可用时仍可用。

**已落（2026-12-25 23:40）**：`lib/personas.js`（规则底稿 + 提示词 + 红线）+ `lib/llm.js`（OpenAI 兼容 / dsh 默认模型）+ host remote `personaGenerate/personaSave` + 画像页「我的画像」（生成向导 3 问、六节叙述、问题、决策对照、改一改、手写、10 节底稿折叠）+ 抽屉「TA 的画像」（卡片预览、抽屉生成/编辑、图谱同一抽屉）；提示词见 `docs/PERSONA_PROMPTS.md`；真实库已生成我的画像（`source: model`）与 1 份他者画像；测试 `test/personas.test.mjs`（4 条），共 21/21。

### R5 概念：「Reconstruct Your Life」

- 文案见 `docs/VISION.md`；README 顶部与之一致。
- 设计语感：温暖、克制、具体；不用「赋能 / 洞察 / 闭环 / 画像洞察」这类词；不说「AI 比你更懂你」。

### R6 三种输入方式

1. **日记 / 资料文件**（已有）：文件夹 `raw/*.md` + 可选 `manifest.json`。
2. **历史聊天记录**（规划）：支持常见导出（微信 txt/csv、文本/JSON 对话）→ `loadChat()` 转成带时间、说话人、对话轮的消息；抽事件/人物候选，与日记汇入同一记忆层。只在本地读取；不发送。
3. **对话式回忆引导**（规划，fancy 版）：
   - 像「开一个话题」：入口发起（顶部「回忆一下」、人物抽屉「补充 TA 的回忆」、新建人物卡时自动进入）。系统给一个具体钩子（例：「高中晚自习，教室是哪种灯？你一般坐哪儿？」），顺着回答追问时间/人物/地点/事件/细节。
   - 规则：**一次只问 1 个问题**、总轮数 ≤ 5、每题可「跳过 / 换一个话题」、随时「结束并归档」；不许一次抛 3 个问题，不许小作文式说明。
   - 结果写回记忆：`interviews/YYYY-MM-DD-<topic>.md`（front-matter: date、people、source: recall），进入正常抽取；若从人物卡发起，生成一条待确认的关系/事件给用户过目（可改可撤）。
   - 离线可用固定话题模板 + 关键词追问；有模型时用「采访器」提示词（禁止诱导、评判、编造细节）。

**验收**：从一个话题走完 3–5 轮（含跳过/结束），落成一篇可读记忆；新建人物卡流程可触发；不把聊天/口述内容外传。

---

## 4. 数据契约（规划，实现时同步写入 `docs/SCHEMA.md`）

### 4.1 用户编辑 `rememlife-edits.json`（**已实现**，schema `rememlife-edits/v1`）

> 放在**日记目录**下（`<diaryDir>/rememlife-edits.json`）：跟记忆走、可迁移/备份；不写 `output-rules/`（重跑会覆盖）；不进 git。

```json
{
  "schema": "rememlife-edits/v1",
  "people": {
    "p5": {
      "name": "林夏",
      "relation": "partner",
      "aliases": ["夏夏"],
      "tagline": "一句话：TA 是谁",
      "tags": ["嘴硬心软", "靠谱"],
      "impression": "我对 TA 的印象（2–4 句）",
      "relationNote": "我们之间：怎么相处、边界、习惯",
      "basics": { "gender": "", "age": "", "birthday": "", "city": "", "school": "", "org": "", "metWhen": "2025.09", "metHow": "朋友介绍" },
      "events": [ { "id": "e1", "period": "2026.10", "title": "一起吃了顿饭", "detail": "聊到很晚" } ],
      "hidden": false,
      "updatedAt": "2026-12-25T14:30:00.000Z",
      "source": "user"
    }
  }
}
```

- 合并规则：`edits` 里**只要字段出现**就覆盖规则输出（空字符串也算覆盖，用于清空）；未出现的字段用规则值。`relation` 只接受 `partner / family / friend / colleague / other`；`basics` 只认上面 8 个 key；`tags` ≤ 8；`events` ≤ 40；`hidden: true` 预留（先用于以后隐藏，不真删）。每字段带 `updatedAt` / `source`，支持「恢复规则原值」。
- 入口：remote `edit({ id, patch })` → `savePersonEdit` → 返回 `{ ok, id, person, snapshot }`；失败返回 `{ ok:false, message }`。

### 4.2 画像 `rememlife-personas.json`（同目录，已实现）

```json
{
  "schema": "rememlife-personas/v1",
  "self": { "generatedAt": "…", "source": "model", "sections": [ { "title": "…", "body": "…" } ], "questions": ["…"] },
  "people": { "p1": { "generatedAt": "…", "source": "model", "body": "…", "howToGetAlong": "…" } }
}
```

### 4.3 时间线新字段

沿用 `timeline.jsonl`，新增可选字段：`title`（大事标题 ≤ 20 字）、`period`（`YYYY-MM` 或 `YYYY-MM..YYYY-MM`）、`major`（布尔）、`why`（冲突的简短原因）。旧数据无 `major` 时由 `type` 推断；`emotion / reflection / routine` 不展示。

---

## 5. 对话式回忆 / 画像补充的交互约定

```
入口 A  顶部「回忆一下」 → 选话题：高中晚自习 / 搬过的城市 / 最近一次吵架 / 本科宿舍 / 第一份实习 / 自己写一个
入口 B  人物卡 / 抽屉「补充 TA 的回忆」 → 话题绑定该人物
入口 C  新建人物卡 → 先问姓名、关系（2 问）→ 「记得 TA 的一件小事吗？」→ 完成
          │
          ▼
  一次一个问题（选项 chips + 自由输入 + 跳过）→ 最多 5 轮 → 「存档」
          │
          ├─→ interviews/YYYY-MM-DD-<topic>.md  （source: recall）
          └─→ 合并进 rememlife-edits.json（新人物/事件，source: user-recall，可撤）
```

- 语气像朋友聊天，不像面试/问卷；不评价（「这很棒」「你应该」）。
- 敏感/高危内容：只在待确认里提示「可以和你信任的人或专业人士聊聊」，不展开、不诊断。
- 所有补充对话都能跳过、中途结束、事后修改。

---

## 6. 阶段顺序（做完一段算一段，不排日历）

| 阶段 | 内容 | 验收 |
|---|---|---|
| **P0 ✅** | 0.2.0：数据层 + remote + 五个标签页 | 14 测试，五页截图 |
| **P1 ✅** | R2 去横幅；R1 edits 层：host `edit` RPC + `rememlife-edits.json` + 卡片 v2（按 §2.5）+ 抽屉/图谱编辑 + 深链 | 15/15 测试；卡片/图谱/抽屉/编辑模式截图 |
| **P2 ✅** | R3 时间线大事化：只抽 `move / milestone / conflict / decision / relationship / other`，带 `title / period / major / why`；情绪/反思/日常不再抽取；真实日记 17 条；界面重做（类型筛选、时段/月份、编辑弹窗、「记一件大事」、自记/改过标记）；host `timelineEdit` + `rememlife-edits.json` 的 `timeline/timelineNew` | 真实日记 17 条（≤30），全部可一眼读懂；verify 0 错误 0 警告 |
| **P3 ✅** | R4 我的画像叙述化 + 他者画像 + 引导问题（可选模型）；`personas.js` / `llm.js` / `personaGenerate` / `personaSave`；画像页与抽屉重做 | 21/21 测试；我的画像模型生成 6 节 + 5 问 + 4 对照；TA 的画像向导 3 问后生成并显示在卡片/抽屉；模型失败回退规则稿（测试覆盖） |
| **P4 ✅** | R6 三种输入补齐：`recall.js` 固定话题（5 个 + 自写）+ 关键词追问、一次一问 ≤5 轮、跳过/先到这里；`chat.js` 解析 txt/csv/json；remote `recallNext/recallSave/chatImport/sourceArchive`；入口 A 顶栏「回忆一下」、B 抽屉「补一段回忆」、C「新建人物」→ 记一件小事（`peopleNew`）；「回忆」页来源卡片、记到时间线、撤掉到 `.trash` | 30/30 测试；临时演示库 CDP 走通：新建人物→5 轮问答→存访谈→弹「记到时间线」预填→存→聊天导入 3 条→回忆页/抽屉可见；真实库未写入任何演示内容 |
| **P5 ✅** | R5 介绍页 / README 定稿、改名、清理、推 GitHub | 改名 **RememLife**（包 `dsh-rememlife` / CLI `rememlife` / 状态目录 `~/.dsh/rememlife` / schema `rememlife/v1` / `rememlife-edits.json` / `rememlife-personas.json`）；**介绍页就是 README**（删除独立 `docs/index.html`，内嵌 6 张 demo 截图，badges 与锚点导航）；公开仓库 `Silent-Rain02/rememlife`；状态与真实库配置/画像已迁移 |

---

## 7. 每次改动的标准动作

1. 先读 §2 红线。
2. 改 `ui-data.js`（数据/契约）→ 加/改 `test/*.test.mjs` → `node --test` 全绿 → 改 `client.js` → `node --check lib/client.js` → 重启 dsh web → 截图验证（§1.3）→ `git commit`（信息写清做了什么）。
3. 涉及真实数据：不把真实文本写进仓库/日志/测试；只记数字与结论。
4. 在 `School/.workbuddy/memory/YYYY-MM-DD.md` 追加结论（数字、坑）；更新本页状态表与日期。
5. 需要用户拍板的（仓库名、隐私范围、是否接入模型）先问，不猜。

---

## 8. 已知现状（2026-12-26 04:10）

- 版本 0.3.0（RememLife 改名版）；`node --test` 30/30（`core` 时间线大事 + `edits` 编辑层 + `personas` 画像 + `recall` 回忆 + `chat` 聊天 + 前端禁用词/契约断言）。
- 真实记忆库尚未写入任何 `rememlife-edits.json`（卡片默认是空白邀请态，等用户填写或对话补齐）；没有 `interviews/`、`chat/`；已写入 `rememlife-personas.json`：我的画像（模型 `paratera / GLM-4.5-Flash`，6 节 + 5 问 + 4 对照）+ 1 份他者画像（p1）。
- P4 已落地（见 §6）：界面流程在临时演示库（`%TEMP%/dl8demo`，demo 副本）用 CDP 验证，真实库保持 18 篇 / 15 人 / 17 件大事 / sources 0；截图 `DSH-Memory/40_日记/界面截图_20261225/20–27`。
- 模型通道：本机 `$DSH_HOME/rememlife/llm.json` 指向 Paratera `GLM-4.5-Flash`（`thinking: "off"`，单次约 60–90 秒）；`{"mode":"dsh"}` 或删文件则走 dsh 默认模型；都没有则规则稿。
- P5 已完成（2026-12-26）：项目改名 **RememLife**（remember + life）；介绍页即 `README.md`（GitHub 渲染 + `docs/screenshots/` 6 张 demo 图，人物均为虚构），已删独立 `docs/index.html`；公开仓库 `Silent-Rain02/rememlife`。真实库已按新命名迁移（`rememlife.config.json` / `rememlife-personas.json`，旧文件在 `DSH-Memory/40_日记/_旧命名备份_20261226/`），`output-rules` 已用新版本重生成并 verify 通过（100 条引文）；`~/.dsh/rememlife/` 承接原 `state.json` / `llm.json`；dsh web profile 已改链到 `dsh-plugins/dsh-rememlife`。
- 真实日记：18 篇 / 54,753 字；15 人 / 25 边 / **17 件大事**（迁徙 3、里程碑 6、冲突 8）/ 42 条规则画像 / 19 待确认 / 100 条引文核对通过。
- 金标准：只收到 4 条关系确认（3 个名字更正、1 个普通人物保留）；问卷 `DSH-Memory/40_日记/金标准采集问卷_20261225.md`，模板 `金标准回答模板_20261225.json`。
- **金标准的定位也要跟着新方向变**：以后「用户亲手编辑后的 `rememlife-edits.json`」本身就是金标准，不再追求 100% 引文匹配。
- 关系图谱弹性物理（2026-12-26）：`lib/client.js` 的 `computeLayout` 改用真正的力导向平衡解（斥力 + 连线弹簧 + 向心 + 碰撞，ring 种子松弛到速度阈值），与拖拽共用同一套 `FORCE` 参数和 `simTick`；拖住任一节点（含「我」）时 `rAF` 循环按弹簧物理实时演算，周围节点带过冲回弹，松手后被拖节点停在落点、其余节点阻尼回稳（约 1–1.5 s）；`重置视图` 回到初始平衡布局；力整体放大 6×、摩擦 0.88（平衡不变，约 3 成过冲 + 快速收敛）。

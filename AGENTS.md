# AGENTS.md · dsh-diary-lens 开发指引

> 给任何接手这个仓库的会话（人或 AI）。**先读完这一页，再动手。**
> 最后更新：2026-12-25 22:10 ｜ 对应版本 0.2.0（提交 `d923944`）

---

## 0. 定位：Reconstruct Your Life

**把散落的日记、聊天和口述回忆，重建成一部可编辑、可生长的个人生活档案；让人在数字回忆里挖掘、解构、思考，重新认识过去，也更从容地对待现在的生活。**

一句话给用户：**过去的日子正在变模糊；在 personal agent 时代，帮你把回忆留下来、连起来、想明白。**

- 它不是「引文检索器」或「离线统计工具」——0.1.x 的规则抽取只是底稿。它是用户自己的**外置记忆**：可以改、可以补、可以追问、可以删。
- 价值不在「引文对得准」，而在**回忆被重新组织、被看见、被想清楚**。
- 面向个人 agent 时代：agent 帮人记住并整理，**人保留最终解释权**。

对外介绍页文案见 [`docs/VISION.md`](docs/VISION.md)。

---

## 1. 仓库与边界

| 东西 | 在哪 | 进 git？ |
|---|---|---|
| dsh 插件（host + web client）、CLI、SKILL.md、docs、demo | 本仓库 `dsh-plugins/dsh-diary-lens/` | ✅ 是 |
| 真实日记、配置、输出、金标准问答、截图 | `C:/Users/29245/WorkBuddy/DSH-Memory/40_日记/` | ❌ 否（隐私） |
| 运行时状态（目录、待确认标记、用户编辑、偏好） | `$DSH_HOME/diary-lens/`（本机 `~/.dsh/diary-lens/`） | ❌ 否 |

- **一个标准仓库**：dsh 插件 + CLI + Agent Skill 全在这里，单一 package、单一版本号，别拆子包。
- 尚未推 GitHub（待用户定仓库名 / 账号）。
- 另外两个插件 `dsh-agent-cockpit`、`dsh-memory-vault` 由并行 agent 开发，不在本仓库，**不要动**。
- 真实数据：18 篇日记 / 54,753 字。仓库里只有 `demo/` 的 4 篇虚构日记，**不要**把真实日记片段写进仓库、测试或提交信息。

### 1.1 数据流

```
diary/*.md ──┐
chat/*       ─┼─→ sources ─→ 规则引擎 core.js ─→ outDir/{profile.md, relationships.json, timeline.jsonl, open_questions.md}
口述回忆 ────┘                                        │
                                                     ├─→ ui-data.buildSnapshot()（合并用户编辑/画像/偏好）
lens-edits.json（用户编辑）───────────────────────────┤          │
lens-personas.json（画像）────────────────────────────┘          ▼
                                                    client.js（侧栏「日记透镜」→ shell.overlay 五个标签页）
lib/index.js：3 个 tool（diary_lens_*）+ typert remote diaryLens{get,run,configure,review,edit,…}
```

### 1.2 文件职责

| 文件 | 职责 | 注意 |
|---|---|---|
| `lib/core.js` | 规则引擎：`loadDiary` / `buildRelationships` / `buildTimeline` / `buildProfile` / `runLens` / `verifyOutput` / `compareOutputs` | 纯函数、零依赖；`runLens` 只写 outDir，**不许碰用户编辑** |
| `lib/lexicons.js` | 词表（情绪/冲突/决定/透镜词…） | 改词表跑 `npm test` |
| `lib/ui-data.js` | 纯 Node 数据层：state、reviews、**edits**、personas、`buildSnapshot`、`DiaryLensService` | 不 import dsh；可单测、可被其他 host 复用 |
| `lib/index.js` | host 面：`Config`、3 个 tool、typert remote 注册 | service 必须带 `typertRemote` |
| `lib/client.js` | Web 面板：ModuleLoader 单文件 React，**无 JSX、无打包**，~1460 行 | 单文件是契约，见 §1.3 |
| `lib/cli.js` | `run / verify / compare / init` | |
| `docs/` | `SCHEMA.md`、`LENSES.md`（理论透镜）、`VISION.md`（概念文案） | |
| `test/` | `node --test`，当前 14 个 | 每加一个功能至少一条测试 |

### 1.3 dsh 契约（踩过的坑，别重踩）

- `client.js` 必须写成 `window.__ModuleLoader__.load({ id: 'dsh-diary-lens', factory(require){…} })`，**id 必须等于包名**；`exports.inject = ['slots','remote']`；挂在 `sidebar.footer.action`（入口）与 `shell.overlay`（全屏面板）。
- **remote 返回值是 envelope `{ok, value, error}`**：`client.js` 里所有 `api.xxx()` 都要先过 `unwrap()`（见文件里的 `function unwrap`），否则快照变成 envelope，界面会永远停在 Onboarding。service 方法直接返回普通对象即可，typert 自动包 envelope。
- 新增 remote 方法：`DiaryLensService` 加方法 → `client.js` 的 `REMOTE_CONTRIBUTION.descriptors` 与 `lib/index.js` 的 `REMOTE_DESCRIPTORS` 两边都加 `descriptor('方法名')` → client 调 `api.方法名(req)`。
- 改完 `client.js` 必须**重启 dsh web** 才生效（客户端是静态 bundle，rev 变了才有新文件）。
- 本机启动（后台）：
  `HTTP_PROXY=http://127.0.0.1:7890 HTTPS_PROXY=http://127.0.0.1:7890 NO_PROXY=127.0.0.1,localhost dsh --profile web --no-open --port 3080`
  启动日志给出带 token 的地址；**token 每次重启都变**。旧进程被 kill 后报 exit 127 属正常。
- `node_modules/@deepseek-ai/{schemastery,dsh-tools}` 是指向全局 dsh 的 Junction（本地加载测试用）。
- 验证 UI（headless Chrome）：
  `chrome.exe --headless=new --disable-gpu --hide-scrollbars --user-data-dir=<临时目录> --window-size=1600,1000 --virtual-time-budget=12000 --screenshot=<png> "http://127.0.0.1:3080/?token=<token>#diary-lens/<tab>"`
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

## 3. 本轮需求 R1–R6（2026-12-25 用户反馈，逐条转成规格与验收）

> 用户原话要点：总结归纳只是机械引用原文，可读性差；角色卡片要可编辑、可展开（卡片页与图谱页都能打开）；记忆系统是可编辑的，不一定要 100% 对照原文，避免 agent 读取误差被持续保留；展示过于冗杂，移除各种备注；时间线希望记大事（如从深圳到北京、从北京到河北），时间不明确用时间段，吵架记简短原因，反思和情绪不出现；自己的画像必须生成（性格分析、决策建议等），其他角色画像可选生成并同步到人物卡片页，同样用对话索要信息（可选），参考心理学/认知学理论避免 agent 自由发挥，不要让补充信息像填表单；概念叫 Reconstruct Your Life；输入方式三种：日记文件 / 历史聊天记录 / fancy 的对话式引导回忆（例如回忆高中晚自习，从时间、人物、事件角度打开，可在新建人物卡片或直接对话时发起）。

### R1 记忆可编辑、可读优先

**问题**：0.2.0 的卡片与画像只是把规则命中的原文句子贴出来，读起来像病历，不像一个人。

**规格**
- 人物有 `headline`（一句话：这人是谁）与 `story`（2–4 句可读归纳）；画像每节也有可读叙述。
- 人物卡片、人物抽屉、**图谱节点详情**都能直接编辑：姓名 / 关系 / 一句话 / 归纳 / 备注 / 别名；卡片支持「展开全部」。图谱与卡片页打开的是同一个抽屉组件。
- 任何文本都能被用户改写；改写存 `lens-edits.json`（§4.1），**不改** `output-rules/` 原件；重跑规则后编辑仍在。
- 原文引文保留但折叠为「出处」展开，不占默认视野。

**验收**：卡片页改一个字段 → 图谱页/抽屉/刷新后一致；重新生成后改写还在；`node --test` 覆盖 edits 合并与持久化。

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
- 生成方式：可选调用云端免费模型；失败/未配置时回退规则底稿，并标明 `source: rule | model`。
- 画像落盘 `lens-personas.json`（§4.2）。

**验收**：点「生成我的画像」得到一段人话；给任一人物生成画像后卡片页/抽屉可见；补充对话 ≤ 3 轮可跳过；模型不可用时仍可用。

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

### 4.1 用户编辑 `lens-edits.json`

> 放**日记目录**下（`<diaryDir>/lens-edits.json`）：跟记忆走、可迁移/备份；不写 `output-rules/`（重跑会覆盖）；不进 git。

```json
{
  "schema": "diary-lens-edits/v1",
  "people": {
    "p1": { "name": "…", "relation": "friend", "headline": "…", "story": "…", "note": "…", "aliases": ["…"], "updatedAt": "…", "source": "user" }
  },
  "timeline": { "t12": { "title": "…", "summary": "…", "period": "2026-06..2026-08", "hidden": false } },
  "profile": { "sections": { "3": { "title": "…", "story": "…" } } },
  "peopleNew": [ { "name": "…", "relation": "other", "headline": "…" } ],
  "peopleHidden": ["p9"]
}
```

- 合并规则：`edits` 里**只要字段出现**就覆盖规则/模型输出（空字符串也算覆盖）；未出现的字段用规则值。删除用 `peopleHidden` / `hidden: true`，不真删。每字段带 `updatedAt` / `source`，支持「恢复规则原值」。

### 4.2 画像 `lens-personas.json`（同目录）

```json
{
  "schema": "diary-lens-personas/v1",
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
          └─→ 合并进 lens-edits.json（新人物/事件，source: user-recall，可撤）
```

- 语气像朋友聊天，不像面试/问卷；不评价（「这很棒」「你应该」）。
- 敏感/高危内容：只在待确认里提示「可以和你信任的人或专业人士聊聊」，不展开、不诊断。
- 所有补充对话都能跳过、中途结束、事后修改。

---

## 6. 阶段顺序（做完一段算一段，不排日历）

| 阶段 | 内容 | 验收 |
|---|---|---|
| **P0 ✅** | 0.2.0：数据层 + remote + 五个标签页 | 14/14 测试，五页截图 |
| **P1（进行中）** | R2 去横幅 ✅ → R1 edits 层（host `edit` RPC + 卡片/抽屉/图谱内联编辑 + 展开） | 编辑持久化测试 + 截图 |
| **P2** | R3 时间线大事化（type / period / major / why；隐藏情绪反思） | 真实日记默认时间线 ≤ 30 条大事 |
| **P3** | R4 我的画像叙述化 + 他者画像 + 引导问题（可选模型） | 生成 / 展示 / 回退 |
| **P4** | R6 聊天导入 + 口述回忆引导 + 新人物卡流程 | 3–5 轮走通并落盘 |
| **P5** | R5 介绍页 / README 定稿、清理、推 GitHub | 用户给仓库名后 |

---

## 7. 每次改动的标准动作

1. 先读 §2 红线。
2. 改 `ui-data.js`（数据/契约）→ 加/改 `test/*.test.mjs` → `node --test` 全绿 → 改 `client.js` → `node --check lib/client.js` → 重启 dsh web → 截图验证（§1.3）→ `git commit`（信息写清做了什么）。
3. 涉及真实数据：不把真实文本写进仓库/日志/测试；只记数字与结论。
4. 在 `School/.workbuddy/memory/YYYY-MM-DD.md` 追加结论（数字、坑）；更新本页状态表与日期。
5. 需要用户拍板的（仓库名、隐私范围、是否接入模型）先问，不猜。

---

## 8. 已知现状（2026-12-25 22:10）

- 版本 0.2.0；git `d923944`；`node --test` 14/14。
- 真实日记：18 篇 / 54,753 字；15 人 / 25 边 / 54 时间线 / 42 条画像 / 19 待确认 / 137 引文核对通过。
- 金标准：只确认 4 条关系（陈彦熙=女友的朋友、杨子祺=朋友、吴政贤=朋友、黄秀华=普通人物保留）；问卷 `DSH-Memory/40_日记/金标准采集问卷_20261225.md`，模板 `金标准回答模板_20261225.json`。
- **金标准的定位也要跟着新方向变**：以后「用户亲手编辑后的 `lens-edits.json`」本身就是金标准，不再追求 100% 引文匹配。

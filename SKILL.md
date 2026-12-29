---
name: rememlife
description: 把授权的个人日记、聊天和回忆整理成可阅读、可检索、由本人改写的生活档案，保留出处、人物关系和重要事件时间线。离线 CLI 仍输出 profile.md、relationships.json、timeline.jsonl、open_questions.md、run_meta.md 五份兼容文件；机器候选不是画像正文或用户待办。用于整理档案、找回记录及验证结构和引文，不自动追问、测评人格或提供建议。
---

# RememLife · rememlife

把一批日记 → 一份**可回看、可改写**的个人档案。机器仅提供结构化线索与出处，不替用户做心理审视；兼容的规则候选未经过独立事实核验。

## 何时用

- 用户提供自己的日记/随笔文件夹（`.md` / `.txt`），想得到个人画像、人物关系、时间线；
- 想从人物、往事或几个关键词找回原始记录；只在本次授权的材料范围内读取，不把整个档案交给其他服务作背景；
- 需要对照两份对同一批日记的分析（例如外部大模型写的 vs 规则版），检查引文是否真实、结构是否齐全。

## 不做什么（硬边界）

1. **不上传、不联网、不调用模型**：CLI 与规则引擎在运行它们的主机上计算，不向外部服务上传资料；不要把真实日记转移到未经授权的主机。DSH 的画像整理默认本地规则；只有用户明确选择使用已配置模型后，才向其服务发送筛选且有边界的相关材料。配置存在或点开画像不等于授权。未经许可禁止模型调用。
2. **不做心理/医学诊断**：不写临床标签（抑郁症、回避型依恋等），不打分、不排名、不贴"人格类型"。
3. **有依据才能写**：引文在 `verify` 中逐字核对；引文存在不代表事实成立、主体正确或支持推断。找不到对应材料就不作具体断言，不把第三方陈述、采访提问和假设当本人的事实。
4. **画像不主动追问、不生成建议**：不只禁止命令口气，也禁止自动输出开放式反思问题、人生决策/相处建议。旧 `profile.md` / `open_questions.md` 是内部兼容候选与诊断，不是直接展示的人物/自我画像或用户待办。用户主动开始回忆对话时，使用专门 recall skill，可自然接话与一次一问，但不将提问转成问卷、未授权建议或自动写入。
5. **涉及敏感内容的历史记述**：不做心理诊断，不扩写动机，不主动把它们变成回顾提醒或反思任务。旧规则文件可能含敏感词命中项，只作为有限的兼容诊断保存，不能由词表命中断言现实状态。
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
- 没有日期的篇目可能继承相邻日期用于兼容处理，诊断记录在 `open_questions.md`；不把推定日期向用户显示为精确写作/事件日期，也不默认要求用户回答。
- 日记只读，工具不会改动原始文件。

## 输出（写到 `--out` 目录）

| 文件 | 内容 |
|---|---|
| `profile.md` | 现有 CLI 仍输出 10 节兼容规则候选，含 `【事实/推断/待确认】` 标签、引文和出处。标签（含“事实”）不代表核实；部分旧节为理论框架下的低可信归纳，不可直出为用户画像正文、心理判断或建议。 |
| `relationships.json` | `schema: rememlife/v1`：`people[]`（id/name/aliases/relation/summary/first_seen/last_seen/evidence）+ `edges[]`（user→人物、人物↔人物；type ∈ partner/family/friend/classmate/colleague/other） |
| `timeline.jsonl` | 只记大事：type ∈ move / milestone / conflict / decision / relationship / other，字段 title / summary / period(YYYY-MM 或 YYYY-MM..YYYY-MM) / why / major / people / evidence（旧 event/emotion/reflection/routine/goal 数据仍可校验但不抽出、不展示） |
| `open_questions.md` | 现有 CLI 兼容诊断和不确定线索（人物指代、候选、近似日期、证据不足、敏感词命中等）；供有需要时定位错误，不是用户待办，不默认逐题推送。 |
| `run_meta.md` | 引擎版本、输入规模、耗时、输出统计、自查结果、已知薄弱点 |

字段与枚举定义见 `docs/SCHEMA.md`。在 dsh Web 面板里还有可编辑层（`rememlife-edits.json`：人物卡片 / 时间线改与自记 / 新建人物 `peopleNew`）、画像层（`rememlife-personas.json`：本人可编辑的小传；旧问答/建议字段兼容保存，不默认展示机器生成的历史建议）以及回忆与聊天来源（`interviews/`、`chat/`，可在「回忆」页回看、记到时间线或撤到 `.trash/`），重跑规则不会覆盖 edits 与 personas；`verify` 只核对规则输出。

## 按需配置人物（无需逐项确认）

`init` 会给出人物候选配置（`people[]` / `edges[]`）。用户已明确给出或主动希望修正的人物信息可写入 `rememlife.config.json`；未确定的身份保留原样，不为填满配置而追问。例如：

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

1. 确定本次授权范围及执行主机，只扫描用户指定档案。不得借验证或演示读取真实档案；开发测试只用隔离的虚构资料。
2. 已有档案先备份、按 [UPGRADE](docs/UPGRADE.md) 处理旧 ID 和手改迁移，不能先删除旧输出；仅在用户要求整理或重跑时执行 `run`。只读查看不重算改写。
3. 被明确提供的人物别名/关系可通过配置精确使用；不自动发起人物确认问卷，不将诊断问题转成个人待办，不猜测身份、时间或因果。
4. 用 `verify` 检查结构、引用及禁用措辞（0 error 不等于语义正确）。`profile.md` 与 `open_questions.md` 是兼容候选/诊断：需要报告时仅附与请求相关的、有出处的线索，保持低干扰，不直接以候选判断、心理框架、预先建议或待办清单作为用户画像。
5. 用户主动要求对照外部已有输出时，可用 `compare` 检查人物匹配、关系一致性、日期精度及引文归属；不得为对照擅自调用外部模型或把日记传给未获许可的服务。

产品边界和验收目标见 [PRODUCT_PLAN](docs/PRODUCT_PLAN.md)、[AGENTS](AGENTS.md)。本轮阅读式画像与来源交互的计划不意味着 CLI 兼容输出已经移除。

## 常见坑

- 日记里 `「」` 用于引文，生成文本里的关键词用 `『』`，`verify` 只把 `「」` 当作原文引文核对；
- 引文长度 6–40 字，逐字来自原文（允许跨标点但不要改写）；
- 规则引擎对反讽、省略、跨篇回忆顺序无能为力——这些写在 `run_meta.md` 的已知薄弱点里，不要假装覆盖了；
- 不要在公开仓库、issue、commit 里粘贴真实日记或输出；
- `demo/` 里是虚构的合成日记，可用 `npm test` 做回归。


## DSH 专项 skills
- [本机模型配置](skills/rememlife-model-setup/SKILL.md)：只读探测、给方案，不替用户下载或切换。
- [自然回忆](skills/rememlife-recall/SKILL.md)：经本人选择的少量线索，原生 DSH 对话、分开的纪要与感受草稿、明确保存。
- [增量记忆](skills/rememlife-memory/SKILL.md)：本地局部摘录与总览、更新和撤回。

不要把任何 skill 的存在当成允许发送资料、安装、录音或写入的授权。

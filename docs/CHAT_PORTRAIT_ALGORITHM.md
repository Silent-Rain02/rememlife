# 聊天到经历与人物画像（v1 结构，语用感知 v3 提示词）

## 产品目标

聊天原文不是档案正文。几年后读者需要快速回答「那段时间发生了什么、后来怎样」「当时和谁有怎样的共同经历、这个人明确表达过哪些偏好」。经历视图和人物画像回答不同问题：

- **经历（episodes）**：每张卡对应一件有意义、边界清楚的经历或连续进展。一到三句写背景、实际行动、重要结果/尚待确认的状态。保留有独特价值的信息，舍去聊天过程中的重复问答、操作细节和日常寒暄。不同日期的独立事件不因同人同话题硬拼成一件；反复讲述同一件事不重复造卡。
- **人物（portraits）**：按稳定主体聚合生活中的具体经历、角色、活动、关系和明确自述的偏好，呈现时间与来源。一次直接本人表达可以作为当时自述；持续特征必须由独立时点或明确持续性自述支持，不能从一次对话或他人评价构造性格标签。不是心理推断、人际建议或预测工具。本人和其他相关人物都适用。
- **证据**：全部原始消息保留在不可变阅读源中；只在用户点击出处时读取支持消息及上下文。没进入默认经历/画像不等于从源中删除。证据编号覆盖的是某命题的实质内容，而非只证明话题曾出现。

## 把话语事实和话语断言分开

有人说了一句话，只能直接证明他说过；其内容是否为真，仍需要上下文、回应、澄清和后续独立事实。模型在读完整聊天时先识别言语行为和归属（直接自述或真实行动、观点、玩笑/反讽/夸张、角色扮演、梦境、转述/引用、假设、计划及未决问题），再判断可保留的实际命题及其证据。值得记住的调侃可以作为有意义的互动，以明确的调侃语境描述；不把其中的虚构身份、成果、资产或偏好写为事实。短答可以是关键证据，单独的数字/短句在缺乏指代时也可能不支持任何可确认结论。

画像与新说法不同只是复核信号，绝不是排除新内容的固定人设规则。真正的角色、行为和偏好会改变；由本人明确表达和独立时点的证据支持时，按时间与场景记录其变化；不同时期/场景的选择可以并存。本版只读取当前授权 reading.json 的消息与可选候选指针，不自动将旧画像作为先验标签输入，也不自动更新长期画像状态；当后续加入旧证据索引，只允许它提示需复核的关系，不能否决实际变化。

## 使用工作流（无表单式人工标注）

DSH 本机 Agent 先确定档案的已授权 reading.json（旧版 StrongDirect 试读包），从已有档案及导入元数据生成身份映射。相同用户自己的稳定 ID 在各来源可复用；其他人物优先用平台稳定 speaker ID。没有稳定 ID 时，只在当前 conversation_id 内用原 speaker 精确映射，每一对独立分配一个长期保留的 scoped person_id（例如对 source/conversation ID 与原 speaker 组合做哈希，不用展示名做全局合并键）。已确认别名可以显式复用同一 person_id；相似名字、转发签名与提及不构成身份一致证据。无法确认主人时只问必要的一个身份问题，不自动猜测。

也可以让程序直接生成映射草稿（不按全局显示名合并其他人物；相同显示名的不同来源附中性的会话序号以便界面区分，ID 仍独立且稳定）：

```bash
# 仅当导入器已经明确 owner_alias 代表档案本人时，才指定 --owner-speaker
python lib/chat-summary/chat_summary.py identities --reading "/private/chat-memory/reading.json" --owner-speaker "我" --out "/private/identities.json"
# 或精确指定已确认的来源/发言人二元组，可重复传参
python lib/chat-summary/chat_summary.py identities --reading "/private/chat-memory/reading.json" --owner-pair '["source-A","我"]' --out "/private/identities.json"
```

身份映射由 Agent 生成 JSON（不写入公开仓库），每个不同来源的 speaker 都显式映射：

```json
{
  "people": [
    {"person_id":"owner","display_name":"我","is_owner":true},
    {"person_id":"p-local-a","display_name":"朋友甲","is_owner":false}
  ],
  "aliases":[
    {"conversation_id":"source-A","speaker":"我","person_id":"owner"},
    {"conversation_id":"source-A","speaker":"朋友甲","person_id":"p-local-a"}
  ]
}
```

## 本机试跑

将 `chat_summary.py`、`prompt.txt` 和 `prompt_anchored.txt` 放在同一目录。Python 3 标准库，无外部依赖。本版读取旧版完整的已选 reading.json 中的 messages（不使用旧细粒度事件作为提取输入），读取字节规范化（UTF-8，去开头 BOM，CRLF/CR 换为 LF）后哈希绑定；原始阅读源不改动。输入超过 20k 消息/8 MiB/显式字符预算，直接拒绝；没有静默截断。默认 20 万字符为安全边界，不是 token 预算保证。按 provider 的上下文能力选用显式预算；本版不等于能一次处理十几万消息。

```bash
python lib/chat-summary/chat_summary.py prepare --reading "/private/chat-memory/reading.json" --identities "/private/identities.json" --run "/private/summary-run-001"
```

Agent 在本机先识别敏感内容。可使用 `--exclude-id <id>` 多次排除模型输入，使用 `--redactions /private/reviewed-redactions.json` 指定 `{"message-id":"经过审阅的遮蔽文本"}`。原文仍留在私有阅读源，排除及遮蔽账本本地保存于 manifest.json。脚本还有有限的邮箱、手机号、明显长 ID、标记凭据/服务密钥字面拦截，不是保证匿名化，不能据此把未经审阅的真实资料发往外部模型。阅读冻结的输入，包括会话 ID、显示名和时间等元数据；不能仅审阅正文。模型输出与日志同样属于私有数据，不得上传 GitHub。

### 可选第二阶段：从候选证据定位，再读原文（实验路线）

如果已有细粒度阅读的候选证据组质量可信，建议本机 Agent 显式选这个强模型路线，在 prepare 命令后加 `--candidate-anchors`；直接原文路线仍保留用于诊断或尚无可用候选时。没有自动切换或静默降级。模型输入仍包含全部已授权可见原文；程序从旧细粒度阅读中抽取候选证据 ID 组，不带旧标题、陈述文本、模态、重要性或身份推断，排除已遮蔽/排除的原文 ID。模型重新决定哪些有证据的经历值得进入正文、哪些只贡献人物观察或源背景，先解决主体/事件指代再连接原文。候选组可能错、重复或不完整，只是证据定位线索而非事实。本模式与纯原文直接路线使用相同输出结构，冻结不同提示词/输入哈希；运行须使用独立 run 目录，不能混用响应。没有旧已处理经历时，候选为空，仍正常阅读原始资料。v2 同时增加了更明确的保留原则及证据指代要求，不能只把带来的质量变化归因于锚点。当前 v3 对直接和候选两种提示词均加入言语行为与真实变化区分；旧冻结输入/提示词/响应版本保持不变。必须独立验证真实数据与新样本，不默认把候选入档。

### 路径 A：本机 DSH Agent 或其他已授权强模型

让 Agent 以冻结 run/prompt.txt 和 run/input.json 原样推理一次、返回 JSON（仅 episodes 与 portraits），保存至隔离文件 `model-result.json`。无需调用收费 API 或手动填写一个个摘要。

```bash
python lib/chat-summary/chat_summary.py import --run "/private/summary-run-001" --response "/private/model-result.json"
```

### 路径 B：显式 Chat Completions API（可选）

仅用户明确授权远端文本才可使用。默认不发任何网络请求；完全本机 endpoint 允许明文 HTTP，远端强制 HTTPS 并显式加 `--allow-remote-text`。密钥仅使用环境变量 `REMEMLIFE_API_KEY`（不打印，不存入输出），endpoint/model 由用户/Agent 选择。无备用供应商、代理、重定向或自动重试；完整 JSON 且 finish_reason=stop 才接受，失败保留旧源不写结果。无需使用免费模型牺牲质量。

```bash
python lib/chat-summary/chat_summary.py infer --run "/private/summary-run-001" --endpoint "http://127.0.0.1:11434/v1/chat/completions" --model YOUR_LOCAL_MODEL
# 远端示例：仅用户授权原文外发之后，用自己指定 API 和密钥
python lib/chat-summary/chat_summary.py infer --run "/private/summary-run-001" --endpoint "https://api.deepseek.com/chat/completions" --model YOUR_MODEL --allow-remote-text
```

### 导出与核对

```bash
python lib/chat-summary/chat_summary.py export --run "/private/summary-run-001" --reading "/private/chat-memory/reading.json" --out "/private/staging/summary.json"
```

输出结构：
```text
{schema:"chat-memory-summary/v1", reading_sha256, people:[...],
 episodes:[{title,summary,event_time,person_ids,evidence}],
 portraits:[{person_id,overview:null,items:[{facet,text,modality,event_time,evidence}]}]}
```
导出检查输入/提示词/响应哈希、原阅读源版本、身份/证据 ID、JSON 结构、明显凭据与 4 MiB 输出大小上界；这些只是必要的结构检查，不是语义正确性证明。用户可以在私有 DSH 中阅读，确认未错误归属、计划未当结果、不同事件未被糅合、敏感细节未展示后，明确将 staged summary.json 安装至该阅读包同一目录。拒绝覆盖既有 staging 文件，源变化则必须重新准备。无自动写回正式档案、无覆盖原始日记或既有画像。

## 可扩展路线（尚未实装十万条多窗巩固）

`授权原始消息 R` 不变，`E(R)` 只产生可恢复的经历和带来源观察，`P(E,R)` 形成可重建人物阅读投影。大规模历史先做完整连续窗口、保留相邻上下文与核心覆盖标记，逐窗产生事件观察候选。再进行跨窗巩固：仅针对同一身份、可能同一事件/关系/属性的候选读取对应原始证据与相邻语境，确认事件同一性、时间、模态、主体、重复讲述与独立发生时的区别。没有证据的连接留为未决；有冲突保存明确时间/来源的多个版本。人物投影不等于拼接每窗画像，也不平均概括；应跨时点依据原始证据重新归纳少量有价值的可追溯观察。模型保持负责语义理解，程序负责稳定 ID、边界、版本校验、候选依赖、证据分页和隐私授权。

真实增量更新以不可变 source/message ID 与已选 packet revision 为输入；沿已引用的证据依赖重建受影响的经历或画像，旧来源保留，撤回/纠错在新版本生效而非擅自覆盖或误复活。当前版本只实现单份有上界阅读包的派生视图和可复核的手动/显式模型工作流；真正的分窗长期巩固、自动更新的研究评估另行开展。初版强模型应作为首选，弱模型仅辅助分段或确定性处理，不利用复杂规则强行补偿不良理解。


## 评估方式

先冻结原文版本、身份表、提示词和模型可见消息，独立建立关键经历/内容边界与证据参考。分别检查：核心经历能否在经历视图找到，而不是仅出现在人物卡；画像是否保留证据充分且有用的时间/场景观察；生活里重复讲述与不同实际事件、有意调侃/转述/假设与真实发生、短答确认与不明确前文、真实偏好变化与条件不同的行为，是否得到正确区分。小样本的结构完整性、字数减少、引用 ID 存在不等于语义质量；机械验证不能取代独立逐条归属/时间/模态/来源审核。强模型样本仍可能出现少量未被充分支持的具体措辞和琐碎画像条目，保持试读、可回源。不要公开私有模型输入、样本、输出、审计或用户截图。

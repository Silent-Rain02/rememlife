# 聊天与日记阅读

RememLife 的原始日记承载用户亲自写下的叙事；聊天是当时的交流、独有细节、后续进展和其他人的说法。两类来源的阅读方式不一样，但不以日记/聊天的种类直接判断哪条事实更可信。

在现有「时间线」使用三个页签：
- **时间线**：保留原来的大事，按能确定的发生时间组织。用户明确选择纳入的独立聊天经历加入阅读视图；若已经关联一件大事，日记保留为正文，只在下方显示选定的新细节。原有管理、编辑、人物入口仍可用（「管理大事」）。
- **原始日记**：按日期阅读现有档案里的原文，使用原有只读分页 API；日期不清楚则不伪造。打开相关日记可用原有完整阅读器。
- **聊天片段**：有第二层回忆整理时，默认按经历显示标题、时间和一段可阅读的综合叙述，不排列零散陈述。「详细记录」保留已有细粒度结果和原有展开功能。计划、转述、不确定、想法按相应语义呈现。原始聊天默认不加载到阅读页，只有点击「相关聊天」或单条出处才会读取；按需分页，标记本次引用的消息，邻近消息只作上下文。日记正文不折叠。没有第二层整理时，保留已有详细记录。

扉页、人物、图谱、原有聊天搜索和回忆、日记画像、桌宠、模型设置等原有路径不变。「画像 → 聊天画像」可独立阅读档案主人及已有证据的其他人物；「人物」也有入口。不按同名推定身份，不把画像候选写入原有日记画像或关系。

## 本机准备试读包（真实资料先小批核对）

使用交付的 StrongDirect v1 runner（冻结提示词 SHA-256 687423a47e0ca1e9d163a32d35ef5daf48b22b71ff01a627baf5209456090397）。先完成授权窗口的实际推理与 validate；机械有效不等于语义正确。在插件仓库执行：

    python lib/export-chat-reading.py --run "D:/private/strong-direct-01" --archive "D:/private/my-archive" --window w000001 --window w000002

省略 --window 意为读取此次运行全部完成窗口；若某个所选窗口没有完整响应则停止，不能偷偷漏掉。导出验证窗口字节哈希、响应绑定与结束状态、原文 ID、核心覆盖关系；读取原始窗口而非伪造证据。输出为所选档案下的 chat-memory/reading.json。可选 `--abbreviations` 指向本机 JSON（形如 `{"wzx":"某某"}`），把片段标题与陈述文本里的独立首字母缩写替换为显示名；只改展示文字，不改证据与原文，映射文件留在本机不进仓库。打开 DSH 时间线的「聊天片段」，可试读、搜索、点进原话。默认所有候选均为试读，**不会自动出现在正式时间线、扉页、已有画像、人物关系或旧档案**。包仅允许有限试读（最多 8 MiB、2000 事件、20000 条消息）；过大时显式挑选完整窗口，不静默截取。没有联网、模型调用或原始资料编辑。所有内容，包括模型输出和上下文，保存在用户已经选定的本机档案中；不可上传公开仓库或同步给未授权人。

## 从聊天证据生成回忆与人物画像

原始消息是证据，经历是按事件或阶段归纳的可阅读叙述，人物画像则是跨时间支持的身份背景、经历、偏好、活动、关系、自述及变化。不能把一时情绪包装为人格结论、由孤立行为推断动机，或把多次出现的同一个事件重复计数。没有充分证据的主题留空，不需要为每个人填满字段。原话和细粒度证据始终保留。

在活动档案中由本机 Agent 代为完成以下步骤（均在私有目录，不要求用户填表）：

    python lib/chat-summary/chat_summary.py identities --reading "D:/private/my-archive/chat-memory/reading.json" --owner-speaker "我" --out "D:/private/chat-identities.json"
    python lib/chat-summary/chat_summary.py prepare --reading "D:/private/my-archive/chat-memory/reading.json" --identities "D:/private/chat-identities.json" --run "D:/private/chat-summary-run" --candidate-anchors

仅当导出者已确认全局 speaker "我" 确实属于档案主人时才使用上述身份入口；否则用明确确认过的 `--owner-pair`（每项为 JSON 的 [conversation_id,speaker]），不可凭称呼猜身份。其余人物默认按会话和说话人分开。只有独立身份信息足以证明同一人时，才由本机 Agent 显式维护私有身份映射；跨会话同名不自动合并。准备时可用 `--exclude-id` 隔离潜在凭据，`--redactions` 接收本机已核对的 message_id → 安全文字映射；字面过滤不是完整隐私屏障。

已有有效细粒度阅读包时优先使用 --candidate-anchors：只传入候选原文编号分组辅助回看，不采信旧标题或陈述，并同时阅读所有获准的原消息；如需直接读取原文比较，可在新运行中不加该选项。prepare 冻结私有输入、提示词与来源版本。Agent 读取运行目录 prompt.txt 及 input.json，在用户已经授权的模型路由和数据范围内形成完整 JSON 响应，再由本机校验导入：

    python lib/chat-summary/chat_summary.py import --run "D:/private/chat-summary-run" --response "D:/private/response.json"

若用户明确选择本机模型或自备 API，也可用明确完整的兼容推理接口代替上述导入（密钥只保存在本机环境变量 REMEMLIFE_API_KEY，示例本机接口无需远端授权）：

    python lib/chat-summary/chat_summary.py infer --run "D:/private/chat-summary-run" --endpoint "http://127.0.0.1:11434/v1/chat/completions" --model "<已配置模型>"

远端调用必须先明确确认数据、费用和去向，使用 HTTPS 并显式选择 `--allow-remote-text`；不得切换到未授权的第三方模型或自动上传。若输入超出默认 200,000 字符预算或阅读包上限，停止并选可完整核对的范围，不静默截断。当前为有界试读，不宣称可无损处理任意长度或已完成跨段增量归并。

    python lib/chat-summary/chat_summary.py export --run "D:/private/chat-summary-run" --reading "D:/private/my-archive/chat-memory/reading.json" --out "D:/private/my-archive/chat-memory/summary.json"

这份 `summary.json` 是只读阅读投影，绑定当时 `reading.json` 的规范 UTF-8 内容 SHA-256（去 BOM、统一换行）。结构校验仅检查格式、身份和证据 ID，不能保证事实和归属正确。须独立核对实际内容。导出不覆盖既有文件；新版本在新路径验证后由 Agent 保留旧私有版本并根据用户明确意图替换。导出时同样可用 `--abbreviations` 把凝练叙述里的首字母缩写替换为显示名，仅改叙述字段，不改结构化身份 ID 与证据。若阅读包变化，旧摘要不会继续显示；原有细节仍可读，需重新整理形成新摘要。默认不写入正式大事、日记人物、画像、图谱或扉页。头像/名字映射仅用于这份独立聊天画像，不改真实人名。

## 明确选择已核对的经历和补充关系

确认原话及事件语义之后，由本机 Agent 根据用户授权整理一份小的 reviewed.json，示意（编号及原句必须替换为当前档案实际值）：

    {
      "events": [
        {"id": "chat-实际编号", "visibility": "timeline"},
        {
          "id": "chat-另一个实际编号",
          "visibility": "timeline",
          "link": {
            "timeline_id": "现有 timeline.jsonl 中的稳定事件 ID",
            "diary_file": "raw/某篇日记.md",
            "diary_quote": "该时间线事件现有的原文引句",
            "supplements": ["chat-另一个实际编号:2"]
          }
        }
      ]
    }

读取本地试读包获得候选/陈述 ID。只选确认过且属于档案主人、确实发生的经历；不要自动接受模型输出或仅计划/他人故事。单独的聊天事件的 event_time 默认为唯一明确的已陈述时间，来源有多个时间时留空；核对后可选择相应陈述的时间或留空，绝不依据消息发出时间猜事件时间。补充列表仅选日记中没有的事实/后续进展（可为空）；同一事件多次复述不要重复接受为独立事件。确实存在同一次经历的多个候选，应先本机核对巩固，不让界面凭标题或相似文案合并。不是一份必须用户自己手填的表单，Agent 可代为准备，但只有用户核对允许才指定该文件。

    python lib/export-chat-reading.py --run "D:/private/strong-direct-01" --archive "D:/private/my-archive" --window w000001 --window w000002 --reviewed "D:/private/reviewed.json" --replace

默认新建且拒绝覆盖；明确 --replace 会先保留原展示包的带哈希备份。不要把备份误当当前记录。已关联的日记/事件一旦撤回、改名为失效引用或原文不再唯一，就只保留为聊天阅读，不自动生成另一份时间线卡。每次打开来源会验证当前档案和展示包版本，不跨档案读取。此版只维护阅读投影，并未实现跨段自动融合、长期自动更新或写回旧大事/画像。原始文件和用户手改始终不被改动。

## 实施约束

所有数据均由本机明确准备。试读包内容是真实来源的快照，原聊天撤回后应主动重建或移出旧包及其备份，不能当作永久有效证据；不要复制到不受信任位置。聊天片段的本页搜索覆盖当前回忆标题、叙述、人物，或详细记录中各陈述；聊天画像搜索覆盖其人物及整理内容，现有全档案搜索仍按原有导入对象检索，不宣称自动建立完整新聊天搜索索引。真实模型质量及语义关联由用户的本机实际试跑验证。

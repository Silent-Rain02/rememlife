---
name: rememlife-pet
description: Create an optional RememLife page companion on explicit request, or package an existing Codex pet. Use only the user's pet brief and nominated files.
---

# RememLife 桌宠

**DSH 内制作。** 用户从「设置 → 桌宠 → 在 DSH 制作」启动时，对话已经给出唯一的本机收件 ZIP 路径。这个地址仅供此作品交付，不是可扫描的目录。只有用户发送制作请求后才开始，不附带日记、聊天、设备画像或其他私人资料。

1. 如果形象不明确，问一个问题：“你想让什么样的小家伙待在页面里？” 已给出形象就直接沿用。只使用本次提供的描述或参考图。先确认当前 DSH 会话确有图像生成能力、可访问本地脚本与收件位置；若图像服务会外发参考图或产生额外费用，先说明并征求同意。缺少能力时明确指出，改走下文 ZIP 路线，不自动安装、切换供应商或伪造图集。
2. 加载随插件注册的 **hatch-pet**。它的 resourceBase 是随包官方目录；将它当作 SKILL_DIR，使用其中的 scripts/ 与 references/。如果存在同名覆盖版本，可以从本适配 skill 的 resourceBase 的同级 hatch-pet/ 定位固定随包版本。按原版流程完成形象、动作行、接触表预览、逐行动作和透明度验收。不要用程序画图代替官方流程要求的图像生成，不要将 QA 材料带入成品。临时制作目录属于此次工作，不要写到个人档案或收件目录。将该任务的 CODEX_HOME 指向隔离的制作目录，避免安装到真实 Codex 宠物库；不要删除工具保存在共享目录的原始图像。
3. 用本适配 skill 的脚本从**这一只**合格成品打包；使用参数列表传入实际路径，示意如下（把两处资源目录替换为本宿主提供的真实路径）：
   ```text
   python "<rememlife-pet resourceBase>/scripts/pack_pet.py" --pet-dir "<这次输出的单只宠物目录>" --output "<用户草稿里的完整 ZIP 收件路径>"
   ```
   脚本仅打包 pet.json 与它指定的图集，不扫描其他目录；目标已存在时不覆盖。只有脚本确实成功后才能告诉用户：“回到 RememLife → 设置 → 桌宠，点接收成品。” 若制作机器与 DSH 宿主不共享文件系统，把 ZIP 交给用户在设置中手动选取，不宣称已送达。**接收只加入宠物库**；是否启用或换下当前桌宠由用户自己选。
4. 已有 Codex ZIP：直接使用「设置 → 桌宠 → 导入并显示」，不需要模型。只有宠物目录时，请用户指定它，然后按步骤 3 打包到其指定的空闲 ZIP 位置。无需扫描 CODEX_HOME，不应用任何档案内容。

固定格式：pet.json 的 id、displayName、description、spritesheetPath 与同目录静态 PNG/WebP；192×208 单格，8 列、9 或 11 行；ZIP/图集各不超过 8 MiB。外观制作规范见随包 hatch-pet/references/codex-pet-contract.md。

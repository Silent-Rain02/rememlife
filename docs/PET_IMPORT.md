# Codex 桌宠兼容

## 用户流程

RememLife 不设默认宠物。桌宠只属于你，不是 Logo。所有控制在 **设置 → 桌宠**；首页与时间线只展示已启用的小伙伴。大小与关闭状态保存在本浏览器，原文阅读、设置或弹窗打开时不占位置。

- **已有 ZIP**：点「导入并显示」并选择文件；校验且图片可解码后立即显示。切换时先预览，再选「小巧」或「标准」。点「关闭」会持续关闭；「移除」仅删除 DSH 宠物库里的副本。
- **在 DSH 制作**：点「在 DSH 制作」，打开未发送的原生对话草稿（不会覆盖已有草稿）。发送后只告诉 Agent 想要的形象。具备图像生成、脚本执行及同机文件访问的 DSH 会话可直接使用随包的 hatch-pet 制作、验收和打包。制作完成后回设置点「接收成品」；只加入本机库，不自动启用。远程工作区和宿主不共享文件时，取回 ZIP 再手动导入；缺少图像工具时也可用 Codex 制作后导入，无须更换档案的整理模型。

## 随包制作与收件

[官方 hatch-pet](../skills/hatch-pet/UPSTREAM.md) 随插件固定版本分发（Apache-2.0），原始文件、脚本和许可保留不改。DSH 同时注册 `hatch-pet` 与 [`rememlife-pet`](../skills/rememlife-pet/SKILL.md)，提供可解析脚本的本机资源位置；后者增加标准库 ZIP 交付脚本。不安装图像服务、不自动发送对话、不把档案内容交给生成工具。使用云端图像工具时，依该工具的费率和隐私约定。

每个 DSH 宿主一次一个待接收任务，插件只在主动开始时分配随机文件名。收件地址位于 DSH 设置目录的独立宠物库，不读日记目录。收件只读这个文件，拒绝符号链接、硬链接、非普通文件与超限资源，复用普通 ZIP 导入验证；校验失败不会替换已启用宠物。任务可跨插件/宿主重启继续或在设置中取消。不会扫描 Codex/下载目录，不会删除原始创作素材。上游版本定义 8×9；导入器额外兼容 8×11，展示 idle / waving / running 状态。

## 包结构与兼容上限

```text
pet.zip
  pet.json
  spritesheet.webp
```

`pet.json` 为包含 id、displayName、description、spritesheetPath 的对象，`spritesheetPath` 指向同目录单个 PNG/WebP 文件。8 列 × 9/11 行、每格 192×208；透明背景由制作流程保证。ZIP/图集各至多 8 MiB，本机宠物库至多 24 只。仅接受必要的两份文件（加可选上级目录记录）；不要把原图、GIF、制作日志、隐藏文件或脚本一并压缩。只支持静态 PNG 和静态 WebP；PNG 校验受限解压像素流，WebP 宿主检查结构/尺寸、实际浏览器负责解码，不保证画面艺术质量或每帧语义正确。导入器不执行任何数据，不通用解压，不允许包路径决定写入位置，按内容哈希存储；相同内容重复导入不会覆盖。宿主路径与 UI 状态不写入日记。

上游规范：[Codex Pet Contract](https://github.com/openai/skills/blob/main/skills/.curated/hatch-pet/references/codex-pet-contract.md) · [Animation Rows](https://github.com/openai/skills/blob/main/skills/.curated/hatch-pet/references/animation-rows.md)。

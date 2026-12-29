---
name: rememlife-pet
description: 用户主动要求制作、导入或更换 RememLife 桌宠时，使用兼容 Codex hatch-pet 的本地资源流程；不接触私人记忆。
---

# RememLife · 自定义桌宠

先区分用户有现成 ZIP、只有 Codex 生成的目录，还是想从零制作。

- 已有 ZIP：请用户在 RememLife 的「设置目录 → 桌宠」导入；不需要重新生成、不需要上传远程服务。导入或切换新宠物后默认为关闭。用户自行选择显示大小或关闭。
- 已有 Codex 桌宠目录：`CODEX_HOME/pets/<id>/`（未设置 CODEX_HOME 时通常为用户目录 `.codex/pets/<id>/`）。只在用户指定或明确同意时查看该宠物目录；不要扫描全部家目录。将 `pet.json` 和它的 `spritesheetPath` 指定的 PNG/WebP 原样打入一个 ZIP（归档根目录或同一层宠物文件夹）；不要把生成过程、照片、日记、配置、密钥或其他文件混入。可使用 Python 标准库 `zipfile` 或系统压缩工具。ZIP 和单张图均不超过 8 MiB。
- 从零制作：随 RememLife 源码提供 OpenAI 公开 Apache-2.0 `skills/hatch-pet/`，包含官方制作指引、脚本和许可。若在 Codex 宿主，使用其已安装的 `hatch-pet` 和 `imagegen`；若未安装，可在用户明确要求下，将随包官方 skill 目录复制到 Codex 的 skills 目录，注意不要覆盖已有更新版本。如果 DSH 本身没有合适图像生成工具，说明限制并交给 Codex 生成，而非假装支持或让路由自动使用私人记忆。制作只使用用户指定的形象和参考图，遵循原 skill 的视觉验收流程。完成后按上一条打包。

资源约定：`pet.json` 的字段为 `id`、`displayName`、`description`、`spritesheetPath`。支持 192×208 单格的 8 列、9 行（1536×1872）或 11 行（1536×2288）透明 PNG/WebP。只从包内读取指定的图片；拒绝脚本、链接和危险路径。用户可以直接导入，无需模型读取 ZIP。浏览器中的展示模式和宠物选择只作用于个人页面，宠物不是品牌图标，不读取档案、不发送提示、不模拟情绪分析、不自动联网。

上游公开规范：https://github.com/openai/skills/blob/main/skills/.curated/hatch-pet/references/codex-pet-contract.md

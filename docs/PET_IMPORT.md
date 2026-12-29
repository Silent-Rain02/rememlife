# Codex 桌宠兼容

## 用户流程

RememLife 不设品牌图标，桌宠是独立、可关的用户资源。Codex 的 `hatch-pet` 通常输出 `${CODEX_HOME:-$HOME/.codex}/pets/<id>/`，含 `pet.json` 和 `spritesheet.webp`（或 PNG）。将这两份文件打包到 ZIP 根目录或同一个单层目录；也可直接使用满足此结构的 Codex ZIP。打开 RememLife「设置目录 → 桌宠 → 导入桌宠 ZIP」，选择显示方式。资源留在 DSH 宿主；选择/大小保存于当前浏览器，未导入不显示。可重新选择或删除；删除需确认，只删除 RememLife 的副本，不修改 Codex 原文件。

## 制作 skill

[`skills/hatch-pet`](../skills/hatch-pet/UPSTREAM.md) 包含从 OpenAI 公共仓库取得的完整制作 skill（Apache-2.0，固定 commit，保留原许可与脚本）。可复制到 Codex 的 `skills/hatch-pet` 并按它的图像工具与验收流程使用；已有较新的版本不覆盖。DSH 注册的 `rememlife-pet` 为简洁适配入口，解释制作、已有目录打包、导入及授权边界，不自动安装/启用图像生成服务或扫描目录。公开上游的这份版本描述 8×9。导入器额外支持 8×11，扩展图集的前 9 行保持兼容；当前插件用前三种相关状态：idle（0 行）、waving（3 行）、running（7 行），不冒充任务情绪或生成对话。

## 包结构与兼容上限

```text
pet.zip
  pet.json
  spritesheet.webp
```

`pet.json` 为包含 id、displayName、description、spritesheetPath 的对象，`spritesheetPath` 指向同目录单个 PNG/WebP 文件。8 列 × 9/11 行、每格 192×208；透明背景由制作流程保证。ZIP/图集各至多 8 MiB，本机宠物库至多 24 只。仅接受必要的两份文件（加可选上级目录记录）；不要把原图、GIF、制作日志、隐藏文件或脚本一并压缩。只支持静态 PNG 和静态 WebP；PNG 校验受限解压像素流，WebP 宿主检查结构/尺寸、实际浏览器负责解码，不保证画面艺术质量或每帧语义正确。导入器不执行任何数据，不通用解压，不允许包路径决定写入位置，按内容哈希存储；相同内容重复导入不会覆盖。宿主路径与 UI 状态不写入日记。

上游规范：[Codex Pet Contract](https://github.com/openai/skills/blob/main/skills/.curated/hatch-pet/references/codex-pet-contract.md) · [Animation Rows](https://github.com/openai/skills/blob/main/skills/.curated/hatch-pet/references/animation-rows.md)。

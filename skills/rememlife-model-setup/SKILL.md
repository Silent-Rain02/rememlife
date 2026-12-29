---
name: rememlife-model-setup
description: 用户主动要求为 RememLife 配置本机模型时，检查宿主硬件和现有本机服务，提出可执行的低成本方案。
---

# RememLife · 选一个适合本机的整理模型

用于用户主动配置整理方式时。目标是「用这台机器上已有的合适模型，或明确说目前没有」，不是带用户填表或安装一套环境。

1. 先用 `rememlife_model_inspect`。返回 DSH **宿主**（不一定是网页所在设备）的操作系统、CPU 线程、可用内存、可见 NVIDIA 显存，以及最多三个真实目录中的对话型号。工具不扫描局域网、不翻目录、不开服务、不下载模型、不推理。工具输出可能随 DSH 当前会话发给其模型服务；绝不附带日记、对话、画像、密钥或私人路径。不要索取 API key。
2. 优先已加载的合适中文对话模型，再考虑可安全加载的已安装型号。区分当前上下文和理论上限；短材料可从 4k 试起；现有画像材料最长约 12k–16k 字符（不等同 token），批量优先实际已配置 ≥16k token 上下文、先选一份试跑。上下文未知或较小不应直接建议批量。固定 ping 只证明连接且可返回文本，不测容量/质量；冷启动超过 30 秒可在服务端先加载后重试。显存/内存要给系统、KV cache 与上下文留余量，统一内存不要重复相加。CPU-only 优先较小的量化模型；少量空闲内存不等于没有可回收内存。未识别的 GPU 不等于没有 GPU。模型 ID、量化、上下文来自目录；不要发明 ID、把模型尺寸当吞吐或宣称输出质量必然好。运行时可能使用容器内资源或连接上游；回环可达并不证明纯离线。
3. 有把握就对工具刚返回的一个 candidateKey 调 `rememlife_model_propose`，只给一条选择及理由。工具**只提出**。指引用户回到「模型设置」看建议，自己点「测试并使用」：会向显示的宿主回环服务发固定 ping，可能占用内存进行首次加载；测试非空且原设置未改变才保存，不会开始整理。不允许用其他工具绕过确认写入配置。不要要求用户把地址或名称再抄一遍。
4. 没找到时说明「这个宿主、这些预设端口没有可推荐项」，不是「电脑不支持」。先保留规则模式；若用户已在 DSH 选择模型，可在模型设置里点「使用 DSH 当前模型」；可能走云端并计费，整理私人内容仍须逐次授权。用户明确想新装模型后再另谈下载大小、服务和存储；绝不自动安装、拉取、开机自启或切云。手动地址只在用户明确需要时用高级设置。
5. 跨平台补充只在必要且用户允许检查宿主时用：Windows 用 `Get-Command ollama,lms,llama-server -ErrorAction SilentlyContinue | Select-Object Name`、`Get-CimInstance Win32_ComputerSystem | Select-Object TotalPhysicalMemory,NumberOfLogicalProcessors`；Linux 用 `grep -E '^(MemTotal|MemAvailable):' /proc/meminfo` 与 `getconf _NPROCESSORS_ONLN`；macOS 用 `sysctl -n hw.memsize`、`sysctl -n hw.logicalcpu`、`uname -m`。已安装 NVIDIA 驱动时可用 `nvidia-smi --query-gpu=memory.total,memory.free --format=csv,noheader,nounits`。不要导出全量环境变量、序列号、用户目录、模型配置、进程参数或任意日志。不要为检查而运行会启动应用的 CLI。

预设：Ollama 识别 [已下载目录](https://docs.ollama.com/api/tags) 和 [当前加载](https://docs.ollama.com/api/ps)；LM Studio 区分 [本地模型和 loaded_instances](https://lmstudio.ai/docs/developer/rest/list)，可用 GUI 管理；[llama.cpp server](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) 适合已有 GGUF、CPU/混合或 Metal 部署，接口请用非路径别名。应用只查询这三个默认回环服务。其他已部署且兼容 OpenAI chat 的回环端口可从高级设置接入；目录无条目、旧版 LM Studio、鉴权服务或不同容器网络不会自动识别；不要建议关闭认证。不主动选择明确标记 cloud/remote 的型号；无法排除顶层服务是代理，所以最终由用户判断。


更多进阶路径（只在已有部署或用户明确希望安装时）：Apple Silicon 可考虑 [MLX-LM](https://github.com/ml-explore/mlx-lm)，使用 Metal/统一内存；Linux/WSL 上 Nvidia/AMD/Intel GPU 有更高吞吐批量需求时考虑 [vLLM](https://docs.vllm.ai/en/stable/getting_started/installation/gpu/)（Windows 原生不支持，需适配 WSL）；这些不在自动探测三种预设的已验证范围中。只有服务经用户确认实际监听 DSH 宿主可达的回环地址，且兼容 chat completions 时再考虑高级设置。不要自动部署、不把 WSL 宿主环回当作跨系统可达性的证明。

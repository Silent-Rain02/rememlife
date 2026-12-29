# 语音回忆：复用 DSH 原生输入
**在 DSH 会话里讲，先得到可以修改的一段文字。** RememLife 不另写录音器，不读麦克风、不监听、不使用浏览器云端 Web Speech API。没有语音也可以完整使用文字回忆流程。

## 路径与隐私
1. 从 RememLife 的「用语音聊 → 打开 DSH 语音设置」去宿主详情，或手动进入 DSH 侧栏「插件 → 语音输入」。这是官方 0.3.0-rc.4 中的实验性可选 bundle，默认关闭。RememLife 不替你启用、登录或下载模型。
2. 为私人日记启用后，把识别器显式设成 **SenseVoiceSmall (INT8) 本地识别**；在首次缺少权重时，由你点击「下载并准备」。切勿将「自动」等同于本地：当前有 DeepSeek 账号或 API key 时，自动模式优先使用 DeepSeek 云端识别，录音会离开宿主且可能产生费用。本机画像路由不控制语音识别器。
3. 到 DSH 原生对话的输入框，点模型选择器与发送按钮之间的麦克风，第一次由你授权设备权限。点停止后转写到草稿，核对再发送；取消或 Esc 丢弃本次录音。不要期待直接在旧版访谈表单内出现原生麦克风。详情页的设备预览可能申请权限/显示输入电平；打开插件说明不等于开始对话或提交语音。
4. **区分录音、文字、存档。** 本地识别发生在运行 DSH 的主机（浏览器和宿主不一定同一台机器）；经 DSH 服务传给该宿主的音频与「只留在浏览器」不同。转写不自动发消息也不自动存日记，点发送后文字照常进入当前 DSH 会话，可能交给登录的云端模型；整理进 RememLife 是单独的写入意图，不是按录音键就归档。

## 维修与验收
- 浏览器麦克风需 HTTPS 或环回地址，并有浏览器和系统设备许可。找不到麦克风时先检查宿主版本、插件状态和选择的服务是否就绪，而不是建议开启系统权限或配置外部付费 Key 作为默认路径。
- 本地引擎在宿主 CPU 上运行 SenseVoiceSmall ONNX 与 Silero VAD；默认由宿主管理 `DSH_HOME/speech-to-text/sensevoice`，不需要 Python，不由 RememLife 安装或访问。源文件路径与 API 密钥不进入回忆 starter。
- 确认麦克风录音、文字正确率及真实 Windows 声卡需本人实机试。插件不模拟本机 ASR 已准备，不声称提供实时字幕、语音合成、唤醒词或常听。
- 能力参考：官方指定版本 [语音 bundle](https://www.npmjs.com/package/@deepseek-ai/dsh-experimental-voice-input-bundle/v/0.3.0-rc.4)、[原生浏览器控件](https://www.npmjs.com/package/@deepseek-ai/dsh-experimental-client-ui-voice-input/v/0.3.0-rc.4) 与 [SenseVoice 后端](https://www.npmjs.com/package/@deepseek-ai/dsh-experimental-speech-to-text-sensevoice/v/0.3.0-rc.4) 的 `README.zh.md` 及 npm 源码。设置跳转使用与官方 `src/client/mount.ts` 相同的可选 `pluginNavigation.openBundle()` 服务；缺失保留手动路径。

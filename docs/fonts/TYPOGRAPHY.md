# 字体与离线呈现

- 固定中文主标题、入口标题和 RememLife 字标使用 **RememLife Folio Display Bold**，由 Noto Serif CJK SC Bold 2.003 的简体中文字体派生。宋体的粗细笔画区分固定标题与正文，不改变正文的可读字号。该 49,048 字节的 WOFF2 仅覆盖 237 个码位（固定界面用字、基本拉丁字母、标点），不是完整中文字库。
- `--dl-display`：上述标题字库 + `--dl-serif`；`--dl-serif`：真实日记原文和动态标题使用 RememLife Folio Text Regular（源自 Noto Serif CJK SC Regular）；包含 GB 2312 一级全部 **3,755 个常用汉字**、基本 Latin 字母和中英文标点，共 3,892 个码位，1,332,372 字节。极少见的字按字符回退到可用系统字，例如思源宋体、Noto Serif CJK SC、宋体-简、Windows 宋体等。字体根据机器安装情况和字形逐字回退；缺少中文系统字体时，未包含的字不能保证显示。不要把小标题字库设成整页或日记正文的默认字库。
- `--dl-sans`：导航、表单和说明随操作系统，Windows 常见匹配是 Segoe UI / 微软雅黑，macOS 为系统无衬线 / 苹方，Linux 可使用 Noto Sans CJK SC。系统字体**不**随插件分发。
- 两个 WOFF2 注册于 DSH 0.3.0-rc.4 原生同源静态资源路由（见官方安装包 @deepseek-ai/dsh-client-modules/src/assets.ts），按需载入，文件名包含内容修订值，可缓存；没有将二进制塞进 JavaScript，也不依赖字体 CDN。任一字体载入失败时，立即使用系统回退，后续可切换。用户人名、日记、最近聊天都不参与制字，也不会发往字体服务。字表之外的字因平台不同而异。新增固定的显示标题需要更新白名单，字体本身不承载文本、按钮名称或可访问性语义。

## 源与授权

- [Noto CJK 官方仓库](https://github.com/notofonts/noto-cjk) · [2.003 发布](https://github.com/notofonts/noto-cjk/releases/tag/Serif2.003) · [Serif/LICENSE](https://github.com/notofonts/noto-cjk/blob/main/Serif/LICENSE)。
- 原字体名称 Noto Serif CJK SC Regular/Bold，版本 2.003。派生字体另行命名；复制字体时请保留 [OFL.txt](OFL.txt)。插件源代码许可证不覆盖本字体。
- 构建来源：Debian 系统包 `fonts-noto-cjk`，`/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc` SC face 2；该文件 SHA-256 `1505ee3b9c0890fae6302ee0e9c6fd74d690f4a55a6ace1d9944f3f6352d622d`。
- 复现：维护者环境 Python 3 + fontTools 4.57.0 + Brotli 1.1.0；从仓库根目录运行 `python3 docs/fonts/make-folio-font.py /path/to/NotoSerifCJK-Bold.ttc --check`。去掉 `--check` 可以刷新 lib/assets 内字库及 lib/client.js 内的内容修订 URL，无需更改 DSH 运行环境。
- 派生 Display WOFF2 SHA-256：`238a1ee258bf0733335c67639232e6464a3db4851904d9faad6347749b666fbf`。固定字表、构建脚本、授权均在本目录；未打包完整原字体。
- 阅读字库使用同版本 NotoSerifCJK-Regular.ttc（SHA-256：5d9c31a059600193c9d7968a998bde886ccdc77e934006ad243b41794c496a7d）；Python 同样运行 `docs/fonts/make-reader-font.py /path/to/NotoSerifCJK-Regular.ttc --check`。派生 Text WOFF2 SHA-256：b4eb2f336d08124562278c19ffa2c6111c6cc546a40d896c3a8734ac8abf5356。两个字体文件合计 1,381,420 字节，JavaScript 只写同源路径。

# RememLife · Reconstruct Your Life

把日记、聊天和零散回忆整理成一份**由你改写的生活档案**。想起一个人，可以打开 TA 的卡片，回看一起经历的事；想不起某件事的具体日期，也可以只记「那年秋天」。

例如，虚构演示库里有一条十一月的记录「和林夏吵架」。时间线里能看到缘由，也能展开出处核对。记得事情和草稿写的不一样？改的是档案，不是那天的日记。

[先试演示](#用虚构日记试一次) · [安装图形界面](#在-deepseek-harness-中打开档案) · [哪些内容会离开本机](#隐私与模型) · [开发指引](AGENTS.md)

![DSH 中的档案扉页：左侧回看或修订一件往事，右侧补写回忆、导入聊天、翻人物卡或查看画像。截图使用虚构资料。](docs/screenshots/archive-home.png)

## 用虚构日记试一次

已经装好插件？在 DSH 侧栏点 **RememLife → 先看虚构示例**。不必选择自己的文件夹，也不必先生成画像。若想实际编辑和保存，请另选一个资料目录；预览本身不写盘。

也可以只用 **Node.js 20+** 和 Git 试用 CLI，不装依赖、不用 API Key：

```sh
git clone https://github.com/Silent-Rain02/rememlife.git dsh-rememlife
cd dsh-rememlife
node lib/cli.js run --in demo --out demo/output-rules --config demo/rememlife.config.json
node lib/cli.js verify --in demo --out demo/output-rules
```

打开 `demo/output-rules/timeline.jsonl`，找到十一月的事件，按 `evidence.file` 回到 `demo/raw/` 的原文。另有 `relationships.json`（人物与关系）、`profile.md`（规则画像草稿）、`open_questions.md`（待核对的线索）和 `run_meta.md`（运行记录）。**引文核对通过，只代表引文找得到，不代表日期、关系或解释一定正确。**

## 在 DeepSeek Harness 中打开档案

1. 在**运行 DSH 的那台电脑**克隆本仓库，按上例保存在 `dsh-rememlife` 目录。插件面向 DSH 0.3.x 的 Web 界面。CLI 的 Node 20 下限不等于宿主要求；例如 DSH 0.3.0-rc.4 的 Node 约束是 `^24.22.3 || >=26.13.1`。
2. 在已有 DSH 安装上链接插件（示例中的目录换成你本机的绝对路径）：

   ```sh
   dsh plugin --profile web add "link:/absolute/path/to/dsh-rememlife"
   ```

   本地链接目录末级名称请保留为 `dsh-rememlife`，否则宿主可能把目录名当成另一个插件。Windows 上路径可写成 `"link:C:/Projects/dsh-rememlife"`。重启同一个 Web profile（启动命令 `dsh --profile web`），在侧栏底部点 **RememLife**。若提示版本不兼容，先核对宿主和插件依赖，不要强行跳过警告。
3. 输入**已有的资料目录**。想试编辑，先复制仓库的 `demo/` 到临时目录，填副本的绝对路径。使用自己的资料时，把 Markdown 或纯文本日记放在独立目录的 `raw/` 下，填写其**父目录**，不要填整个主目录。还没写日记？已有的空文件夹也能开档。规则结果默认写在 `output-rules/`；打开已有结果不会仅因查看而重新生成。
4. 在**扉页**展开「查看原文出处」，有记错的地方点「修订这件事」。也可以点「换一段往事」或「翻翻人物卡」。没有大事但已有人物时，可以直接翻开人物卡；两者都没有时，从「写下第一段回忆」开始。

### 想做什么，从哪里进去

| 想做的事 | 怎么做 | 会留下什么 |
|---|---|---|
| 想起一个人 | 在「人物」或「关系图谱」点 TA，核对关系和出处，补上你的印象 | 人物卡上的编辑；两个入口看到的是同一人 |
| 记下一个转折 | 在「时间线」记一件大事或修改记录。不确定哪天就填月份或时段 | 一条可编辑的事件，不改原日记 |
| 补一段当时没写的事 | 从扉页点「补写一段回忆」，挑个话题，一次答一问，可以跳过或提前结束 | 保存到「回忆」。要放上时间线，再确认事件草稿 |
| 整理一段旧对话 | 点「导入一段聊天」，选择已导出的 TXT / CSV / JSON | 导入后在「回忆」定位到新记录；撤掉会移进该来源目录的 `.trash/`，不撤回已有导出或备份 |
| 想看看自己，或捋清不确定的事 | 在「画像」手写或生成可修改的叙述；在「待确认」核对线索 | 你自己的画像和审阅标记。标记已确认不会替你更正原文 |

人物卡、时间线的手改和画像分别保存在资料目录的 `rememlife-edits.json` 与 `rememlife-personas.json`，重跑规则不会覆盖这两个文件。当前规则人物和事件使用顺序 ID，大幅调整输入或人物配置后，请重新核对手改内容是否仍对应原来的人和事。**不要直接编辑 `output-rules/` 留作唯一副本**，其中的同名文件会在下次抽取时重写。迁移时，保留原资料、人物配置、`interviews/`、`chat/` 和两个编辑文件；审阅标记另存于 DSH 状态目录。

## 隐私与模型

- **规则、回忆向导和聊天解析无需模型。** 浏览器把选中的聊天文本交给当前的 DSH 宿主解析并保存，访谈存入 `interviews/`，聊天存入 `chat/`。若 DSH 在远程机器上运行，资料和生成文件就位于那台机器上；“离线规则”不等于“只在浏览器里处理”。使用受信任的本地宿主。
- **画像默认用本地草稿。** 勾选「使用已配置的模型」并生成时，整理材料可能包含人名、关系、事件、源自原文的片段和补充回答，会发送给该模型的服务端，可能产生费用。不希望发送就保持未勾选，或直接手写。模型不可用时可回退为规则稿。模型写的描述不是你的自述，也不是对第三方的诊断或打分。
- DSH 默认模型或本机配置的 OpenAI 兼容接口可用于可选画像（见[画像提示词](docs/PERSONA_PROMPTS.md)）。凭据及 `$DSH_HOME/rememlife/` 下的本地配置不要进仓库。只用虚构或脱敏资料截图、报错、开 issue。

## 命令行和其他 Agent

想让其他 Agent 整理同一份资料？从 [SKILL.md](SKILL.md) 进入，按同一套 CLI 操作。DSH 也提供 `rememlife_run`、`rememlife_verify`、`rememlife_compare` 三个工具。宿主是否将工具返回的内容发送给模型，取决于所用 Agent，和本地 CLI 不同。

- `init` 生成人物候选配置。核对姓名、别名和关系后，用 `run --config` 指定该文件。规则可能误认代词或同名人物。
- `run` 写出五份文件；`verify` 检查规则输出的结构、枚举、引文与措辞，不替用户验证手工编辑。
- `compare` 比较两份兼容格式的输出。运行 `node lib/cli.js --help` 可查看参数。

更多：[输入与输出格式](docs/SCHEMA.md) · [规则如何形成推断](docs/LENSES.md) · [产品定位](docs/VISION.md) · [维护与测试](AGENTS.md) · [MIT License](LICENSE)

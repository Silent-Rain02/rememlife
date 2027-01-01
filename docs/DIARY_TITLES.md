# 日记标题整理

原始日记的标题由作者写下，很多只是日期（`20260720`、`2026.11.23｜`）或过于宽泛的题目。时间线和日记列表需要一个能让人回想起正文的短标题，但它不改写原始日记，也不覆盖原题。

在档案根目录放一份可选的只读投影 `diary-titles.json`（与 `manifest.json` 并列，不进入 `raw/`）。模块在时间线、日记列表、出处链接、原文页标题和日记搜索中优先显示这份概括标题；原题仍用于日记日期推断，原文正文也完整保留。

## 文件格式

```json
{
  "schema": "rememlife/diary-titles-v1",
  "titles": [
    {
      "file": "raw/01_2026.12.20｜冬至.md",
      "source_sha256": "…",
      "title": "和林夏视频期待她来访，提醒自己直接说出期待"
    }
  ]
}
```

- `file` 是相对档案的原文路径（与 `loadDiary` 的 `notes[].file` 一致）。
- `source_sha256` 是规范化后的日记全文（UTF-8、去 BOM、换行统一为 LF）的 SHA-256。内容变化后该条标题自动失效并回退到原题，不会错配到新内容。
- `title` 为 4–30 字的概括标题；同一批标题不重复原题，也不写成只有日期。
- 文件缺失、格式错误、超长或被符号链接替换时，整份投影按不存在处理；不影响原有的日记读取与原文搜索。

## 本机生成

使用同一套“冻结输入 → 显式模型调用 → 校验 → 导出”流程，工具在 `lib/diary-titles/`，Python 3 标准库、无额外依赖。输入只包含当前档案的原始日记文本；远端调用必须先确认数据去向并显式加 `--allow-remote-text`，密钥只放在环境变量。

```bash
python lib/diary-titles/diary_titles.py prepare --archive "D:/private/my-archive" --run "D:/private/diary-titles-run-001"
python lib/diary-titles/diary_titles.py infer --run "D:/private/diary-titles-run-001" \
  --endpoint "https://api.deepseek.com/chat/completions" --model deepseek-flash \
  --allow-remote-text --max-output 32768 --timeout 900
python lib/diary-titles/diary_titles.py export --run "D:/private/diary-titles-run-001" \
  --archive "D:/private/my-archive" --out "D:/private/diary-titles.json"
```

- `prepare` 拒绝超过 200,000 字符的输入，不做静默截断；`infer` 读取环境变量 `REMEMLIFE_API_KEY`。
- 也可由本机 Agent 读取运行目录的 `prompt.txt` 与 `input.json` 后，用 `import --run … --response …` 导入完整 JSON；`export` 会核对输入、提示词、响应和当前日记内容的哈希。
- 导出不覆盖已有文件；确认内容后由本机 Agent 保留旧版本再替换档案根目录的 `diary-titles.json`。
- 可选 `--abbreviations` 指向本机 JSON（形如 `{"wzx":"某某"}`），把标题里的独立首字母缩写换成显示名；只改展示文字，映射文件留本机。
- 模型输出是概括，需本机抽看确认语义；结构校验只保证覆盖、长度与格式，不证明标题质量。

页面打开与刷新只读取本地文件，不调用模型。此投影不写回正式时间线、人物、画像或旧 `timeline.jsonl`。

#!/usr/bin/env python3
"""Local diary title projection, stdlib only. Reads raw diaries; never edits them."""
import argparse, hashlib, json, os, pathlib, re, sys, urllib.error, urllib.parse, urllib.request

SCHEMA = "rememlife/diary-titles-v1"
RUN_SCHEMA = "rememlife/diary-titles-run/v1"
PROMPT_FILE = pathlib.Path(__file__).with_name("prompt.txt")
MAX_READ = 8 * 1024 * 1024
MAX_PROJECTION = 256 * 1024
TITLE_MAX = 30
RESERVED = {"readme.md", "agents.md", "agent.md", "skill.md", "profile.md", "open_questions.md", "run_meta.md"}
# Literal safeguards only: context and authorization must be independently reviewed.
PRIVATE = re.compile(
    r"(?<!\d)1[3-9]\d{9}(?!\d)|(?<!\d)\d{16,19}(?!\d)|"
    r"[\w.+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|"
    r"(?:密码|口令|验证码|身份证号|银行卡号|内推码|详细地址|收件人)\s*[:：]|"
    r"验证码\s*(?:是|为)?\s*\d{4,8}|"
    r"\b(?:sk|sk-proj)-[A-Za-z0-9_-]{16,}\b|\bgh[pousr]_[A-Za-z0-9]{18,}\b|\bAKIA[A-Z0-9]{16}\b", re.I)
DATE_ONLY = re.compile(r"^[\d\s年月日./\-:：]+$")
ABBREV_TOKEN = re.compile(r"^[A-Za-z][A-Za-z0-9]{1,9}$")


def text_valid(v, n):
    return isinstance(v, str) and bool(v.strip()) and "\x00" not in v and len(v) <= n and not any(ord(c) < 32 for c in v)


def need(ok, s):
    if not ok:
        raise ValueError(s)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def json_bytes(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode()


def read_bytes(path, limit=MAX_READ):
    p = pathlib.Path(path)
    need(p.is_file() and p.stat().st_size <= limit, "missing file or input exceeds size cap")
    return p.read_bytes()


def read_json(path, limit=MAX_READ):
    return json.loads(read_bytes(path, limit).decode("utf-8-sig"))


def write_new(path, data):
    p = pathlib.Path(path)
    need(not p.exists(), f"refusing to overwrite {p.name}")
    p.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(str(p), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)


def original_title(raw_text, basename, manifest):
    if basename in manifest and manifest[basename]:
        return str(manifest[basename])[:160]
    body = raw_text
    if raw_text.startswith("---\n"):
        end = raw_text.find("\n---", 4)
        if end != -1:
            fm = raw_text[4:end]
            m = re.search(r"^title:\s*(.+)$", fm, re.M)
            if m:
                return m.group(1).strip().strip("'\"" )[:160]
            body = raw_text[end + 4:].lstrip("\n")
    first = next((l.strip() for l in body.split("\n") if l.strip()), "")
    heading = re.sub(r"^#+\s*", "", first).rstrip("｜| ").strip()
    return (heading or basename)[:160]


def discover(archive):
    root = pathlib.Path(archive).resolve()
    need(root.is_dir() and not root.is_symlink(), "archive directory not found")
    raw_dir = root / "raw"
    use_raw = raw_dir.is_dir() and not raw_dir.is_symlink()
    base = raw_dir if use_raw else root
    prefix = "raw/" if use_raw else ""
    manifest = {}
    try:
        rows = json.loads((root / "manifest.json").read_bytes().decode("utf-8-sig"))
        if isinstance(rows, list):
            for row in rows:
                if isinstance(row, dict) and isinstance(row.get("file"), str) and isinstance(row.get("title"), str):
                    manifest[pathlib.PurePosixPath(row["file"].replace("\\", "/")).name] = row["title"]
    except Exception:
        pass
    entries = []
    for p in sorted(base.iterdir(), key=lambda x: x.name.lower()):
        if not p.is_file() or p.is_symlink() or p.suffix.lower() not in (".md", ".txt"):
            continue
        if p.name.lower() in RESERVED:
            continue
        b = p.read_bytes()
        need(len(b) <= MAX_READ, "diary exceeds size cap")
        text = b.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
        entries.append({
            "file": prefix + p.name,
            "original_title": original_title(text, p.name, manifest),
            "text": text,
            "source_sha256": sha(text.encode("utf-8")),
        })
    return root, entries


def prepare(a):
    root, entries = discover(a.archive)
    need(entries, "no diaries found")
    need(a.max_input_chars > 0, "max input must be positive")
    payload = {"diaries": [{"file": e["file"], "original_title": e["original_title"], "text": e["text"]} for e in entries]}
    data = json_bytes(payload)
    need(len(data) <= MAX_READ, "prepared input exceeds byte cap")
    need(len(data.decode("utf-8")) <= a.max_input_chars, "input exceeds explicit char budget; split reviewed packets, no silent clipping")
    prompt = read_bytes(PROMPT_FILE, 256 * 1024)
    run = pathlib.Path(a.run)
    need(not run.exists(), "run already exists; use new isolated directory")
    manifest = {
        "schema": RUN_SCHEMA,
        "input_sha256": sha(data),
        "prompt_sha256": sha(prompt),
        "total_diaries": len(entries),
        "files": [{"file": e["file"], "source_sha256": e["source_sha256"]} for e in entries],
    }
    run.mkdir(mode=0o700, parents=True)
    write_new(run / "input.json", data)
    write_new(run / "prompt.txt", prompt)
    write_new(run / "manifest.json", json_bytes(manifest))
    print(json.dumps({"diaries": len(entries), "chars": len(data.decode("utf-8"))}, ensure_ascii=False))


def open_run(run):
    run = pathlib.Path(run)
    m = read_json(run / "manifest.json")
    p = read_bytes(run / "prompt.txt", 256 * 1024)
    b = read_bytes(run / "input.json")
    need(m.get("schema") == RUN_SCHEMA and sha(b) == m.get("input_sha256") and sha(p) == m.get("prompt_sha256"), "input/prompt freeze mismatch")
    return run, m, p, b, json.loads(b)


def validate_response(obj, payload):
    need(isinstance(payload, dict) and isinstance(payload.get("diaries"), list) and payload["diaries"], "invalid prepared input")
    by_file = {d["file"]: d for d in payload["diaries"]}
    need(isinstance(obj, dict) and set(obj) == {"titles"} and isinstance(obj["titles"], list), "response must contain titles only")
    items = obj["titles"]
    need(len(items) == len(by_file), "one title is required for each diary")
    seen = set()
    for item in items:
        need(isinstance(item, dict) and set(item) == {"file", "title"}, "invalid title item fields")
        f = item["file"]
        need(isinstance(f, str) and f in by_file and f not in seen, "unknown or duplicate diary file")
        seen.add(f)
        t = item["title"]
        need(text_valid(t, TITLE_MAX) and t == t.strip(), "title missing, oversized or containing control characters")
        need(len(t) >= 4, "title too short")
        need(not PRIVATE.search(t), "title may contain sensitive literal material")
        need(not DATE_ONLY.match(t), "title must summarize the diary, not repeat a date")
        need(t != str(by_file[f]["original_title"]).strip(), "title repeats the raw original title")
    need(seen == set(by_file), "missing diary titles")
    return {"titles": len(items)}


def load_abbreviations(path):
    raw = read_json(path, 64 * 1024)
    need(isinstance(raw, dict) and raw, "abbreviation map needs a non-empty JSON object")
    out = {}
    for key, value in raw.items():
        need(isinstance(key, str) and ABBREV_TOKEN.fullmatch(key), "invalid abbreviation token")
        need(text_valid(value, 160) and not PRIVATE.search(value), "invalid abbreviation replacement")
        need(key.lower() not in out, "duplicate abbreviation")
        out[key.lower()] = value
    return out


def narrative_text(value, abbrevs):
    for key in sorted(abbrevs or {}, key=len, reverse=True):
        value = re.sub(r"(?<![A-Za-z0-9_])" + re.escape(key) + r"(?![A-Za-z0-9_])", lambda m: abbrevs[key], value, flags=re.I)
    return value


def import_response(a):
    run, m, p, b, payload = open_run(a.run)
    obj = read_json(a.response)
    stats = validate_response(obj, payload)
    response = json_bytes(obj)
    write_new(run / "response.json", response)
    write_new(run / "response-meta.json", json_bytes({"source": "manual-agent-import", "response_sha256": sha(response), "input_sha256": sha(b), "prompt_sha256": sha(p)}))
    print(json.dumps(stats, ensure_ascii=False))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kw):
        return None


def infer(a):
    run, m, p, b, payload = open_run(a.run)
    need(not (run / "response.json").exists() and not (run / "response-meta.json").exists(), "response already exists")
    u = urllib.parse.urlsplit(a.endpoint)
    need(a.max_output > 0 and a.timeout > 0, "output/time budgets must be positive")
    local = u.hostname in {"127.0.0.1", "localhost", "::1"}
    need(bool(u.hostname) and not u.username and not u.password and not u.fragment and not u.query and u.path.endswith("/chat/completions") and ((local and u.scheme in {"http", "https"}) or (u.scheme == "https" and a.allow_remote_text)), "endpoint must be explicit loopback or HTTPS with --allow-remote-text")
    key = os.environ.get(a.key_env, "")
    need(local or key, "remote endpoint requires key in named environment variable")
    request_body = {"model": a.model, "messages": [{"role": "system", "content": p.decode("utf-8")}, {"role": "user", "content": b.decode("utf-8")}], "max_tokens": a.max_output, "stream": False}
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    request = urllib.request.Request(a.endpoint, data=json_bytes(request_body), headers=headers, method="POST")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with opener.open(request, timeout=a.timeout) as f:
        body = f.read(MAX_READ + 1)
        need(len(body) <= MAX_READ, "API response exceeds limit")
    api = json.loads(body)
    choices = api.get("choices")
    need(isinstance(choices, list) and len(choices) == 1, "expected exactly one choice")
    choice = choices[0]
    need(choice.get("finish_reason") == "stop", "incomplete model output; refusing import")
    content = choice.get("message", {}).get("content")
    need(isinstance(content, str), "missing response text")
    obj = json.loads(content)
    stats = validate_response(obj, payload)
    response = json_bytes(obj)
    write_new(run / "response.json", response)
    write_new(run / "response-meta.json", json_bytes({"source": "explicit-chat-completions", "model": a.model, "reported_model": api.get("model"), "finish_reason": "stop", "response_sha256": sha(response), "input_sha256": sha(b), "prompt_sha256": sha(p), "usage": api.get("usage")}))
    print(json.dumps(stats, ensure_ascii=False))


def export(a):
    run, m, p, b, payload = open_run(a.run)
    root, current = discover(a.archive)
    manifest_files = {x["file"]: x["source_sha256"] for x in m.get("files", [])}
    need(manifest_files and set(manifest_files) == {e["file"] for e in current} and all(manifest_files[e["file"]] == e["source_sha256"] for e in current), "diary archive changed; rerun prepare")
    response = read_bytes(run / "response.json")
    meta = read_json(run / "response-meta.json")
    need(meta.get("response_sha256") == sha(response) and meta.get("input_sha256") == sha(b) and meta.get("prompt_sha256") == sha(p), "response freeze mismatch")
    obj = json.loads(response)
    validate_response(obj, payload)
    abbrevs = load_abbreviations(a.abbreviations) if a.abbreviations else None
    order = {d["file"]: i for i, d in enumerate(payload["diaries"])}
    titles = []
    for item in sorted(obj["titles"], key=lambda x: order[x["file"]]):
        t = narrative_text(item["title"], abbrevs) if abbrevs else item["title"]
        need(text_valid(t, TITLE_MAX) and t == t.strip() and not PRIVATE.search(t), "invalid title after mapping")
        titles.append({"file": item["file"], "source_sha256": manifest_files[item["file"]], "title": t})
    projection = {"schema": SCHEMA, "titles": titles}
    data = json_bytes(projection)
    need(len(data) <= MAX_PROJECTION, "projection exceeds size cap")
    write_new(a.out, data)
    print(json.dumps({"titles": len(titles)}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("prepare")
    f.add_argument("--archive", required=True)
    f.add_argument("--run", required=True)
    f.add_argument("--max-input-chars", type=int, default=200000)
    f.set_defaults(func=prepare)
    f = sub.add_parser("import")
    f.add_argument("--run", required=True)
    f.add_argument("--response", required=True)
    f.set_defaults(func=import_response)
    f = sub.add_parser("infer")
    f.add_argument("--run", required=True)
    f.add_argument("--endpoint", required=True)
    f.add_argument("--model", required=True)
    f.add_argument("--key-env", default="REMEMLIFE_API_KEY")
    f.add_argument("--allow-remote-text", action="store_true")
    f.add_argument("--max-output", type=int, default=16384)
    f.add_argument("--timeout", type=int, default=600)
    f.set_defaults(func=infer)
    f = sub.add_parser("export")
    f.add_argument("--run", required=True)
    f.add_argument("--archive", required=True)
    f.add_argument("--out", required=True)
    f.add_argument("--abbreviations", help="optional local JSON mapping of initials to display names")
    f.set_defaults(func=export)
    a = parser.parse_args()
    a.func(a)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, OSError, urllib.error.URLError) as e:
        # Avoid leaking private response bodies or authentication material in errors.
        if isinstance(e, (urllib.error.URLError, json.JSONDecodeError, KeyError, TypeError, OSError)):
            print(type(e).__name__, file=sys.stderr)
        else:
            print(str(e), file=sys.stderr)
        sys.exit(2)

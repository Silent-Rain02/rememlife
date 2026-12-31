"""Export a validated StrongDirect v1 run into a private archive reading package.
No model call, no write into diary, timeline, portrait or raw chat files.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys

PROMPT_SHA = "687423a47e0ca1e9d163a32d35ef5daf48b22b71ff01a627baf5209456090397"
MODES = {"stated", "intended", "attributed", "uncertain", "opinion"}
MAX = 8 * 1024 * 1024

def require(ok, message):
    if not ok:
        raise ValueError(message)

def load(p):
    require(p.is_file() and not p.is_symlink() and p.stat().st_size <= MAX, "来源文件缺失、过大或不安全")
    return json.loads(p.read_bytes())

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def token(s):
    return hashlib.sha256(s.encode("utf-8")).hexdigest()[:24]

def load_abbreviations(p):
    # Local optional map: pinyin initials -> display name, e.g. {"wzx": "..."}.
    data = load(p)
    require(isinstance(data, dict) and data, "缩写映射须为非空 JSON 对象")
    out = {}
    for key, value in data.items():
        require(isinstance(key, str) and re.fullmatch(r"[A-Za-z][A-Za-z0-9]{1,9}", key)
                and isinstance(value, str) and value.strip() and len(value) <= 160, "缩写映射条目格式错误")
        require(key.lower() not in out, "缩写映射存在重复键")
        out[key.lower()] = value
    return out

def with_abbreviations(text, abbrevs):
    for key in sorted(abbrevs, key=len, reverse=True):
        text = re.sub(r"(?<![A-Za-z0-9_])" + re.escape(key) + r"(?![A-Za-z0-9_])",
                      lambda m: abbrevs[key], text, flags=re.I)
    return text

def output(run, chosen, abbrevs=None):
    manifest = load(run / "manifest.json")
    require(manifest.get("version") == 1 and manifest.get("prompt_sha256") == PROMPT_SHA, "仅支持冻结 StrongDirect v1 运行")
    entries = manifest.get("windows")
    require(isinstance(entries, list), "运行清单格式错误")
    known = set()
    for e in entries:
        wid=e.get("id")
        require(isinstance(wid,str) and re.fullmatch(r"w\d{6}",wid) and wid not in known,"窗口编号错误")
        known.add(wid)
    require(chosen <= known if chosen else True,"指定的窗口不存在")
    messages, events, pending = {}, [], []
    for entry in entries:
        wid = entry["id"]
        if chosen and wid not in chosen:
            continue
        wpath=run/"windows"/f"{wid}.json"
        w=load(wpath)
        require(sha(wpath)==entry["sha256"] and w["window_id"]==wid,"窗口版本已变化")
        rpath=run/"responses"/f"{wid}.json"
        if not rpath.exists():
            pending.append(wid)
            continue
        r=load(rpath)
        require(r.get("window_sha256")==entry["sha256"] and r.get("prompt_sha256")==PROMPT_SHA,"响应与窗口版本不匹配")
        require((r.get("origin")=="api" and r.get("finish_reason")=="stop") or (r.get("origin")=="manual_import" and r.get("finish_reason") is None),"模型响应未完整结束")
        rows=[json.loads(line) for line in w["input"].splitlines() if line]
        ids=[row["id"] for row in rows]
        require(ids==w["visible_ids"] and len(ids)==len(set(ids)) and [row["id"] for row in rows if row["scope"]=="core"]==w["core_ids"],"来源编号或覆盖不匹配")
        data=json.loads(r["content"])
        require(isinstance(data,dict) and set(data)=={"events"} and isinstance(data["events"],list),"模型结果格式错误")
        for row in rows:
            message={k:row[k] for k in ("id","conversation_id","time","speaker","text")}
            require(message["id"] not in messages or messages[message["id"]]==message,"重叠原文不一致")
            messages.setdefault(message["id"],message)
        for idx,e in enumerate(data["events"],1):
            require(set(e)=={"title","statements"} and isinstance(e["title"],str) and e["title"].strip() and isinstance(e["statements"],list) and bool(e["statements"]),"事件结构错误")
            ev_id="chat-"+token(entry["sha256"]+":"+sha(rpath)+":"+str(idx))
            statements=[]
            cores=set(w["core_ids"])
            for j,s in enumerate(e["statements"],1):
                require(set(s)=={"subject","stated_by","modality","event_time","text","evidence"} and s["modality"] in MODES and isinstance(s["evidence"],list) and s["evidence"] and set(s["evidence"])<=set(ids),"陈述结构或来源错误")
                require(all(isinstance(s[k],str) and s[k].strip() for k in ("subject","stated_by","text")) and (s["event_time"] is None or isinstance(s["event_time"],str)),"陈述字段错误")
                text_fields = {k: with_abbreviations(s[k], abbrevs) for k in ("subject","stated_by","text")} if abbrevs else {}
                statements.append({"id":ev_id+":"+str(j),**s,**text_fields,"evidence":list(dict.fromkeys(s["evidence"]))})
            require(any(cores.intersection(s["evidence"]) for s in statements),"纯邻接候选不进入档案")
            actual_times={s["event_time"] for s in statements if s["modality"]=="stated" and s["event_time"]}
            events.append({"id":ev_id,"title":with_abbreviations(e["title"],abbrevs) if abbrevs else e["title"],"event_time":next(iter(actual_times)) if len(actual_times)==1 else None,"visibility":"staged","statements":statements})
    require(not pending,"选定窗口尚未完成，请选已完成的窗口再导出")
    require(len(events)<=2000 and len(messages)<=20000,"试读包过大，请选择少量完整窗口，勿截断")
    return {"schema":"rememlife/chat-reading-v1","messages":list(messages.values()),"events":events}

def apply_review(data, review):
    # Optional explicit output from a human-reviewed mapping. Merely running
    # a model does not approve data. Links are rechecked by the DSH host.
    require(isinstance(review,dict) and isinstance(review.get("events"),list),"核对文件格式错误")
    events={e["id"]:e for e in data["events"]}
    seen=set()
    for r in review["events"]:
        eid=r.get("id")
        require(eid in events and eid not in seen,"核对编号不存在或重复")
        seen.add(eid); e=events[eid]
        require(r.get("visibility") in ("staged","timeline"),"核对状态错误")
        e["visibility"]=r["visibility"]
        if "event_time" in r:
            require(r["event_time"] is None or r["event_time"] in {s["event_time"] for s in e["statements"]},"标注时间需来自对应陈述；不明确可留空")
            e["event_time"]=r["event_time"]
        if "link" in r:
            l=r["link"];require(isinstance(l,dict) and set(l)=={"timeline_id","diary_file","diary_quote","supplements"} and isinstance(l["supplements"],list) and set(l["supplements"])<={s["id"] for s in e["statements"]},"关联对象或细节无效")
            e["link"]=l

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",required=True,type=Path)
    p.add_argument("--archive",required=True,type=Path)
    p.add_argument("--window",action="append",default=[])
    p.add_argument("--reviewed",type=Path,help="仅在用户核对并明确允许加入时间线后指定")
    p.add_argument("--replace",action="store_true",help="明确保留旧文件备份后替换展示包")
    p.add_argument("--abbreviations",type=Path,help="可选本机缩写映射 JSON：首字母缩写 → 显示名")
    a=p.parse_args()
    root=a.archive.resolve(strict=True); require(root.is_dir(),"档案目录不存在")
    abbrevs = load_abbreviations(a.abbreviations) if a.abbreviations else None
    data=output(a.run.resolve(strict=True),set(a.window),abbrevs)
    if a.reviewed: apply_review(data,load(a.reviewed))
    raw=(json.dumps(data,ensure_ascii=False,indent=2)+"\n").encode()
    require(len(raw)<=MAX,"试读包超过 8 MiB，请显式选择更少窗口")
    directory=root/"chat-memory"
    require(not directory.is_symlink(),"读取目录不得为符号链接")
    directory.mkdir(exist_ok=True)
    file=directory/"reading.json"
    require(not file.is_symlink(),"展示包不得为符号链接")
    if file.exists():
        require(a.replace,"展示包已经存在；保留原稿，需要明确 --replace")
        old=file.read_bytes();back=directory/("reading-"+hashlib.sha256(old).hexdigest()[:16]+".json")
        if not back.exists():
            with back.open("xb") as f:f.write(old)
    temp=directory/(".reading-"+token(os.urandom(20).hex())+".tmp")
    try:
        with temp.open("xb") as f:f.write(raw)
        os.replace(temp,file)
    finally:
        if temp.exists():temp.unlink()
    print(f"本机阅读包：{len(data['events'])} 个片段，{len(data['messages'])} 条原文；未自动写入正式档案。")
if __name__=="__main__":
    try:main()
    except (ValueError,OSError,KeyError,TypeError) as err:print(str(err),file=sys.stderr);sys.exit(2)

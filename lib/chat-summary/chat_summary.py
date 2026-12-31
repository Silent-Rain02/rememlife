#!/usr/bin/env python3
"""Private chat reading projection, stdlib only. Never writes to reading.json or a formal archive."""
import argparse, hashlib, json, os, pathlib, re, sys, urllib.error, urllib.parse, urllib.request
from collections import Counter

SCHEMA = "chat-memory-summary/v1"
FACETS = {"role","experience","preference","activity","relationship","self_report","change"}
MODS = {"stated","intended","attributed","uncertain","opinion"}
PROMPT_FILE = pathlib.Path(__file__).with_name("prompt.txt")
PROMPT_ANCHORED = pathlib.Path(__file__).with_name("prompt_anchored.txt")
MAX_READ = 8 * 1024 * 1024
MAX_SUMMARY = 4 * 1024 * 1024
ID_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,128}$")
# Literal safeguards only: context and authorization must also be independently reviewed.
PRIVATE = re.compile(
    r"(?<!\d)1[3-9]\d{9}(?!\d)|(?<!\d)\d{16,19}(?!\d)|"
    r"[\w.+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|"
    r"(?:密码|口令|验证码|身份证号|银行卡号|内推码|详细地址|收件人)\s*[:：]|"
    r"验证码\s*(?:是|为)?\s*\d{4,8}|"
    r"\b(?:sk|sk-proj)-[A-Za-z0-9_-]{16,}\b|\bgh[pousr]_[A-Za-z0-9]{18,}\b|\bAKIA[A-Z0-9]{16}\b",re.I)
def text_valid(v,n):
    return isinstance(v,str) and bool(v.strip()) and "\x00" not in v and len(v.encode("utf-16-le"))//2<=n
def id_valid(v):
    return text_valid(v,160) and not any(ord(c)<32 for c in v)
def die(s): raise ValueError(s)
def need(ok, s):
    if not ok: die(s)
def sha(b): return hashlib.sha256(b).hexdigest()
def json_bytes(obj): return (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode()
def read_bytes(path,limit=MAX_READ):
    p=pathlib.Path(path)
    need(p.is_file() and p.stat().st_size<=limit, "missing file or input exceeds size cap")
    return p.read_bytes()
def read_json(path,limit=MAX_READ): return json.loads(read_bytes(path,limit).decode("utf-8-sig"))
def canonical_reading(path):
    return read_bytes(path).decode("utf-8-sig").replace("\r\n","\n").replace("\r","\n").encode()
def write_new(path,data):
    p=pathlib.Path(path); need(not p.exists(),f"refusing to overwrite {p.name}")
    p.parent.mkdir(parents=True,exist_ok=True)
    fd=os.open(str(p),os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"wb") as f: f.write(data)
def validate_people(people):
    need(isinstance(people,list) and 1<=len(people)<=200,"invalid people roster")
    ids=set(); owners=0
    for p in people:
        need(isinstance(p,dict) and set(p)=={"person_id","display_name","is_owner"},"invalid person")
        pid=p["person_id"]; need(isinstance(pid,str) and ID_RE.fullmatch(pid) and pid not in ids,"invalid/duplicate person_id")
        need(text_valid(p["display_name"],160) and not PRIVATE.search(p["display_name"]) and type(p["is_owner"]) is bool,"invalid or sensitive person metadata")
        ids.add(pid); owners+=int(p["is_owner"])
    need(owners==1,"exactly one owner must be explicitly mapped")
    return ids
def load_messages(raw):
    d=json.loads(raw)
    need(isinstance(d,dict) and d.get("schema")=="rememlife/chat-reading-v1" and isinstance(d.get("messages"),list), "invalid reading/messages")
    messages=d["messages"]; need(1<=len(messages)<=20000,"reading cap is 1..20k messages")
    originals={}
    for m in messages:
        need(isinstance(m,dict) and id_valid(m.get("id")) and text_valid(m.get("conversation_id"),250)
             and text_valid(m.get("speaker"),160) and text_valid(m.get("text"),20000)
             and (m.get("time") is None or text_valid(m.get("time"),120)),"malformed message")
        need(m["id"] not in originals,"duplicate message id")
        originals[m["id"]]=m
    return originals
def generate_identities(a):
    originals=load_messages(canonical_reading(a.reading))
    pairs=sorted({(m["conversation_id"],m["speaker"]) for m in originals.values()})
    owner_pairs=set()
    if a.owner_speaker is not None:
        owner_pairs.update(k for k in pairs if k[1]==a.owner_speaker)
        need(owner_pairs,"explicit owner speaker not present")
    for raw_pair in a.owner_pair:
        pair=json.loads(raw_pair)
        need(isinstance(pair,list) and len(pair)==2 and all(isinstance(x,str) for x in pair) and tuple(pair) in pairs,"invalid owner-pair, expected existing [conversation_id,speaker]")
        owner_pairs.add(tuple(pair))
    need(owner_pairs,"provide explicit owner identity from verified exporter mapping")
    roster=[{"person_id":"owner","display_name":a.owner_name,"is_owner":True}]; aliases=[]
    counts=Counter(s for c,s in pairs if (c,s) not in owner_pairs)
    rank=Counter()
    for conv,speaker in pairs:
        pid="owner" if (conv,speaker) in owner_pairs else "p-"+sha(json_bytes([conv,speaker]))[:32]
        if pid!="owner":
            name=speaker
            if counts[speaker]>1 or speaker==a.owner_name:
                rank[speaker]+=1; suffix="（会话 "+str(rank[speaker])+"）"
                while len((name+suffix).encode("utf-16-le"))//2>160: name=name[:-1]
                name+=suffix
            roster.append({"person_id":pid,"display_name":name,"is_owner":False})
        aliases.append({"conversation_id":conv,"speaker":speaker,"person_id":pid})
    validate_people(roster)
    write_new(a.out,json_bytes({"people":roster,"aliases":aliases}))
    print(json.dumps({"people":len(roster),"source_speaker_pairs":len(pairs)},ensure_ascii=False))
def prepare(a):
    raw=canonical_reading(a.reading); originals=load_messages(raw)
    need(a.max_input_chars>0,"max input must be positive")
    people=read_json(a.identities)
    need(isinstance(people,dict) and set(people)=={"people","aliases"}, "identity map needs people/aliases")
    roster=people["people"]; ids=validate_people(roster); aliases={}
    need(isinstance(people["aliases"],list),"invalid aliases")
    for x in people["aliases"]:
        need(isinstance(x,dict) and set(x)=={"conversation_id","speaker","person_id"},"alias fields invalid")
        key=(x["conversation_id"],x["speaker"]); need(text_valid(key[0],250) and text_valid(key[1],160) and key not in aliases and x["person_id"] in ids,"invalid/duplicate alias")
        aliases[key]=x["person_id"]
    exclusions=set(a.exclude_id); redactions=read_json(a.redactions) if a.redactions else {}
    need(isinstance(redactions,dict) and all(id_valid(k) and text_valid(v,20000) for k,v in redactions.items()),"redactions must be {message_id:reviewed_safe_text}")
    need(exclusions.isdisjoint(redactions) and (exclusions|set(redactions))<=set(originals),"bad omitted/redacted IDs")
    visible=[]; withheld=[]
    for mid,m in originals.items():
        key=(m["conversation_id"],m["speaker"])
        need(key in aliases,"unmapped speaker; use explicit source-scoped aliases, not name merging")
        if mid in exclusions:
            withheld.append(mid); continue
        safe=redactions.get(mid,m["text"])
        if PRIVATE.search(safe):
            withheld.append(mid); continue
        visible.append({"id":mid,"conversation_id":m["conversation_id"],"time":m.get("time"),"person_id":aliases[key],"text":safe})
    need(visible,"no visible messages")
    body={"people":roster,"messages":visible}
    if a.candidate_anchors:
        # Prior event groups are pointers only. Their old labels/text/stated modalities
        # never enter the second model prompt or constitute evidence of truth.
        eligible={m["id"] for m in visible} - set(redactions)
        groups=[]; seen=set()
        events=json.loads(raw).get("events",[])
        need(isinstance(events,list) and len(events)<=2000,"invalid candidate group source")
        for event in events:
            need(isinstance(event,dict) and isinstance(event.get("statements"),list),"invalid candidate group")
            refs=[]
            for statement in event["statements"]:
                need(isinstance(statement,dict) and isinstance(statement.get("evidence"),list) and all(id_valid(x) and x in originals for x in statement["evidence"]),"invalid prior pointer")
                refs.extend(x for x in statement["evidence"] if x in eligible)
            group=list(dict.fromkeys(refs)); key=frozenset(group)
            if group and key not in seen:
                groups.append(group); seen.add(key)
        body["candidate_evidence_groups"]=groups
    payload=json_bytes(body)
    need(len(payload)<=MAX_READ,"prepared input exceeds byte cap")
    need(len(payload.decode())<=a.max_input_chars,"input exceeds explicit char budget; split reviewed packets, no silent clipping")
    run=pathlib.Path(a.run); need(not run.exists(),"run already exists; use new isolated directory")
    prompt=read_bytes(PROMPT_ANCHORED if a.candidate_anchors else PROMPT_FILE,256*1024)
    manifest={"schema":"chat-memory-summary-run/v1","reading_sha256":sha(raw),"input_sha256":sha(payload),"prompt_sha256":sha(prompt),"total_messages":len(originals),"visible_messages":len(visible),"withheld_ids":withheld,"redacted_ids":[i for i in redactions if i not in withheld]}
    run.mkdir(mode=0o700,parents=True)
    write_new(run/"input.json",payload); write_new(run/"prompt.txt",prompt); write_new(run/"manifest.json",json_bytes(manifest))
    print(json.dumps({k:v for k,v in manifest.items() if not k.endswith("_ids")},ensure_ascii=False))
def open_run(run):
    run=pathlib.Path(run); m=read_json(run/"manifest.json")
    p=read_bytes(run/"prompt.txt",256*1024); b=read_bytes(run/"input.json")
    need(m.get("schema")=="chat-memory-summary-run/v1" and sha(b)==m.get("input_sha256") and sha(p)==m.get("prompt_sha256"),"input/prompt freeze mismatch")
    return run,m,p,b,json.loads(b)
def check_string(v,n,label):
    need(text_valid(v,n) and not PRIVATE.search(v), label+" missing/oversized or potentially sensitive")
def check_time(v):
    need(v is None or (text_valid(v,120) and not PRIVATE.search(v)),"invalid/sensitive event_time")
def check_evidence(ev,valid):
    need(isinstance(ev,list) and 1<=len(ev)<=200 and all(id_valid(x) for x in ev) and len(set(ev))==len(ev) and set(ev)<=valid,"invalid/unknown/duplicate evidence IDs")
def validate_response(obj,payload):
    need(isinstance(obj,dict) and set(obj)=={"episodes","portraits"},"response must have episodes and portraits only")
    people=payload["people"]; ids=validate_people(people); rawids={m["id"] for m in payload["messages"]}
    eps=obj["episodes"]; portraits=obj["portraits"]
    need(isinstance(eps,list) and len(eps)<=500 and isinstance(portraits,list) and len(portraits)<=len(ids),"invalid output arrays")
    for e in eps:
        need(isinstance(e,dict) and set(e)=={"title","summary","event_time","person_ids","evidence"},"invalid episode fields")
        check_string(e["title"],250,"title"); check_string(e["summary"],2000,"summary"); check_time(e["event_time"])
        p=e["person_ids"]; need(isinstance(p,list) and 1<=len(p)<=30 and all(isinstance(x,str) for x in p) and len(set(p))==len(p) and set(p)<=ids,"invalid episode people")
        check_evidence(e["evidence"],rawids)
    seen=set()
    for q in portraits:
        need(isinstance(q,dict) and set(q)=={"person_id","overview","items"},"invalid portrait fields")
        pid=q["person_id"]; need(isinstance(pid,str) and pid in ids and pid not in seen,"unknown/duplicate portrait subject")
        seen.add(pid); need(q["overview"] is None,"overview must be null in evidence-first v1")
        need(isinstance(q["items"],list) and 1<=len(q["items"])<=50,"invalid portrait items")
        for x in q["items"]:
            need(isinstance(x,dict) and set(x)=={"facet","text","modality","event_time","evidence"},"invalid portrait item fields")
            need(x["facet"] in FACETS and x["modality"] in MODS,"invalid facet/modality")
            check_string(x["text"],2000,"portrait text"); check_time(x["event_time"]); check_evidence(x["evidence"],rawids)
    need(len(json_bytes({"schema":SCHEMA,"reading_sha256":"0"*64,"people":people,**obj}))<=MAX_SUMMARY,"summary exceeds 4MiB limit")
    return {"episodes":len(eps),"portraits":len(portraits),"items":sum(len(p["items"]) for p in portraits)}
ABBREV_TOKEN = re.compile(r"^[A-Za-z][A-Za-z0-9]{1,9}$")
def load_abbreviations(path):
    raw=read_json(path,64*1024)
    need(isinstance(raw,dict) and raw,"abbreviation map needs a non-empty JSON object")
    out={}
    for key,value in raw.items():
        need(isinstance(key,str) and ABBREV_TOKEN.fullmatch(key),"invalid abbreviation token")
        need(text_valid(value,160) and not PRIVATE.search(value),"invalid abbreviation replacement")
        need(key.lower() not in out,"duplicate abbreviation")
        out[key.lower()]=value
    return out
def narrative_text(value,names,abbrevs=None):
    for pid in sorted(names,key=len,reverse=True):
        value=re.sub(r"(?<![A-Za-z0-9_])"+re.escape(pid)+r"(?![A-Za-z0-9_])",lambda m: names[pid],value)
    for key in sorted(abbrevs or {},key=len,reverse=True):
        value=re.sub(r"(?<![A-Za-z0-9_])"+re.escape(key)+r"(?![A-Za-z0-9_])",lambda m: abbrevs[key],value,flags=re.I)
    return value
def humanize(obj,people,abbrevs=None):
    names={p["person_id"]:p["display_name"] for p in people}
    return {"episodes":[{**e,"title":narrative_text(e["title"],names,abbrevs),"summary":narrative_text(e["summary"],names,abbrevs)} for e in obj["episodes"]],
            "portraits":[{**q,"items":[{**x,"text":narrative_text(x["text"],names,abbrevs)} for x in q["items"]]} for q in obj["portraits"]]}
def import_response(a):
    run,m,p,b,payload=open_run(a.run)
    obj=read_json(a.response); stats=validate_response(obj,payload)
    response=json_bytes(obj); write_new(run/"response.json",response)
    write_new(run/"response-meta.json",json_bytes({"source":"manual-agent-import","response_sha256":sha(response),"input_sha256":sha(b),"prompt_sha256":sha(p)}))
    print(json.dumps(stats,ensure_ascii=False))
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kw): return None
def infer(a):
    run,m,p,b,payload=open_run(a.run)
    need(not (run/"response.json").exists() and not (run/"response-meta.json").exists(),"response already exists")
    u=urllib.parse.urlsplit(a.endpoint)
    need(a.max_output>0 and a.timeout>0,"output/time budgets must be positive")
    local=u.hostname in {"127.0.0.1","localhost","::1"}
    need(bool(u.hostname) and not u.username and not u.password and not u.fragment and not u.query and u.path.endswith("/chat/completions") and ((local and u.scheme in {"http","https"}) or (u.scheme=="https" and a.allow_remote_text)), "endpoint must be explicit loopback or HTTPS with --allow-remote-text")
    key=os.environ.get(a.key_env,"")
    need(local or key,"remote endpoint requires key in named environment variable")
    request_body={"model":a.model,"messages":[{"role":"system","content":p.decode()},{"role":"user","content":b.decode()}],"max_tokens":a.max_output,"stream":False}
    headers={"Content-Type":"application/json"}
    if key: headers["Authorization"]="Bearer "+key
    request=urllib.request.Request(a.endpoint,data=json_bytes(request_body),headers=headers,method="POST")
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
    with opener.open(request,timeout=a.timeout) as f:
        body=f.read(MAX_READ+1)
        need(len(body)<=MAX_READ,"API response exceeds limit")
    api=json.loads(body)
    choices=api.get("choices"); need(isinstance(choices,list) and len(choices)==1,"expected exactly one choice")
    choice=choices[0]; need(choice.get("finish_reason")=="stop","incomplete model output; refusing import")
    content=choice.get("message",{}).get("content"); need(isinstance(content,str),"missing response text")
    obj=json.loads(content); stats=validate_response(obj,payload)
    response=json_bytes(obj); write_new(run/"response.json",response)
    write_new(run/"response-meta.json",json_bytes({"source":"explicit-chat-completions","model":a.model,"reported_model":api.get("model"),"finish_reason":"stop","response_sha256":sha(response),"input_sha256":sha(b),"prompt_sha256":sha(p),"usage":api.get("usage")}))
    print(json.dumps(stats,ensure_ascii=False))
def export(a):
    run,m,p,b,payload=open_run(a.run)
    need(sha(canonical_reading(a.reading))==m["reading_sha256"],"reading snapshot changed; regenerate")
    response=read_bytes(run/"response.json"); meta=read_json(run/"response-meta.json")
    need(meta.get("response_sha256")==sha(response) and meta.get("input_sha256")==sha(b) and meta.get("prompt_sha256")==sha(p),"response freeze mismatch")
    obj=json.loads(response); validate_response(obj,payload)
    abbrevs=load_abbreviations(a.abbreviations) if a.abbreviations else None
    presented=humanize(obj,payload["people"],abbrevs); stats=validate_response(presented,payload)
    summary={"schema":SCHEMA,"reading_sha256":m["reading_sha256"],"people":payload["people"],**presented}
    serialized=json_bytes(summary); need(len(serialized)<=MAX_SUMMARY,"summary exceeds 4MiB limit")
    write_new(a.out,serialized); print(json.dumps(stats,ensure_ascii=False))
def run():
    parser=argparse.ArgumentParser(description=__doc__); sub=parser.add_subparsers(dest="cmd",required=True)
    f=sub.add_parser("identities"); f.add_argument("--reading",required=True); f.add_argument("--owner-speaker"); f.add_argument("--owner-pair",action="append",default=[]); f.add_argument("--owner-name",default="我"); f.add_argument("--out",required=True); f.set_defaults(func=generate_identities)
    f=sub.add_parser("prepare"); f.add_argument("--reading",required=True); f.add_argument("--identities",required=True); f.add_argument("--run",required=True); f.add_argument("--exclude-id",action="append",default=[]); f.add_argument("--redactions"); f.add_argument("--max-input-chars",type=int,default=200000); f.add_argument("--candidate-anchors",action="store_true",help="opt-in candidate evidence ID groups; no previous summaries"); f.set_defaults(func=prepare)
    f=sub.add_parser("import"); f.add_argument("--run",required=True); f.add_argument("--response",required=True); f.set_defaults(func=import_response)
    f=sub.add_parser("infer"); f.add_argument("--run",required=True); f.add_argument("--endpoint",required=True); f.add_argument("--model",required=True); f.add_argument("--key-env",default="REMEMLIFE_API_KEY"); f.add_argument("--allow-remote-text",action="store_true"); f.add_argument("--max-output",type=int,default=16384); f.add_argument("--timeout",type=int,default=600); f.set_defaults(func=infer)
    f=sub.add_parser("export"); f.add_argument("--run",required=True); f.add_argument("--reading",required=True); f.add_argument("--out",required=True); f.add_argument("--abbreviations",help="optional local JSON mapping of initials to display names"); f.set_defaults(func=export)
    a=parser.parse_args(); a.func(a)
if __name__=="__main__":
    try: run()
    except (ValueError,TypeError,KeyError,OSError,urllib.error.URLError) as e:
        # Avoid leaking private response bodies or authentication material in errors.
        if isinstance(e, (urllib.error.URLError, json.JSONDecodeError, KeyError, TypeError, OSError)):
            print(type(e).__name__,file=sys.stderr)
        else: print(str(e),file=sys.stderr)
        sys.exit(2)


"""Stage C step 3: classify each consolidated event's evidence window.

The classifier sees ordered original messages, never a pre-written summary.
Subject, modality, status, time and slot are bounded choices; the program maps
evidence ids to global message_id, enforces privacy/grounding, and builds
scoped state versions (explicit completion/correction only).
"""
import concurrent.futures
import json
import os
import random
import re
import sys
import threading
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PIPELINE = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, PIPELINE)
import p1_anchor as A
import p1_extract as P
import p2_classify as C2
import p2_subjects as S
import c2_episodes as C2E

ENDPOINT = C2.ENDPOINT
MODEL = C2.MODEL
KEY = C2.KEY
DB = os.path.join(HERE, 'chat_memory_episodes.sqlite')
SYSTEM = open(os.path.join(HERE, 'prompt_claim.txt'), encoding='utf-8').read()
MODALITIES = {'stated', 'intended', 'uncertain', 'attributed', 'question'}
STATUSES = {'done', 'ongoing', 'planned', 'cancelled', 'unknown'}
SLOTS = {'住处', '工作', '学业', '长期目标', '关系', '成果', '决定', 'none'}
LAYERS = {'facts', 'context'}
STATEFUL = {'住处', '工作', '学业', '长期目标'}
COMPLETE_STATUS = {'done', 'cancelled'}
# Evidence-based modality guards (replace the blanket C2 kind -> intended downgrade).
DONE_VERB = re.compile(
    r'约面了|面完|面了|投了|投递了|入职了|搬完|搬了|签了|定了|发了|中了|挂了|'
    r'辞了|离职了|转正了|过了|拿到了|收到|结束了|完成了'
)
PLAN_MARK = re.compile(
    r'等(?:她|他|我|你)?|约好|约了|打算|准备|说好|走之前|生日来找我|估计\d|'
    r'(?:\d+\s*月)?\d+\s*[号日]\s*(?:走|来|去|吃饭|见面|结束|回|毕业|入职)'
)
OCCUR_VERB = re.compile(r'开会|开了|讲了|强调|拉个会|举的反例|约谈|参加了|讨论过|宣布|确认了|整改|整顿')
DECIDE_EXEC = re.compile(r'那就|就投|投这个吧|就这么定|就这么办|就选这个')
THIRD_PRONOUN = re.compile(r'(?:她|他|对方|TA|ta)(?:说|表示|提到|讲|提议|建议)')
SUGGEST = re.compile(r'吧|呗|要不|建议|提议|可以试试')
SELF_ACT = re.compile(r'^\s*(?:我|自己)(?:要|想|打算|准备|去|入职|投|面|报|签|搬|买|说)?')
NUM_EN = re.compile(r'\d+(?:\.\d+)?|[A-Za-z][A-Za-z0-9.+-]{1,}')
LOCK = threading.Lock()
STAT = {'calls': 0, 'parse_fail': 0, 'facts': 0, 'context': 0,
        'usage': {'prompt_tokens': 0, 'completion_tokens': 0}, 'ms': 0}


def call_cloud(user, max_tokens=700, timeout=90):
    payload = {
        'model': MODEL, 'temperature': 0, 'max_tokens': max_tokens,
        'thinking': {'type': 'disabled'},
        'messages': [{'role': 'system', 'content': SYSTEM}, {'role': 'user', 'content': user}],
    }
    req = urllib.request.Request(ENDPOINT, data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
                                 headers={'content-type': 'application/json', 'authorization': 'Bearer ' + KEY})
    delay = 2.0
    for attempt in range(7):
        t = time.time()
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                data = json.loads(r.read().decode('utf-8'))
            return {'text': data['choices'][0]['message']['content'] or '',
                    'usage': data.get('usage', {}), 'ms': int((time.time() - t) * 1000)}
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == 6:
                raise
        except (urllib.error.URLError, TimeoutError, OSError):
            if attempt == 6:
                raise
        time.sleep(delay + random.random())
        delay = min(delay * 2, 45)


def build_prompt(ev, msgs, seq, names, sp_map):
    ids = ev['evidence']
    lo, hi = min(seq[m] for m in ids), max(seq[m] for m in ids)
    src = ev['source_id']
    around = [m for m, s in seq.items()
              if m.startswith(src + ':') and lo - 2 <= s <= hi + 2
              and msgs[m]['policy'] == 'eligible'
              and not A.PRIVATE_MSG.search(str(msgs[m]['text'] or ''))]
    speakers = {}
    for mid in around:
        mm = msgs[mid]
        speakers[(mm['speaker_id'], mm['speaker_raw'])] = sp_map.get((src, mm['speaker_id']))
    spk_line = '；'.join(f'{raw}={canon or "unknown"}' for (_, raw), canon in sorted(speakers.items()))
    lines = ['【规范主体列表】'] + ['- ' + n for n in names] + ['- unknown（列表里没有的人）',
                                                          '【本会话说话人】' + spk_line, '',
                                                          '【事件证据窗口】★ 表示本事件的证据消息']
    id_map = {}
    for i, mid in enumerate(around, 1):
        code = f'e:{i:03d}'
        id_map[f'{i:03d}'] = mid   # parser strips the e: prefix first
        m = msgs[mid]
        mark = '★' if mid in ids else ' '
        lines.append(f'[{code}]{mark} {(m["sent_at"] or "")[5:16]} {m["speaker_raw"]}: '
                     + str(m['text'] or '').replace('\n', ' / '))
    lines += ['', '只输出一个紧凑 JSON 对象。']
    return '\n'.join(lines), id_map


def parse(text, id_map, names, msgs):
    try:
        obj = C2.repair_json(text)
    except Exception:
        obj = {}
    valid = set(names) | {'unknown'}
    subj = str(obj.get('subject') or 'unknown').strip()
    if subj not in valid:
        subj = 'unknown'
    said = str(obj.get('stated_by') or 'unknown').strip()
    if said not in valid:
        said = 'unknown'
    mod = str(obj.get('modality') or 'uncertain').strip()
    if mod not in MODALITIES:
        mod = 'uncertain'
    status = str(obj.get('status') or 'unknown').strip()
    if status not in STATUSES:
        status = 'unknown'
    slot = str(obj.get('slot') or 'none').strip()
    if slot not in SLOTS:
        slot = 'none'
    layer = str(obj.get('layer') or 'context').strip()
    if layer not in LAYERS:
        layer = 'context'
    value = str(obj.get('value') or '').strip()[:140]
    qualifier = str(obj.get('qualifier') or '').strip()[:60]
    time_range = str(obj.get('time_range') or '未知').strip()[:40]
    precision = str(obj.get('time_precision') or 'unknown').strip()
    if precision not in ('exact', 'approx', 'unknown'):
        precision = 'unknown'
    sup = []
    for x in obj.get('support') or []:
        mid = id_map.get(re.sub(r'^[ce]:', '', str(x)))
        if mid and not A.PRIVATE_MSG.search(str(msgs[mid]['text'] or '')):
            sup.append(mid)
    sup = list(dict.fromkeys(sup))
    return {'subject': subj, 'stated_by': said, 'modality': mod, 'status': status,
            'slot': slot, 'layer': layer, 'value': value, 'qualifier': qualifier,
            'time_range': time_range, 'time_precision': precision, 'support': sup}


def align_support(c, id_map, msgs):
    """Bring in-window originals carrying value's numbers/proper names into support."""
    window = [id_map[k] for k in sorted(id_map, key=lambda x: int(x)) if k in id_map]
    sup = list(c['support'])
    sup_text = ' '.join(str(msgs[m]['text'] or '') for m in sup if m in msgs)
    missing = [t for t in NUM_EN.findall(c['value']) if t.lower() not in sup_text.lower()]
    repaired = False
    for t in missing:
        for m in window:
            if m in sup:
                continue
            if t.lower() in str(msgs[m]['text'] or '').lower():
                sup.append(m)
                repaired = True
                break
    return list(dict.fromkeys(sup)), repaired


def resolve_attribution(c, partner, names, alias, texts):
    """A directive addressed to the partner is not a fact about the speaker."""
    if not partner or c['subject'] != c['stated_by']:
        return False
    if any(SELF_ACT.search(t) for t in texts):
        return False
    if not any(SUGGEST.search(t) for t in texts):
        return False
    joined = ' '.join(texts)
    for n in sorted(set(names) | set(alias), key=len, reverse=True):
        if len(n) < 2 or n == c['stated_by'] or n == 'unknown':
            continue
        if re.search(re.escape(n) + r'(?:说|表示|提到|讲|提议|建议)', joined):
            c['subject'] = alias.get(n, n)
            c['modality'] = 'attributed'
            return True
    c['subject'] = partner
    if c['modality'] == 'stated':
        c['modality'] = 'intended'
    return True


def resolve_subject_by_speaker(c, sup_speakers, texts, names, alias, partner):
    """Fact subject must be grounded in support speakers or an explicit reported person."""
    joined = ' '.join(texts)
    reported = set()
    if THIRD_PRONOUN.search(joined) and partner:
        reported.add(partner)
    for n in set(names) | set(alias):
        if len(n) < 2 or n == 'unknown':
            continue
        if re.search(re.escape(n) + r'(?:说|表示|提到|讲|提议|建议)', joined):
            reported.add(alias.get(n, n))
    if c['subject'] in reported:
        return None
    if not sup_speakers or c['subject'] in sup_speakers:
        return None
    if c['stated_by'] in sup_speakers:
        c['subject'] = c['stated_by']
        return 'subject_to_stated_by'
    if len(sup_speakers) == 1:
        c['subject'] = next(iter(sup_speakers))
        return 'subject_to_speaker'
    c['subject'] = 'unknown'
    return 'subject_ungrounded'


def apply_gates(c, ev, msgs, seq, names, sp_map, alias, id_map):
    """All deterministic repairs and promotion gates; replayable without model calls."""
    src = ev['source_id']
    first = msgs.get(ev['evidence'][0]) if ev['evidence'] else None
    speaker_name = sp_map.get((src, first['speaker_id'])) if first else None
    partners = sorted({sp_map.get((src, m['speaker_id'])) for m in msgs.values()
                       if m['source_id'] == src and sp_map.get((src, m['speaker_id']))}
                      - {speaker_name})
    partner = partners[0] if len(partners) == 1 else None
    fallback = {'我': speaker_name, '你': partner}
    for field in ('subject', 'stated_by'):
        if c[field] in fallback and fallback[c[field]]:
            c[field] = fallback[c[field]]
    # Attribution and modality arbitration use the classifier's selected
    # evidence only: a wider C2 window mixes adjacent topics and speakers.
    core_ids = list(c['support'])
    sup_texts = [str(msgs[m]['text'] or '') for m in core_ids if m in msgs]
    sup_joined = ' '.join(sup_texts)
    sup_speakers = {sp_map.get((src, msgs[m]['speaker_id'])) for m in core_ids if m in msgs}
    sup_speakers.discard(None)
    repaired = []
    if resolve_attribution(c, partner, names, alias, sup_texts):
        repaired.append('suggestion_attribution')
    tag = resolve_subject_by_speaker(c, sup_speakers, sup_texts, names, alias, partner)
    if tag:
        repaired.append(tag)
    # Evidence-based modality arbitration over support originals only.
    if c['modality'] == 'stated' and not DONE_VERB.search(sup_joined):
        if ev['kind'] == 'uncertain':
            c['modality'] = 'uncertain'
            repaired.append('kind_uncertain')
        elif PLAN_MARK.search(sup_joined):
            c['modality'] = 'intended'
            repaired.append('plan_phrase')
    if c['modality'] == 'intended' and not PLAN_MARK.search(sup_joined):
        if OCCUR_VERB.search(sup_joined):
            c['modality'] = 'stated'
            repaired.append('occur_verb')
        elif DECIDE_EXEC.search(sup_joined):
            c['modality'] = 'stated'
            repaired.append('decide_exec')
    c['support'], sup_repaired = align_support(c, id_map, msgs)
    if sup_repaired:
        repaired.append('support_aligned')
    evidence_texts = [str(msgs[m]['text'] or '') for m in c['support'] if m in msgs]
    reasons = []
    if not c['support']:
        reasons.append('无有效支持证据')
    if c['subject'] == 'unknown' or c['stated_by'] == 'unknown':
        reasons.append('主体或陈述者不明')
    if c['modality'] in ('question', 'uncertain'):
        reasons.append('模态未确认')
    if P.SENSITIVE_VALUE.search(c['value']) or A.PRIVATE_MSG.search(c['value']):
        reasons.append('敏感字段')
    if not P.grounding_ok(c['value'], evidence_texts):
        reasons.append('证据不支持文本')
    if ev['kind'] == 'opinion':
        reasons.append('一次性看法')
    if c['status'] == 'unknown' and c['slot'] == 'none' and c['time_precision'] == 'unknown':
        reasons.append('无明确状态/槽位/时间')
    stateful = (c['layer'] == 'facts' and not reasons and c['slot'] in STATEFUL
                and c['status'] in COMPLETE_STATUS and c['modality'] == 'stated')
    if reasons:
        c['layer'] = 'context'
    c.update({'event_id': ev['event_id'], 'link_id': ev['link_id'], 'source_id': ev['source_id'],
              'kind': ev['kind'], 'evidence': ev['evidence'], 'stateful': stateful,
              'gate_reasons': reasons, 'scope': c['qualifier'], 'repairs': repaired})
    return c


def process(con, ev, msgs, seq, names, sp_map, alias=None):
    alias = alias or {}
    user, id_map = build_prompt(ev, msgs, seq, names, sp_map)
    res = call_cloud(user)
    c = parse(res['text'], id_map, names, msgs)
    c = apply_gates(c, ev, msgs, seq, names, sp_map, alias or {}, id_map)
    with LOCK:
        STAT['calls'] += 1
        STAT['parse_fail'] += (1 if not c['support'] else 0)
        STAT['facts'] += (c['layer'] == 'facts')
        STAT['context'] += (c['layer'] == 'context')
        STAT['ms'] += res['ms']
        for k in ('prompt_tokens', 'completion_tokens'):
            STAT['usage'][k] += int((res['usage'] or {}).get(k, 0) or 0)
    return c


def build_state_versions(con, claims):
    """Scoped versions: explicit completion/correction replaces, no date heuristics."""
    active = {}
    versions = []
    for c in claims:
        if not c['stateful']:
            continue
        key = (c['subject'], c['slot'], c['scope'])
        prev = active.get(key)
        vid = 'SV:' + c['event_id']
        row = {'version_id': vid, 'subject': c['subject'], 'slot': c['slot'],
               'scope': c['scope'], 'value': c['value'], 'status': c['status'],
               'time_range': c['time_range'], 'recorded_at': c['time_range'],
               'supersedes': prev['version_id'] if prev else None,
               'evidence': c['support'], 'event_id': c['event_id']}
        versions.append(row)
        active[key] = row
    con.execute('DELETE FROM state_versions')
    for v in versions:
        con.execute('INSERT OR REPLACE INTO state_versions VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                    (v['version_id'], v['subject'], v['slot'], v['scope'], v['value'],
                     v['status'], v['time_range'], v['recorded_at'], v['supersedes'],
                     json.dumps(v['evidence'], ensure_ascii=False), v['event_id']))
    return versions


def main():
    con = A.connect(DB)
    con.executescript("""
    CREATE TABLE IF NOT EXISTS claims (
      claim_id TEXT PRIMARY KEY, event_id TEXT, link_id TEXT, source_id TEXT,
      kind TEXT, subject TEXT, stated_by TEXT, modality TEXT, status TEXT,
      slot TEXT, scope TEXT, layer TEXT, value TEXT, qualifier TEXT,
      time_range TEXT, time_precision TEXT, evidence_json TEXT,
      stateful INTEGER, gate_reasons_json TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS state_versions (
      version_id TEXT PRIMARY KEY, subject TEXT, slot TEXT, scope TEXT,
      value TEXT, status TEXT, time_range TEXT, recorded_at TEXT,
      supersedes TEXT, evidence_json TEXT, event_id TEXT
    );
    """)
    msgs, seq = C2E.load_msgs(con)
    sp_map, alias, ids, sources = S.build_map(con)
    names = sorted({S.OWNER} | set(sp_map.values()) | set(alias.values()))
    events = [dict(r) for r in con.execute('SELECT * FROM episode_events ORDER BY event_id')]
    for e in events:
        e['evidence'] = json.loads(e['evidence_json'])
    t0 = time.time()
    claims = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        futs = [ex.submit(process, con, e, msgs, seq, names, sp_map, alias) for e in events]
        for i, f in enumerate(concurrent.futures.as_completed(futs), 1):
            claims.append(f.result())
            if i % 15 == 0 or i == len(futs):
                print(f'[claim {i}/{len(futs)}] facts={STAT["facts"]} wall={time.time()-t0:.1f}s', flush=True)
    con.execute('DELETE FROM claims')
    for c in claims:
        con.execute('INSERT OR REPLACE INTO claims VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                    (c['event_id'], c['event_id'], c['link_id'], c['source_id'], c['kind'],
                     c['subject'], c['stated_by'], c['modality'], c['status'], c['slot'],
                     c['scope'], c['layer'], c['value'], c['qualifier'], c['time_range'],
                     c['time_precision'], json.dumps(c['support'], ensure_ascii=False),
                     int(c['stateful']), json.dumps(c['gate_reasons'], ensure_ascii=False), A.now()))
    versions = build_state_versions(con, claims)
    con.commit()
    stat = dict(STAT)
    stat['events'] = len(events)
    stat['state_versions'] = len(versions)
    stat['multi_version_chains'] = sum(1 for v in versions if v['supersedes'])
    stat['wall_seconds'] = round(time.time() - t0, 2)
    json.dump(stat, open(os.path.join(HERE, 'c3_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    json.dump(claims, open(os.path.join(HERE, 'c3_claims.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    print(json.dumps({k: stat[k] for k in ('events', 'calls', 'facts', 'context', 'state_versions',
                                           'multi_version_chains', 'wall_seconds', 'usage')}, ensure_ascii=False))
    con.close()


if __name__ == '__main__':
    main()

"""Stage C step 4: bounded-category retention decision (scheme §3 second gate).

Instead of asking "is this meaningful?", the classifier chooses among four
concrete memory uses over the original evidence window. Program enforces the
gate and writes updated claims / scoped state versions.
"""
import hashlib
import json
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import p1_anchor as A
import p1_extract as P
import p2_classify as C2
import c2_episodes as C2E
import c3_claims as C3

DB = os.path.join(HERE, 'chat_memory_episodes.sqlite')
SYSTEM = open(os.path.join(HERE, 'prompt_retain.txt'), encoding='utf-8').read()
CATS = {'state_change', 'milestone_decision', 'relation_change', 'none'}
CACHE = os.path.join(HERE, 'c4_decisions_cache.json')
BATCH = 10


def build_prompt(rows, msgs, seq):
    lines = ['【待判定候选】每条给出证据原文与候选事实句']
    for i, r in enumerate(rows, 1):
        ids = r['support']
        lo, hi = min(seq[m] for m in ids), max(seq[m] for m in ids)
        src = r['source_id']
        around = [m for m, s in seq.items()
                  if m.startswith(src + ':') and lo - 2 <= s <= hi + 2
                  and msgs[m]['policy'] == 'eligible'
                  and not A.PRIVATE_MSG.search(str(msgs[m]['text'] or ''))]
        lines.append(f'[{i:02d}] id=r:{i:03d} | 主体={r["subject"]} | 模态={r["modality"]} | '
                     f'状态={r["status"]} | 槽位={r["slot"]} | 候选事实={r["value"]}')
        for mid in around:
            m = msgs[mid]
            mark = '★' if mid in ids else ' '
            lines.append(f'   {mark} {(m["sent_at"] or "")[5:16]} {m["speaker_raw"]}: '
                         + str(m['text'] or '').replace('\n', ' / ')[:180])
    lines += ['', '请逐条输出紧凑 JSON：{"items":[{"id":"r:001","category":"...","keep":true}]}']
    return '\n'.join(lines)


def parse_decisions(text, n):
    try:
        obj = C2.repair_json(text)
        arr = obj.get('items') or []
    except Exception:
        arr = []
    out = {}
    for item in arr:
        if not isinstance(item, dict):
            continue
        rid = re.sub(r'^r:', '', str(item.get('id') or '')).strip()
        if not rid.isdigit():
            continue
        i = int(rid) - 1
        if not (0 <= i < n):
            continue
        cat = str(item.get('category') or 'none').strip()
        if cat not in CATS:
            cat = 'none'
        out[i] = {'category': cat, 'keep': cat != 'none'}
    return out


def main():
    C3.SYSTEM = SYSTEM
    con = A.connect(DB)
    msgs, seq = C2E.load_msgs(con)
    rows = [dict(r) for r in con.execute("SELECT * FROM claims WHERE layer='facts' ORDER BY claim_id")]
    for r in rows:
        r['support'] = json.loads(r['evidence_json'])
    stats = {'input_facts': len(rows), 'kept': 0, 'dropped': 0,
             'categories': {}, 'usage': {'prompt_tokens': 0, 'completion_tokens': 0}, 'ms': 0}
    decisions = {}
    cache = json.load(open(CACHE, encoding='utf-8')) if os.path.exists(CACHE) else {}
    t0 = time.time()
    for start in range(0, len(rows), BATCH):
        batch = rows[start:start + BATCH]
        user = build_prompt(batch, msgs, seq)
        key = hashlib.sha256((SYSTEM + '\n' + user).encode('utf-8')).hexdigest()[:24]
        if key in cache:
            dec = {int(k): v for k, v in cache[key].items()}
            stats['cache_hits'] = stats.get('cache_hits', 0) + 1
        else:
            res = C3.call_cloud(user, max_tokens=900)
            dec = parse_decisions(res['text'], len(batch))
            cache[key] = {str(k): v for k, v in dec.items()}
            json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
            for k in ('prompt_tokens', 'completion_tokens'):
                stats['usage'][k] += int((res['usage'] or {}).get(k, 0) or 0)
            stats['ms'] += res['ms']
        for i, r in enumerate(batch):
            decisions[r['claim_id']] = dec.get(i, {'category': 'none', 'keep': False})
        # Persist partial decisions so a rate-limit interruption never loses work.
        json.dump(decisions, open(os.path.join(HERE, 'c4_decisions.json'), 'w', encoding='utf-8'),
                  ensure_ascii=False, indent=2)
        print(f'[retain {min(start + BATCH, len(rows))}/{len(rows)}] '
              f'cache={key in cache} wall={time.time() - t0:.1f}s', flush=True)
    for r in rows:
        d = decisions[r['claim_id']]
        if d['keep']:
            stats['kept'] += 1
            stats['categories'][d['category']] = stats['categories'].get(d['category'], 0) + 1
        else:
            stats['dropped'] += 1
            reasons = json.loads(r['gate_reasons_json'] or '[]') + ['保留门:' + d['category']]
            con.execute("UPDATE claims SET layer='context', gate_reasons_json=? WHERE claim_id=?",
                        (json.dumps(reasons, ensure_ascii=False), r['claim_id']))
    con.commit()
    stats['wall_seconds'] = round(time.time() - t0, 2)
    json.dump(stats, open(os.path.join(HERE, 'c4_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    json.dump(decisions, open(os.path.join(HERE, 'c4_decisions.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    print(json.dumps(stats, ensure_ascii=False))
    con.close()


if __name__ == '__main__':
    main()

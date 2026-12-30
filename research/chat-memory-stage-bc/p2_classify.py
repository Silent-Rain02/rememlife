"""P2 step 2: classify observation subject / attribute slot / card layer via DSH's free model.

Model decides semantics; the program handles chain building and evidence retention.
Results are written to p2_classifications.json and can resume from any batch.
"""
import argparse
import concurrent.futures
import json
import os
import re
import sqlite3
import sys
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import PIPELINE
import p2_subjects as S

SYSTEM = open(os.path.join(HERE, 'prompt_p2_classify.txt'), encoding='utf-8').read()
ENDPOINT = os.environ.get('RL_CLOUD_ENDPOINT', 'https://api.openai.com/v1/chat/completions')
MODEL = os.environ.get('RL_CLOUD_MODEL', 'GLM-4.5-Flash')
SLOTS = {'住处', '工作', '学业', '长期目标', '关系', '成果', '决定', 'none'}
LAYERS = {'facts', 'context'}
STATEFUL_SLOTS = {'住处', '工作', '学业', '长期目标'}
ENV_FILE = os.environ.get('RL_CLOUD_ENV_FILE', '')
LOCK = threading.Lock()


def api_key():
    key = os.environ.get('RL_CLOUD_API_KEY', '')
    if key:
        return key
    if ENV_FILE and os.path.exists(ENV_FILE):
        for line in open(ENV_FILE, encoding='utf-8'):
            if line.startswith('RL_CLOUD_API_KEY='):
                return line.strip().split('=', 1)[1].strip().strip('"').strip("'")
    return ''


KEY = api_key()


def call_model(user, max_tokens=1600, timeout=90):
    payload = {
        'model': MODEL, 'temperature': 0, 'max_tokens': max_tokens,
        'thinking': {'type': 'disabled'},
        'messages': [{'role': 'system', 'content': SYSTEM}, {'role': 'user', 'content': user}],
    }
    req = urllib.request.Request(ENDPOINT, data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
                                 headers={'content-type': 'application/json', 'authorization': 'Bearer ' + KEY})
    t = time.time()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = json.loads(r.read().decode('utf-8'))
    ch = data['choices'][0]
    return {'text': ch['message']['content'] or '', 'usage': data.get('usage', {}),
            'ms': int((time.time() - t) * 1000)}


def repair_json(text):
    s = str(text or '').strip()
    s = re.sub(r'^```(?:json)?\s*', '', s)
    s = re.sub(r'```\s*$', '', s).strip()
    a, b = s.find('{'), s.rfind('}')
    if a < 0 or b <= a:
        raise ValueError('模型没有返回 JSON')
    return json.loads(s[a:b + 1])


def subject_catalog(con):
    """Global canonical subject names + (source_id, speaker_id) -> name map."""
    sp_map, alias, ids, sources = S.build_map(con)
    names = sorted({S.OWNER} | set(sp_map.values()) | set(alias.values()))
    return {'names': names, 'sp_map': sp_map, 'sources': sources}


def build_prompt(rows, cat):
    lines = ['【规范主体名列表】']
    for name in cat['names']:
        lines.append(f'- {name}')
    lines.append(f'- {S.UNKNOWN}（列表里没有的人）')
    lines.append('')
    lines.append('【待分类条目】')
    for i, r in enumerate(rows, 1):
        quote = (r['display_quote'] or '')[:120].replace('\n', ' / ')
        spk = S.resolve(r, cat['sp_map'])
        conv = cat['sources'].get(r['source_id'], {}).get('conversation_id') or ''
        lines.append(f'[{i:02d}] id=r:{i:03d} | 会话={conv} | 说话人={spk} | 事实={r["value"]}')
        lines.append(f'     原文：{quote}')
    lines.append('')
    lines.append('请逐条输出紧凑 JSON，id 与上面 r:编号 一一对应。')
    return '\n'.join(lines)


def parse_decisions(text, rows, cat):
    try:
        obj = repair_json(text)
        arr = obj.get('items') or []
    except Exception:
        arr = []
    valid_subjects = set(cat['names']) | {S.UNKNOWN}
    out = {}
    for item in arr:
        if not isinstance(item, dict):
            continue
        rid = str(item.get('id') or '').strip().lower().replace('r:', '')
        if not rid.isdigit():
            continue
        i = int(rid) - 1
        if not (0 <= i < len(rows)):
            continue
        subj = str(item.get('subject') or '').strip()
        if subj not in valid_subjects:
            subj = 'unknown'
        slot = str(item.get('slot') or 'none').strip()
        if slot not in SLOTS:
            slot = 'none'
        layer = str(item.get('layer') or 'facts').strip()
        if layer not in LAYERS:
            layer = 'facts'
        stateful = bool(item.get('stateful')) and layer == 'facts' and slot in STATEFUL_SLOTS
        out[rows[i]['observation_id']] = {
            'subject': subj, 'slot': slot, 'layer': layer,
            'stateful': stateful, 'source': 'model',
        }
    return out


def run_batch(rows, cat, stats):
    user = build_prompt(rows, cat)
    res = call_model(user)
    got = parse_decisions(res['text'], rows, cat)
    u = res['usage'] or {}
    with LOCK:
        stats['batches'] += 1
        stats['parsed'] += len(got)
        stats['total'] += len(rows)
        stats['ms'] += res['ms']
        for k in ('prompt_tokens', 'completion_tokens', 'total_tokens'):
            stats['tokens'][k] += int(u.get(k, 0) or 0)
    return got, res['text'] if len(got) < len(rows) else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--db', default=os.path.join(HERE, 'chat_memory_v4.sqlite'))
    ap.add_argument('--batch', type=int, default=20)
    ap.add_argument('--concurrency', type=int, default=2)
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--out', default=os.path.join(HERE, 'p2_classifications_v2.json'))
    args = ap.parse_args()
    out_path = args.out
    con = sqlite3.connect(args.db)
    con.row_factory = sqlite3.Row
    rows = [dict(r) for r in con.execute('SELECT * FROM observations ORDER BY observation_id')]
    if args.limit:
        rows = rows[:args.limit]
    cat = subject_catalog(con)
    con.close()
    done = json.load(open(out_path, encoding='utf-8')) if os.path.exists(out_path) else {}
    todo = [r for r in rows if r['observation_id'] not in done]
    batches = [todo[i:i + args.batch] for i in range(0, len(todo), args.batch)]
    stats = {'startedAt': time.strftime('%Y-%m-%dT%H:%M:%S'), 'model': MODEL,
             'total_observations': len(rows), 'already_done': len(done), 'todo': len(todo),
             'batches': 0, 'parsed': 0, 'total': 0, 'ms': 0,
             'tokens': {'prompt_tokens': 0, 'completion_tokens': 0, 'total_tokens': 0}}
    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as ex:
        futs = [ex.submit(run_batch, b, cat, stats) for b in batches]
        for fut in concurrent.futures.as_completed(futs):
            got, raw = fut.result()
            done.update(got)
            json.dump(done, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
            if raw:
                print('PARTIAL BATCH RAW:', raw[:300], flush=True)
    # Conservative fallback for unparsed rows: keep as facts, no slot, no state chain.
    for r in rows:
        if r['observation_id'] not in done:
            done[r['observation_id']] = {
                'subject': S.resolve(r, cat['sp_map']), 'slot': 'none', 'layer': 'facts',
                'stateful': False, 'source': 'fallback',
            }
    json.dump(done, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    stats['wall_seconds'] = round(time.time() - t0, 2)
    stats['finishedAt'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    report_path = os.path.splitext(out_path)[0] + '_report.json'
    json.dump(stats, open(report_path, 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    import collections
    print(json.dumps({'rows': len(rows), 'parsed': stats['parsed'], 'fallback': len(rows) - stats['parsed'],
                      'layers': dict(collections.Counter(v['layer'] for v in done.values())),
                      'slots': dict(collections.Counter(v['slot'] for v in done.values())),
                      'wall_seconds': stats['wall_seconds'], 'tokens': stats['tokens']}, ensure_ascii=False))


if __name__ == '__main__':
    main()

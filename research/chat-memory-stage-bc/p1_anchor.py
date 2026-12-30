"""Stage B: high-recall candidate anchors, structure only, no natural-language facts.

A chunk is counted as covered only when the model returned valid, complete JSON
with every cited id present in the chunk. Incomplete chunks are split and re-read;
if they still fail they stay uncovered (never silently counted as success).
"""
import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PIPELINE = os.path.dirname(HERE)
sys.path.insert(0, PIPELINE)
os.environ['RL_PROMPT_FILE'] = os.path.join(HERE, 'prompt_anchor.txt')
os.environ.setdefault('RL_MODEL', 'Qwen3.5-4B-Q4_K_M')

import p1_extract as P
from common import connect, coverage_summary, now

P.PROMPT_VERSION = 'anchor-v1'
P.OUTPUT_BUDGET = 900
ANCHOR_DB = os.path.join(HERE, 'chat_memory_anchor.sqlite')
SOURCE_DB = os.path.join(PIPELINE, 'chat_memory_v4.sqlite')

CUES = {'state', 'decision', 'process', 'outcome', 'correction',
        'attribution', 'opinion', 'cross_topic'}
SUBJECT_REFS = {'speaker', 'reply_to_other', 'third_party', 'unknown'}
MODALITIES = {'stated', 'intended', 'uncertain', 'attributed'}
# Sensitive originals stay in the immutable authorized input, never in derived anchors.
PRIVATE_MSG = re.compile(
    r'1[3-9]\d{9}|\b\d{16,19}\b|@[A-Za-z0-9.-]+\.[a-z]{2,}|'
    r'密码[:：]|口令[:：]|验证码|身份证号|银行卡号|内推码[:：]|'
    r'详细地址[:：]|所在地区[:：]|收件人[:：]|号楼|单元\d+层|路\d+号|'
    r'梦到|梦见'
)
DB_LOCK = threading.Lock()
STATS_LOCK = threading.Lock()


def init_db():
    """Copy immutable parent tables so global message_id stays identical to v5."""
    con = connect(ANCHOR_DB)
    con.executescript("""
    CREATE TABLE IF NOT EXISTS anchors (
      anchor_id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL, source_id TEXT NOT NULL,
      cue TEXT NOT NULL, subject_ref TEXT NOT NULL, modality TEXT NOT NULL,
      open_ref INTEGER NOT NULL DEFAULT 0, evidence_json TEXT NOT NULL,
      first_quote TEXT, created_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_anchors_source ON anchors(source_id);
    """)
    if con.execute('SELECT COUNT(*) FROM sources').fetchone()[0] == 0:
        src = connect(SOURCE_DB)
        for table in ('exclusions', 'sources', 'messages', 'speakers'):
            rows = [tuple(r) for r in src.execute('SELECT * FROM ' + table)]
            cols = [r[1] for r in src.execute('PRAGMA table_info(' + table + ')')]
            ph = ','.join(['?'] * len(cols))
            con.executemany('INSERT OR REPLACE INTO ' + table + ' VALUES (' + ph + ')', rows)
        src.close()
        con.commit()
    return con


def validate_anchors(text, id_map, core_ids, msg_by_id=None):
    """Return (anchors, complete, problems). Any invalid id makes the block incomplete."""
    obj = P.repair_json(text)
    complete = obj.get('complete') is True
    problems = []
    core_set = set(core_ids)
    out = []
    seen = set()
    for a in obj.get('anchors') or []:
        if not isinstance(a, dict):
            problems.append('锚点不是对象')
            continue
        cue = a.get('cue')
        subj = a.get('subject_ref')
        mod = a.get('modality')
        if cue not in CUES or subj not in SUBJECT_REFS or mod not in MODALITIES:
            problems.append('枚举非法')
            continue
        ids = a.get('ids') or []
        if not isinstance(ids, list) or not ids:
            problems.append('缺消息编号')
            continue
        mapped = []
        for x in ids:
            mid = id_map.get(re.sub(r'^[cx]:', '', str(x)))
            if mid is None:
                problems.append('编号不在本块')
                break
            mapped.append(mid)
        if len(mapped) != len(ids) or not mapped:
            continue
        if not any(m in core_set for m in mapped):
            problems.append('无核心编号')
            continue
        safe_ids = [m for m in dict.fromkeys(mapped)
                    if not PRIVATE_MSG.search(str(msg_by_id[m]['text'] or ''))] if msg_by_id else []
        if not safe_ids or not any(m in core_set for m in safe_ids):
            continue
        key = (tuple(safe_ids), cue)
        if key in seen:
            continue
        seen.add(key)
        out.append({
            'ids': safe_ids,
            'cue': cue, 'subject_ref': subj, 'modality': mod,
            'open_ref': bool(a.get('open_ref', False)),
        })
    return out, complete, list(dict.fromkeys(problems))


def execute_plan(con, plan, messages_by_id, stats):
    cid = plan['chunk_id']
    row = con.execute('SELECT status, input_hash FROM chunks WHERE chunk_id=?', (cid,)).fetchone()
    if row and row['status'] == 'committed' and row['input_hash'] == plan['input_hash']:
        return 'skipped'
    attempts = con.execute('SELECT attempts FROM chunks WHERE chunk_id=?', (cid,)).fetchone()
    attempts = (attempts[0] if attempts else 0)
    with DB_LOCK:
        con.execute(
            'INSERT OR REPLACE INTO chunks VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            (cid, plan['scope'], plan['source_id'], json.dumps(plan['core_ids']),
             json.dumps(plan['context_ids']), plan['input_hash'], P.MODEL, P.PROMPT_VERSION,
             'running', attempts, None, None, None, now(), now()),
        )
        con.commit()
    queue = [(plan, 0)]
    all_anchors = []
    total_usage = {'prompt_tokens': 0, 'completion_tokens': 0, 'total_tokens': 0}
    total_ms = 0
    loc = {'errors': 0, 'splits': 0, 'json_errors': 0, 'incomplete': 0,
           'validation_errors': 0, 'finish': {}, 'last_error': None}
    while queue:
        p, depth = queue.pop(0)
        attempts += 1
        try:
            res = P.call_model(p['user'])
        except Exception as e:
            loc['errors'] += 1
            loc['last_error'] = str(e)[:160]
            with DB_LOCK:
                con.execute('UPDATE chunks SET status=?, attempts=?, error=? WHERE chunk_id=?',
                            ('failed', attempts, str(e)[:160], cid))
                con.commit()
            with STATS_LOCK:
                for k in ('errors', 'splits', 'json_errors', 'incomplete', 'validation_errors'):
                    stats[k] += loc[k]
            return 'failed'
        u = res['usage'] or {}
        for k in total_usage:
            total_usage[k] += int(u.get(k, 0) or 0)
        total_ms += res['ms']
        fr = res['finish_reason']
        loc['finish'][fr] = loc['finish'].get(fr, 0) + 1
        try:
            anchors, complete, problems = validate_anchors(res['text'], p['id_map'], p['core_ids'], messages_by_id)
        except Exception as e:
            anchors, complete, problems = [], False, ['解析失败：' + str(e)[:80]]
            loc['json_errors'] += 1
        if fr == 'length':
            complete = False
        if problems:
            loc['validation_errors'] += len(problems)
        if not complete:
            loc['incomplete'] += 1
        if (not complete or problems) and len(p['core_ids']) >= 8 and depth < P.MAX_SPLIT_DEPTH:
            subs = P.split_in_half(con, p, messages_by_id)
            if subs:
                loc['splits'] += 1
                queue.extend((s, depth + 1) for s in subs)
                continue
        if not complete or problems:
            # Do not mark covered and do not keep anchors from a half-read block.
            with DB_LOCK:
                con.execute('UPDATE chunks SET status=?, attempts=?, usage_json=?, error=?, ms=?, updated_at=? WHERE chunk_id=?',
                            ('failed', attempts, json.dumps(total_usage),
                             'incomplete:' + ','.join(problems[:3]), total_ms, now(), cid))
                con.commit()
            with STATS_LOCK:
                for k in ('errors', 'splits', 'json_errors', 'incomplete', 'validation_errors'):
                    stats[k] += loc[k]
                stats['total_ms'] += total_ms
                for k, v in total_usage.items():
                    stats['total_usage'][k] += v
            return 'failed'
        all_anchors.extend([dict(a, chunk_id=p['chunk_id']) for a in anchors])
    with DB_LOCK:
        seen_anchor = set()
        for a in all_anchors:
            first = messages_by_id.get(a['ids'][0])
            aid = hashlib.sha256((a['chunk_id'] + json.dumps(a['ids']) + a['cue']).encode('utf-8')).hexdigest()[:20]
            if aid in seen_anchor:
                continue
            seen_anchor.add(aid)
            con.execute(
                'INSERT OR REPLACE INTO anchors VALUES (?,?,?,?,?,?,?,?,?,?)',
                (aid, a['chunk_id'], plan['source_id'], a['cue'], a['subject_ref'],
                 a['modality'], int(a['open_ref']), json.dumps(a['ids'], ensure_ascii=False),
                 P.sanitize_display(first['text']) if first else '', now()),
            )
        for mid in plan['core_ids']:
            con.execute('INSERT OR REPLACE INTO coverage VALUES (?,?,?)', (mid, cid, now()))
        con.execute(
            'UPDATE chunks SET status=?, attempts=?, usage_json=?, error=?, ms=?, updated_at=? WHERE chunk_id=?',
            ('committed', attempts, json.dumps(total_usage), None, total_ms, now(), cid),
        )
        con.commit()
    with STATS_LOCK:
        for k in ('errors', 'splits', 'json_errors', 'incomplete', 'validation_errors'):
            stats[k] += loc[k]
        stats['completed'] += 1
        stats['anchors'] += len(all_anchors)
        stats['empty_chunks'] += (0 if all_anchors else 1)
        stats['total_ms'] += total_ms
        for k, v in total_usage.items():
            stats['total_usage'][k] += v
    return 'committed'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--scope', default='pilot_notes')
    ap.add_argument('--chunk-list', default='', help='JSON file with a list of chunk_id strings')
    ap.add_argument('--frozen-chunks', default='', help='Frozen chunk -> global message_id map')
    ap.add_argument('--limit-chunks', type=int, default=0)
    ap.add_argument('--concurrency', type=int, default=2)
    args = ap.parse_args()
    con = init_db()
    messages_by_id = {}
    for r in con.execute('SELECT * FROM messages'):
        messages_by_id[r['message_id']] = r
        messages_by_id[(r['source_id'], r['seq'])] = r
    if args.frozen_chunks:
        frozen = json.load(open(args.frozen_chunks, encoding='utf-8'))
        plans = []
        for cid, d in frozen.items():
            core = [messages_by_id[m] for m in d['core_ids']]
            ctx = [messages_by_id[m] for m in d['context_ids']]
            text, id_map = P.render_block(con, d['source_id'], core, ctx)
            src = con.execute('SELECT conversation_id FROM sources WHERE source_id=?', (d['source_id'],)).fetchone()
            plans.append({
                'chunk_id': cid, 'source_id': d['source_id'], 'scope': d['scope'],
                'conversation': src['conversation_id'] if src else d['source_id'],
                'core_ids': d['core_ids'], 'context_ids': d['context_ids'],
                'id_map': id_map, 'user': text,
                'input_hash': hashlib.sha256((text + P.PROMPT_VERSION).encode('utf-8')).hexdigest()[:24],
                'prompt_tokens': len(text) // 2,
            })
        plan_stats = {'chunks': len(plans), 'planned_core': sum(len(p['core_ids']) for p in plans)}
    else:
        plans, plan_stats = P.chunk_plan(con, args.scope)
    if args.chunk_list:
        wanted = set(json.load(open(args.chunk_list, encoding='utf-8')))
        plans = [p for p in plans if p['chunk_id'] in wanted]
    elif args.limit_chunks:
        import random
        rng = random.Random(20261229)
        by_src = {}
        for p in plans:
            by_src.setdefault(p['source_id'], []).append(p)
        plans = []
        for src, arr in sorted(by_src.items()):
            k = max(1, round(args.limit_chunks * len(arr) / plan_stats['chunks']))
            plans.extend(rng.sample(arr, min(k, len(arr))))
        plans = plans[:args.limit_chunks]
    stats = {
        'scope': args.scope, 'startedAt': now(), 'model': P.MODEL,
        'prompt_version': P.PROMPT_VERSION, 'chunk_list': args.chunk_list,
        'plan': plan_stats, 'planned': len(plans),
        'completed': 0, 'skipped': 0, 'failed': 0, 'anchors': 0, 'empty_chunks': 0,
        'splits': 0, 'json_errors': 0, 'incomplete': 0, 'validation_errors': 0,
        'errors': 0, 'total_ms': 0,
        'total_usage': {'prompt_tokens': 0, 'completion_tokens': 0, 'total_tokens': 0},
    }
    wall = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as ex:
        futs = [ex.submit(execute_plan, con, p, messages_by_id, stats) for p in plans]
        for i, f in enumerate(concurrent.futures.as_completed(futs), 1):
            st = f.result()
            if st == 'failed':
                stats['failed'] += 1
            elif st == 'skipped':
                stats['skipped'] += 1
            if i % 10 == 0 or i == len(futs):
                print(f'[{i}/{len(futs)}] committed={stats["completed"]} anchors={stats["anchors"]} '
                      f'wall={time.time()-wall:.1f}s', flush=True)
    stats['wall_seconds'] = round(time.time() - wall, 2)
    stats['coverage'] = coverage_summary(con, args.scope)
    n_cov = con.execute(
        'SELECT COUNT(*) AS n FROM coverage c JOIN messages m ON m.message_id=c.message_id '
        'JOIN sources s ON s.source_id=m.source_id WHERE s.scope=? AND m.policy=?',
        (args.scope, 'eligible'),
    ).fetchone()['n']
    stats['eligible_covered'] = n_cov
    stats['eligible_total'] = stats['coverage']['N_eligible']
    stats['eligible_coverage_pct'] = round(100 * n_cov / max(1, stats['eligible_total']), 2)
    stats['finishedAt'] = now()
    out = os.path.join(HERE, 'anchor_report.json')
    json.dump(stats, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(json.dumps({k: stats[k] for k in ('planned', 'completed', 'failed', 'anchors',
                                            'empty_chunks', 'splits', 'incomplete', 'wall_seconds',
                                            'eligible_covered', 'eligible_total', 'total_usage')},
                     ensure_ascii=False))
    con.close()


if __name__ == '__main__':
    main()

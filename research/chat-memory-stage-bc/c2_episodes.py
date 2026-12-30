"""Stage C step 2: targeted probe re-read + local event-boundary consolidation.

The 4B model is deliberately kept out of the "is this worth remembering" job.
It re-reads ordered multi-turn windows around proposed links and outputs only
message-id groups + bounded event kind; natural-language facts are produced
later by the classifier over the evidence window.
"""
import collections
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
sys.path.insert(0, HERE)
sys.path.insert(0, PIPELINE)
import p1_anchor as A
import p1_extract as P
import c1_links as C1

EPISODE_DB = os.path.join(HERE, 'chat_memory_episodes.sqlite')
KINDS = {'occurrence', 'plan', 'process', 'state', 'uncertain', 'opinion', 'correction'}
LOCK = threading.Lock()
STAT = {'probe_calls': 0, 'probe_new_anchors': 0, 'probe_usage': {'prompt_tokens': 0, 'completion_tokens': 0},
        'episode_calls': 0, 'episode_usage': {'prompt_tokens': 0, 'completion_tokens': 0},
        'episode_parse_fail': 0, 'empty': 0, 'ms': 0}
PROBE_SYS = open(os.path.join(HERE, 'prompt_anchor.txt'), encoding='utf-8').read()
EPISODE_SYS = open(os.path.join(HERE, 'prompt_episode.txt'), encoding='utf-8').read()


def init_db():
    """Independent staging db: copy Stage B frozen tables, never mutate the anchor db."""
    con = A.connect(EPISODE_DB)
    con.executescript("""
    CREATE TABLE IF NOT EXISTS anchors (
      anchor_id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL, source_id TEXT NOT NULL,
      cue TEXT NOT NULL, subject_ref TEXT NOT NULL, modality TEXT NOT NULL,
      open_ref INTEGER NOT NULL DEFAULT 0, evidence_json TEXT NOT NULL,
      first_quote TEXT, created_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_anchors_source ON anchors(source_id);
    """)
    if con.execute('SELECT COUNT(*) FROM anchors').fetchone()[0] == 0:
        src = A.connect(A.ANCHOR_DB)
        for table in ('exclusions', 'sources', 'messages', 'speakers',
                      'chunks', 'coverage', 'anchors'):
            rows = [tuple(r) for r in src.execute('SELECT * FROM ' + table)]
            cols = [r[1] for r in src.execute('PRAGMA table_info(' + table + ')')]
            ph = ','.join(['?'] * len(cols))
            con.executemany('INSERT OR REPLACE INTO ' + table + ' VALUES (' + ph + ')', rows)
        src.close()
        con.commit()
    con.executescript("""
    CREATE TABLE IF NOT EXISTS episode_events (
      event_id TEXT PRIMARY KEY, link_id TEXT, source_id TEXT,
      kind TEXT, evidence_json TEXT, anchor_ids_json TEXT,
      first_quote TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS probe_log (
      probe_id TEXT PRIMARY KEY, trigger_json TEXT, added_json TEXT, created_at TEXT
    );
    """)
    return con


def load_msgs(con):
    msgs = {r['message_id']: dict(r) for r in con.execute('SELECT * FROM messages')}
    seq = {r['message_id']: r['seq'] for r in msgs.values()}
    return msgs, seq


def render_window(msgs, seq, ids, core_ids, starred=None):
    """Return (text, id_map, mapped_core, mapped_starred)."""
    starred = set(starred or [])
    order = sorted(ids, key=lambda m: seq[m])
    lines, id_map = [], {}
    for i, mid in enumerate(order, 1):
        code = f'c:{i:03d}'
        id_map[f'{i:03d}'] = mid   # validators strip the c:/e: prefix first
        m = msgs[mid]
        mark = '★' if mid in starred else ' '
        txt = str(m['text'] or '').replace('\n', ' / ')
        when = (m['sent_at'] or '')[5:16]
        lines.append(f'[{code}]{mark} {when} {m["speaker_raw"]}: {txt}')
    core = {f'c:{k}' for k, mid in id_map.items() if mid in core_ids}
    stars = {f'c:{k}' for k, mid in id_map.items() if mid in starred}
    return '\n'.join(lines), id_map, core, stars


def call_local(system, user, max_tokens=900):
    P.SYSTEM = system
    res = P.call_model(user, max_tokens=max_tokens)
    with LOCK:
        STAT['ms'] += res['ms']
    return res


def run_probe(con, p, msgs, seq, existing_keys):
    core_ids = set(p['trigger_ids']) | set(p['window_ids'])
    text, id_map, core, _ = render_window(msgs, seq, p['window_ids'], core_ids)
    P.SYSTEM = PROBE_SYS
    res = P.call_model(text, max_tokens=900)
    anchors, complete, problems = A.validate_anchors(res['text'], id_map, core_ids, msgs)
    if res['finish_reason'] == 'length':
        complete = False
    added = []
    with LOCK:
        STAT['probe_calls'] += 1
        STAT['probe_usage']['prompt_tokens'] += int((res['usage'] or {}).get('prompt_tokens', 0) or 0)
        STAT['probe_usage']['completion_tokens'] += int((res['usage'] or {}).get('completion_tokens', 0) or 0)
        if complete and not problems:
            for a in anchors:
                key = (tuple(a['ids']), a['cue'])
                if key in existing_keys:
                    continue
                existing_keys.add(key)
                aid = hashlib.sha256(('probe:' + p['probe_id'] + json.dumps(a['ids']) + a['cue']).encode('utf-8')).hexdigest()[:20]
                con.execute(
                    'INSERT OR REPLACE INTO anchors VALUES (?,?,?,?,?,?,?,?,?,?)',
                    (aid, p['probe_id'], p['source_id'], a['cue'], a['subject_ref'],
                     a['modality'], int(a['open_ref']), json.dumps(a['ids'], ensure_ascii=False),
                     P.sanitize_display(str(msgs[a['ids'][0]]['text'] or '')), A.now()),
                )
                added.append({'anchor_id': aid, 'ids': a['ids'], 'cue': a['cue']})
            STAT['probe_new_anchors'] += len(added)
        con.execute(
            'INSERT OR REPLACE INTO probe_log VALUES (?,?,?,?)',
            (p['probe_id'], json.dumps(p['trigger_ids'], ensure_ascii=False),
             json.dumps(added, ensure_ascii=False), A.now()),
        )
        con.commit()
    return len(added), complete


def parse_events(text, id_map, starred_codes, core_codes):
    try:
        obj = P.repair_json(text)
    except Exception:
        return [], False, 'json_error'
    if not isinstance(obj, dict):
        return [], False, 'not_object'
    complete = obj.get('complete') is not False
    out, seen = [], set()
    for ev in obj.get('events') or []:
        if not isinstance(ev, dict):
            continue
        kind = ev.get('kind')
        if kind not in KINDS:
            continue
        codes = ev.get('ids') or []
        if not isinstance(codes, list) or not codes:
            continue
        mapped, bad = [], False
        for c in codes:
            mid = id_map.get(re.sub(r'^[cx]:', '', str(c)))
            if mid is None:
                bad = True
                break
            mapped.append(mid)
        if bad:
            continue
        mapped = list(dict.fromkeys(mapped))
        safe = [m for m in mapped if not A.PRIVATE_MSG.search(str(P_MSGS[m]['text'] or ''))]
        if not safe:
            continue
        if not (set(codes) & core_codes):
            continue
        key = tuple(dict.fromkeys(safe))
        if key in seen:
            continue
        seen.add(key)
        out.append({'kind': kind, 'evidence': safe})
    return out, complete, ''


P_MSGS = {}
CUE_TO_KIND = {'state': 'state', 'decision': 'plan', 'outcome': 'occurrence',
               'process': 'process', 'correction': 'correction', 'opinion': 'opinion',
               'attribution': 'uncertain', 'cross_topic': 'uncertain'}


def merge_adjacent_links(links, msgs, seq):
    """Second-pass proposal: adjacent clusters sharing concrete objects/open refs."""
    by_src = collections.defaultdict(list)
    for l in links:
        by_src[l['source_id']].append(l)
    merged = []
    for src, arr in by_src.items():
        arr.sort(key=lambda l: l['first_seq'])
        cur = None
        for l in arr:
            if cur is None:
                cur = dict(l)
                continue
            gap = l['first_seq'] - cur['last_seq']
            shared = C1.objects_of({'evidence': cur['message_ids'][-12:]}, msgs) & \
                     C1.objects_of({'evidence': l['message_ids'][:12]}, msgs)
            shared = {x for x in shared if x not in ('今天', '明天', '昨天', '现在', '这个', '那个')}
            open_ref = ('open_reference' in cur.get('from_reasons', [])
                        or 'open_reference' in l.get('from_reasons', []))
            if -2 <= gap <= 16 and ((len(shared) >= 2) or (len(shared) >= 1 and open_ref)):
                cur['anchor_ids'] = list(dict.fromkeys(cur['anchor_ids'] + l['anchor_ids']))
                cur['message_ids'] = sorted(set(cur['message_ids']) | set(l['message_ids']),
                                            key=lambda m: seq[m])
                cur['last_seq'] = max(seq[m] for m in cur['message_ids'])
                cur['from_reasons'] = sorted(set(cur.get('from_reasons', []))
                                             | set(l.get('from_reasons', [])))[:8]
                cur.setdefault('merged_links', []).append(l['link_id'])
            else:
                merged.append(cur)
                cur = dict(l)
        if cur is not None:
            merged.append(cur)
    out = []
    for m in merged:
        if m.get('merged_links'):
            m['link_id'] = 'M:' + m['link_id'].split(':')[-1]
            out.append(m)
    return out


def fallback_unassigned(con, anchors, events, msgs):
    """Unassigned starred anchors enter candidates directly instead of being lost."""
    covered = {m for e in events for m in e['evidence']}
    out = []
    for a in anchors:
        ev = [m for m in a['evidence']
              if m in msgs and not A.PRIVATE_MSG.search(str(msgs[m]['text'] or ''))]
        uncovered = [m for m in ev if m not in covered]
        if not uncovered:
            continue
        kind = CUE_TO_KIND.get(a['cue'], 'uncertain')
        eid = 'EV:UA:' + a['anchor_id'][:10]
        con.execute(
            'INSERT OR REPLACE INTO episode_events VALUES (?,?,?,?,?,?,?,?)',
            (eid, 'UNASSIGNED', a['source_id'], kind, json.dumps(uncovered, ensure_ascii=False),
             json.dumps([a['anchor_id']], ensure_ascii=False),
             P.sanitize_display(str(msgs[uncovered[0]]['text'] or '')), A.now()),
        )
        out.append({'event_id': eid, 'link_id': 'UNASSIGNED', 'kind': kind,
                    'evidence': uncovered, 'anchor_ids': [a['anchor_id']]})
    return out


def run_episode(con, link, msgs, seq, anchors_by_id):
    p = link
    ids = list(p['message_ids'])
    # Include 2 messages of surrounding context on each side for pronoun resolution.
    lo, hi = min(seq[m] for m in ids), max(seq[m] for m in ids)
    src = p['source_id']
    around = [m for m, s in seq.items()
              if m.startswith(src + ':') and lo - 2 <= s <= hi + 2
              and msgs[m]['policy'] == 'eligible'
              and not A.PRIVATE_MSG.search(str(msgs[m]['text'] or ''))]
    starred = {m for aid in p['anchor_ids'] for m in anchors_by_id[aid]['evidence']}
    starred = {m for m in starred if m in around}
    if len(around) > 44:
        # Starred evidence first; keep +/-1 context when budget allows.
        pos = {m: i for i, m in enumerate(around)}
        keep = set(starred)
        for m in starred:
            for d in (-1, 1):
                j = pos[m] + d
                if 0 <= j < len(around):
                    keep.add(around[j])
        around = [m for m in around if m in keep]
        if len(around) > 44:
            stars_only = [m for m in around if m in starred]
            around = stars_only[:44] if len(stars_only) >= 40 else around[:44]
    text, id_map, core, stars = render_window(msgs, seq, around, starred, starred)
    if not stars:
        return []
    res = call_local(EPISODE_SYS, text, max_tokens=1000)
    events, complete, err = parse_events(res['text'], id_map, stars, core)
    if res['finish_reason'] == 'length':
        complete = False
    with LOCK:
        STAT['episode_calls'] += 1
        STAT['episode_usage']['prompt_tokens'] += int((res['usage'] or {}).get('prompt_tokens', 0) or 0)
        STAT['episode_usage']['completion_tokens'] += int((res['usage'] or {}).get('completion_tokens', 0) or 0)
        STAT['episode_parse_fail'] += (0 if complete else 1)
    rows = []
    for i, ev in enumerate(events, 1):
        eid = 'EV:' + p['link_id'].replace(':', '_') + f'.{i:02d}'
        con.execute(
            'INSERT OR REPLACE INTO episode_events VALUES (?,?,?,?,?,?,?,?)',
            (eid, p['link_id'], src, ev['kind'], json.dumps(ev['evidence'], ensure_ascii=False),
             json.dumps(p['anchor_ids'], ensure_ascii=False),
             P.sanitize_display(str(msgs[ev['evidence'][0]]['text'] or '')), A.now()),
        )
        rows.append({'event_id': eid, 'link_id': p['link_id'], 'kind': ev['kind'],
                     'evidence': ev['evidence'], 'anchor_ids': p['anchor_ids']})
    return rows


def main():
    global P_MSGS
    con = init_db()
    msgs, seq = load_msgs(con)
    P_MSGS = msgs
    existing = {tuple(json.loads(r['evidence_json'])) + (r['cue'],)
                for r in con.execute('SELECT evidence_json, cue FROM anchors')}
    data = json.load(open(C1.OUT_LINKS, encoding='utf-8'))
    probes = data['probes']
    logged = {r['probe_id'] for r in con.execute('SELECT probe_id FROM probe_log')}
    pending = [p for p in probes if p['probe_id'] not in logged]
    t0 = time.time()
    if pending:
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            futs = [ex.submit(run_probe, con, p, msgs, seq, existing) for p in pending]
            for i, f in enumerate(concurrent.futures.as_completed(futs), 1):
                if i % 10 == 0 or i == len(futs):
                    print(f'[probe {i}/{len(futs)}] new={STAT["probe_new_anchors"]} wall={time.time()-t0:.1f}s', flush=True)
    anchors = [dict(r) for r in con.execute('SELECT * FROM anchors')]
    for a in anchors:
        a['evidence'] = json.loads(a['evidence_json'])
    anchors_by_id = {a['anchor_id']: a for a in anchors}
    # Re-running C2 replaces episode_events but keeps the frozen Stage B anchors.
    con.execute('DELETE FROM episode_events')
    con.commit()
    links, edges = C1.propose_links(anchors, seq, msgs)
    merged = merge_adjacent_links(links, msgs, seq)
    json.dump({'links': links, 'edges': edges, 'probes': probes, 'merged_links': merged},
              open(os.path.join(HERE, 'c1_episode_links_after_probe.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    print('after probe: anchors', len(anchors), 'links', len(links),
          'merged', len(merged), flush=True)
    t1 = time.time()
    all_events = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        futs = [ex.submit(run_episode, con, l, msgs, seq, anchors_by_id)
                for l in links + merged]
        for f in concurrent.futures.as_completed(futs):
            all_events.extend(f.result())
    fallback = fallback_unassigned(con, anchors, all_events, msgs)
    all_events.extend(fallback)
    con.commit()
    stat = dict(STAT)
    stat['anchors_total'] = len(anchors)
    stat['links'] = len(links)
    stat['merged_links'] = len(merged)
    stat['fallback_events'] = len(fallback)
    stat['events'] = len(all_events)
    stat['wall_seconds'] = round(time.time() - t0, 2)
    stat['total_usage'] = {
        'prompt_tokens': stat['probe_usage']['prompt_tokens'] + stat['episode_usage']['prompt_tokens'],
        'completion_tokens': stat['probe_usage']['completion_tokens'] + stat['episode_usage']['completion_tokens'],
    }
    stat['total_usage']['total_tokens'] = stat['total_usage']['prompt_tokens'] + stat['total_usage']['completion_tokens']
    json.dump(stat, open(os.path.join(HERE, 'c2_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    with open(os.path.join(HERE, 'c2_episodes.jsonl'), 'w', encoding='utf-8') as f:
        for e in all_events:
            f.write(json.dumps(e, ensure_ascii=False) + '\n')
    print(json.dumps({k: stat[k] for k in ('probe_calls', 'probe_new_anchors', 'links',
                                           'episode_calls', 'events', 'episode_parse_fail',
                                           'wall_seconds', 'total_usage')}, ensure_ascii=False))
    con.close()


if __name__ == '__main__':
    main()

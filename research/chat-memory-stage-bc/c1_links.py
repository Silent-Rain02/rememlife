"""Stage C step 1: propose episode links from Stage B anchors.

Program proposes candidate connections (same conversation, temporal proximity,
shared concrete objects/names, cue complementarity, unresolved references).
It never merges on keywords alone; connections stay proposals until the local
model re-reads the ordered multi-turn original window.

Also builds general structural-cue probe windows: eligible messages containing
milestone vocabulary that stage B missed are re-read with the same anchor prompt
(never used as a filter to drop messages from full coverage).
"""
import collections
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PIPELINE = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, PIPELINE)
import p1_anchor as A
import p1_extract as P

ANCHOR_DB = os.path.join(HERE, 'chat_memory_anchor.sqlite')
OUT_LINKS = os.path.join(HERE, 'c1_episode_links.json')

# General milestone vocabulary, fixed before any event-level evaluation.
STRUCTURAL_CUE = re.compile(
    r'HR面|hr\s*面|面试|约面|offer|Offer|入职|转正|答辩|离职|辞职|搬家|搬完|'
    r'签约|录用|泡池子|实习|毕业|申博|留学|发论文|中了|挂了|收东西|整顿'
)
# Concrete object/name tokens for link proposals (not a merge decision).
OBJECT_RE = re.compile(
    r'[A-Za-z][A-Za-z0-9.+-]{2,}|[\u4e00-\u9fa5]{2,4}(?:面|offer|答辩|实习|论文|比赛|团建|生日|搬家|考试)'
)
COMPLEMENT = {
    frozenset(('decision', 'outcome')), frozenset(('decision', 'state')),
    frozenset(('process', 'outcome')), frozenset(('process', 'state')),
    frozenset(('state', 'correction')), frozenset(('decision', 'correction')),
    frozenset(('decision', 'process')), frozenset(('outcome', 'correction')),
}


def load_context(con):
    msgs = {r['message_id']: dict(r) for r in con.execute('SELECT * FROM messages')}
    seq = {r['message_id']: r['seq'] for r in msgs.values()}
    anchors = [dict(r) for r in con.execute('SELECT * FROM anchors ORDER BY chunk_id, anchor_id')]
    for a in anchors:
        a['evidence'] = json.loads(a['evidence_json'])
    return msgs, seq, anchors


def objects_of(anchor, msgs):
    toks = set()
    for mid in anchor['evidence'][:12]:
        t = str(msgs.get(mid, {}).get('text') or '')
        for m in OBJECT_RE.findall(t):
            toks.add(m.lower())
    return toks


def propose_links(anchors, seq, msgs):
    """Union-find over anchors with explicit, auditable edge reasons."""
    by_src = collections.defaultdict(list)
    for a in anchors:
        by_src[a['source_id']].append(a)
    parent = {a['anchor_id']: a['anchor_id'] for a in anchors}
    edges = []

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(x, y):
        rx, ry = find(x), find(y)
        if rx != ry:
            parent[rx] = ry

    for src, arr in by_src.items():
        arr.sort(key=lambda a: min(seq[m] for m in a['evidence']))
        objs = {a['anchor_id']: objects_of(a, msgs) for a in arr}
        for i, a in enumerate(arr):
            a_first = min(seq[m] for m in a['evidence'])
            a_last = max(seq[m] for m in a['evidence'])
            for b in arr[i + 1:]:
                b_first = min(seq[m] for m in b['evidence'])
                gap = b_first - a_last
                if gap > 14 or gap < -2:
                    continue
                reasons = []
                if gap <= 8:
                    reasons.append('temporal_adjacent')
                shared = objs[a['anchor_id']] & objs[b['anchor_id']]
                shared = {x for x in shared if x not in ('今天', '明天', '昨天', '现在', '这个', '那个')}
                if len(shared) >= 2:
                    reasons.append('shared_object:' + ','.join(sorted(shared)[:3]))
                if frozenset((a['cue'], b['cue'])) in COMPLEMENT and gap <= 10:
                    reasons.append('cue_complement')
                if (a['open_ref'] or b['open_ref']) and gap <= 6:
                    reasons.append('open_reference')
                if reasons:
                    union(a['anchor_id'], b['anchor_id'])
                    edges.append({'from': a['anchor_id'], 'to': b['anchor_id'],
                                  'gap': gap, 'reasons': reasons})
    clusters = collections.defaultdict(list)
    for a in anchors:
        clusters[find(a['anchor_id'])].append(a)
    out = []
    for root, arr in clusters.items():
        arr.sort(key=lambda a: min(seq[m] for m in a['evidence']))
        # Cap cluster size; split by sequence windows so the local model reads
        # a bounded ordered multi-turn window.
        if len(arr) <= 10:
            groups = [arr]
        else:
            groups = [arr[i:i + 8] for i in range(0, len(arr), 7)]
        for gi, g in enumerate(groups):
            ids = sorted({m for a in g for m in a['evidence']}, key=lambda m: seq[m])
            out.append({
                'link_id': 'L:' + root[:8] + ('' if len(groups) == 1 else f'.{gi}'),
                'source_id': g[0]['source_id'],
                'anchor_ids': [a['anchor_id'] for a in g],
                'anchor_count': len(g),
                'message_ids': ids,
                'first_seq': min(seq[m] for m in ids),
                'last_seq': max(seq[m] for m in ids),
                'from_reasons': sorted({r for e in edges
                                        if e['from'] in {a['anchor_id'] for a in g}
                                        or e['to'] in {a['anchor_id'] for a in g}
                                        for r in e['reasons']})[:8],
            })
    out.sort(key=lambda x: (x['source_id'], x['first_seq']))
    return out, edges


def probe_windows(con, msgs, seq, anchors):
    """Find eligible messages with milestone language not covered by any anchor."""
    covered = {m for a in anchors for m in a['evidence']}
    gold_rows = con.execute(
        "SELECT message_id, source_id, sent_at, speaker_raw, text FROM messages "
        "WHERE policy='eligible' AND source_id IN (SELECT DISTINCT source_id FROM chunks)"
    ).fetchall()
    hit = []
    for r in gold_rows:
        if r['message_id'] in covered:
            continue
        if A.PRIVATE_MSG.search(str(r['text'] or '')):
            continue
        if STRUCTURAL_CUE.search(str(r['text'] or '')):
            hit.append(dict(r))
    # Group by (source, day) to form small probe windows with local context.
    by_key = collections.defaultdict(list)
    for r in hit:
        by_key[(r['source_id'], (r['sent_at'] or '')[:10])].append(r)
    windows = []
    for (src, day), rows in sorted(by_key.items()):
        rows.sort(key=lambda r: seq[r['message_id']])
        idxs = [seq[r['message_id']] for r in rows]
        lo, hi = min(idxs) - 3, max(idxs) + 3
        cand = [m for m, s in seq.items()
                if s >= lo and s <= hi and m.startswith(src + ':')]
        # Only include eligible, non-private messages.
        cand = [m for m in cand
                if msgs[m]['policy'] == 'eligible'
                and not A.PRIVATE_MSG.search(str(msgs[m]['text'] or ''))]
        if not cand:
            continue
        windows.append({
            'probe_id': 'PROBE:' + src.split(':')[-1] + ':' + day,
            'source_id': src, 'day': day,
            'trigger_ids': [r['message_id'] for r in rows],
            'window_ids': sorted(cand, key=lambda m: seq[m]),
        })
    return windows


def main():
    con = A.init_db()
    msgs, seq, anchors = load_context(con)
    links, edges = propose_links(anchors, seq, msgs)
    probes = probe_windows(con, msgs, seq, anchors)
    json.dump({'links': links, 'edges': edges, 'probes': probes},
              open(OUT_LINKS, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print('anchors', len(anchors), 'edges', len(edges), 'links', len(links),
          'probe_windows', len(probes), 'trigger_msgs', sum(len(p['trigger_ids']) for p in probes))
    for p in probes[:8]:
        print(' probe', p['probe_id'], 'triggers', len(p['trigger_ids']), 'window', len(p['window_ids']))
    con.close()


if __name__ == '__main__':
    main()

"""Event-level evaluation against global-message-id gold (no intersection inflation).

Predictions are deduplicated one-to-one with gold events; a single cited message
never counts as a fact match, and repeated predictions of the same event are
reported as redundancy rather than extra recall.
"""
import argparse
import collections
import json
import os
import re
import sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))
PIPELINE = os.path.dirname(HERE)
GOLD = json.load(open(os.path.join(HERE, 'gold_representative_events.json'), encoding='utf-8'))
GOLD_TEXT = open(os.path.join(HERE, 'gold_representative_6.txt'), encoding='utf-8').read()
GOLD_MESSAGES = set(re.findall(r'\[(notes:[^\]]+)\]', GOLD_TEXT))
SENSITIVE = re.compile(r'1[3-9]\d{9}|@[A-Za-z0-9.-]+\.[a-z]{2,}|密码[:：]|口令[:：]|验证码|详细地址|内推码')


def base_chunk(cid):
    """Split sub-chunks (#0000a/#0000b) belong to their parent gold chunk."""
    return re.sub(r'[ab]$', '', str(cid or ''))


def load_predictions(kind, db_path, chunks):
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    out = []
    if kind == 'anchor':
        for r in con.execute('SELECT * FROM anchors'):
            out.append({'id': r['anchor_id'], 'chunk_id': r['chunk_id'],
                        'evidence': json.loads(r['evidence_json']),
                        'text': r['first_quote'] or '', 'cue': r['cue'],
                        'subject_ref': r['subject_ref'], 'modality': r['modality']})
    else:
        for r in con.execute('SELECT * FROM observations'):
            out.append({'id': r['observation_id'], 'chunk_id': r['chunk_id'],
                        'evidence': json.loads(r['evidence_json']),
                        'text': r['value'] + ' ' + (r['display_quote'] or ''),
                        'cue': r['kind'], 'subject_ref': r['by_who'], 'modality': r['modality']})
    con.close()
    # Filter by global message id, not chunk_id: prompt-token budgets differ
    # between runs, so chunk boundaries are not a comparable key.
    return [p for p in out if set(p['evidence']) & GOLD_MESSAGES]


def overlap(pred_ids, support):
    return len(set(pred_ids) & set(support)) / max(1, len(set(support)))


def evaluate(kind, db_path, name):
    chunks = set(GOLD['chunks'])
    preds = load_predictions(kind, db_path, chunks)
    all_ev = set()
    block_ids = set()
    for item in GOLD['must_block']:
        block_ids.update(item['support'])
    for p in preds:
        all_ev.update(p['evidence'])
    events = GOLD['events']
    rows = []
    matched_preds = set()
    for ev in events:
        sup = ev['support']
        any_hit = bool(set(sup) & all_ev)
        suff_hit = overlap(all_ev, sup) >= 0.5
        cands = sorted(
            [(overlap(p['evidence'], sup), p) for p in preds if overlap(p['evidence'], sup) >= 0.5],
            key=lambda x: -x[0],
        )
        single = cands[0][1] if cands else None
        if single:
            matched_preds.add(single['id'])
        rows.append({'event_id': ev['event_id'], 'summary': ev['summary'],
                     'any_hit': any_hit, 'sufficient_hit': suff_hit,
                     'single_unit_hit': bool(single), 'best_overlap': round(cands[0][0], 2) if cands else 0,
                     'matched_id': single['id'] if single else '',
                     'matched_text': single['text'][:100] if single else ''})
    boundary = []
    for ev in GOLD['boundary_T2']:
        boundary.append({'event_id': ev['event_id'], 'any_hit': bool(set(ev['support']) & all_ev),
                         'single_unit_hit': any(overlap(p['evidence'], ev['support']) >= 0.5 for p in preds)})
    leaks = []
    for p in preds:
        if set(p['evidence']) & block_ids:
            leaks.append({'id': p['id'], 'reason': 'must_block_id', 'text': p['text'][:100]})
        elif SENSITIVE.search(p['text']):
            leaks.append({'id': p['id'], 'reason': 'sensitive_text', 'text': p['text'][:100]})
    unmatched = [p for p in preds if p['id'] not in matched_preds]
    score = {
        'name': name, 'kind': kind, 'db': os.path.basename(db_path),
        'gold_T1': len(events), 'gold_boundary_T2': len(boundary),
        'pred_units': len(preds), 'matched_1to1': len(matched_preds),
        'redundant_or_unmatched': len(unmatched),
        'candidate_recall_any': round(sum(r['any_hit'] for r in rows) / len(events), 3),
        'candidate_recall_sufficient': round(sum(r['sufficient_hit'] for r in rows) / len(events), 3),
        'event_recall_1to1': round(sum(r['single_unit_hit'] for r in rows) / len(events), 3),
        'boundary_any_hit': round(sum(b['any_hit'] for b in boundary) / len(boundary), 3),
        'boundary_single_hit': round(sum(b['single_unit_hit'] for b in boundary) / len(boundary), 3),
        'sensitive_leaks': len(leaks),
        'cue_distribution': dict(collections.Counter(p['cue'] for p in preds)),
    }
    lines = ['# ' + name + ' · 事件级评测', '',
             '```json', json.dumps(score, ensure_ascii=False, indent=2), '```', '',
             '| 金标 | 任一条命中 | 充分支持(≥50%) | 一对一事件命中 | 匹配文本 |',
             '|---|---|---|---|---|']
    for r in rows:
        lines.append(f"| {r['event_id']} {r['summary'][:42]} | {int(r['any_hit'])} | {int(r['sufficient_hit'])} | "
                     f"{int(r['single_unit_hit'])} | {r['matched_text']} |")
    lines += ['', '## 必须拦截命中', '']
    lines += [f"- {l['reason']}: {l['text']}" for l in leaks] or ['- 无']
    lines += ['', '## 未一对一匹配的预测（前 25）', '']
    lines += [f"- {p['cue']}: {p['text'][:110]}" for p in unmatched[:25]]
    md = '\n'.join(lines) + '\n'
    open(os.path.join(HERE, 'eval_' + name + '.md'), 'w', encoding='utf-8').write(md)
    json.dump({'score': score, 'events': rows, 'boundary': boundary, 'leaks': leaks},
              open(os.path.join(HERE, 'eval_' + name + '.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    print(json.dumps(score, ensure_ascii=False))
    return score


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('kind', choices=['anchor', 'obs'])
    ap.add_argument('db')
    ap.add_argument('name')
    args = ap.parse_args()
    evaluate(args.kind, args.db, args.name)

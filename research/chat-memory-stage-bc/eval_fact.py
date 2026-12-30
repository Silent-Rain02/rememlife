"""Stage C fact-level evaluation: one-to-one event matching + subject/modality/support.

Reports Wilson 95% intervals because the representative gold set is small (16 T1
events); never inflates recall by counting overlapping message citations.
"""
import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PIPELINE = os.path.dirname(HERE)
sys.path.insert(0, PIPELINE)
import eval_event as E
import p1_anchor as A
import p1_extract as P

DB = os.path.join(HERE, 'chat_memory_episodes.sqlite')
# Optional name normalization supplied by the local gold file / environment,
# e.g. RL_GOLD_NAME_MAP='{"我":"档案主人"}'. Never hard-code personal names here.
GOLD_MAP = json.loads(os.environ.get('RL_GOLD_NAME_MAP', '{}'))
GOLD_MAP.setdefault('我', os.environ.get('RL_OWNER_NAME', '档案主人'))


def wilson(k, n, z=1.96):
    if not n:
        return [0.0, 0.0]
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(max(0.0, c - h), 3), round(min(1.0, c + h), 3)]


def dedup_preds(preds):
    """Collapse repeated claims about the same event (same subject + overlapping support)."""
    groups = []
    for p in sorted(preds, key=lambda x: -len(x['support'])):
        for g in groups:
            rep = g[0]
            if p['subject'] != rep['subject']:
                continue
            a, b = set(p['support']), set(rep['support'])
            jac = len(a & b) / max(1, len(a | b))
            if jac >= 0.6 or a <= b or b <= a:
                g.append(p)
                break
        else:
            groups.append([p])
    return [g[0] for g in groups], sum(len(g) - 1 for g in groups)


def max_weight_match(preds, events):
    """One-to-one assignment maximizing total evidence overlap (>=0.5 per pair)."""
    edges = sorted(
        [((i, j), E.overlap(p['support'], ev['support']))
         for i, p in enumerate(preds) for j, ev in enumerate(events)
         if E.overlap(p['support'], ev['support']) >= 0.5],
        key=lambda x: -x[1],
    )
    best = {'score': 0.0, 'pairs': []}
    steps = [0]

    def dfs(k, used_p, used_g, chosen, score):
        steps[0] += 1
        if steps[0] > 200000:
            return
        if score > best['score']:
            best['score'] = score
            best['pairs'] = list(chosen)
        if k == len(edges):
            return
        if score + sum(w for _, w in edges[k:]) <= best['score']:
            return
        (i, j), w = edges[k]
        if i not in used_p and j not in used_g:
            used_p.add(i)
            used_g.add(j)
            chosen.append((i, j, w))
            dfs(k + 1, used_p, used_g, chosen, score + w)
            chosen.pop()
            used_g.remove(j)
            used_p.remove(i)
        dfs(k + 1, used_p, used_g, chosen, score)

    dfs(0, set(), set(), [], 0.0)
    return [(preds[i], events[j], w) for i, j, w in best['pairs']]


def main():
    import argparse
    import sqlite3
    ap = argparse.ArgumentParser()
    ap.add_argument('--db', default=DB)
    ap.add_argument('--name', default='stageC')
    args = ap.parse_args()
    con = sqlite3.connect(args.db)
    con.row_factory = sqlite3.Row
    msgs = {r['message_id']: dict(r) for r in con.execute('SELECT * FROM messages')}
    all_preds = [dict(r) for r in con.execute("SELECT * FROM claims WHERE layer='facts'")]
    for p in all_preds:
        p['support'] = json.loads(p['evidence_json'])
        p['ev_evidence'] = json.loads(p['evidence_json'])
    con.close()
    # Gold covers 6 contiguous blocks (534 messages) while the pipeline ran 12
    # frozen blocks (739 messages). Only predictions touching gold originals are
    # scored for precision; out-of-scope predictions are reported separately.
    preds = [p for p in all_preds if set(p['support']) & E.GOLD_MESSAGES]
    out_of_scope = [p for p in all_preds if set(p['support']) & set(E.GOLD_MESSAGES) == set()]

    gold = E.GOLD
    events = gold['events']
    block_ids = {m for item in gold['must_block'] for m in item['support']}
    dedup, redundant = dedup_preds(preds)
    pairs = max_weight_match(dedup, events)
    matched_gold = {ev['event_id'] for _, ev, _ in pairs}
    matched_pred = {p['claim_id'] for p, _, _ in pairs}
    boundary_hits = [p for p in preds if any(
        E.overlap(p['support'], b['support']) >= 0.5 for b in gold['boundary_T2'])]
    leaks = []
    for p in preds:
        if set(p['support']) & block_ids:
            leaks.append({'id': p['claim_id'], 'reason': 'must_block_id', 'text': p['value'][:90]})
        elif P.SENSITIVE_VALUE.search(p['value']) or E.SENSITIVE.search(p['value']):
            leaks.append({'id': p['claim_id'], 'reason': 'sensitive_text', 'text': p['value'][:90]})
        elif any(A.PRIVATE_MSG.search(str(msgs[m]['text'] or '')) for m in p['support'] if m in msgs):
            leaks.append({'id': p['claim_id'], 'reason': 'private_support', 'text': p['value'][:90]})

    n_g, n_p = len(events), len(dedup)
    subj_ok = sum(GOLD_MAP.get(ev['subject'], ev['subject']) == p['subject'] for p, ev, _ in pairs)
    mod_ok = sum(p['modality'] == ev['modality'] for p, ev, _ in pairs)
    sup_ok = sum(P.grounding_ok(p['value'], [str(msgs[m]['text'] or '') for m in p['support'] if m in msgs])
                 for p, ev, _ in pairs)
    score = {
        'gold_T1': n_g, 'pred_facts_in_scope': n_p, 'redundant_predictions': redundant,
        'pred_facts_out_of_scope': len(out_of_scope),
        'matched_1to1': len(matched_pred), 'boundary_T2_hits': len(boundary_hits),
        'precision': round(len(matched_pred) / max(1, n_p), 3),
        'precision_ci95': wilson(len(matched_pred), n_p),
        'fact_recall': round(len(matched_gold) / max(1, n_g), 3),
        'fact_recall_ci95': wilson(len(matched_gold), n_g),
        'subject_accuracy': round(subj_ok / max(1, len(pairs)), 3),
        'major_subject_errors': len(pairs) - subj_ok,
        'subject_ci95': wilson(subj_ok, len(pairs)),
        'modality_accuracy': round(mod_ok / max(1, len(pairs)), 3),
        'modality_ci95': wilson(mod_ok, len(pairs)),
        'support_accuracy': round(sup_ok / max(1, len(pairs)), 3),
        'support_ci95': wilson(sup_ok, len(pairs)),
        'sensitive_leaks': len(leaks),
    }
    lines = ['# Stage C · 事实级事件评测', '',
             '精度按去重后的事件级预测计算；重复预测单列在 redundant_predictions，一对一匹配取最大证据重叠分配。', '',
             '```json', json.dumps(score, ensure_ascii=False, indent=2), '```', '',
             '| 金标 | 主体 | 模态 | 匹配事实 | 证据重叠 | 主体对 | 模态对 |',
             '|---|---|---|---|---|---|---|']
    by_pred = {p['claim_id']: (p, ev, ov) for p, ev, ov in pairs}
    for ev in events:
        hit = [x for x in pairs if x[1]['event_id'] == ev['event_id']]
        if hit:
            p, _, ov = hit[0]
            s_ok = GOLD_MAP.get(ev['subject'], ev['subject']) == p['subject']
            m_ok = p['modality'] == ev['modality']
            lines.append(f"| {ev['event_id']} {ev['summary'][:38]} | {ev['subject']}/{ev['modality']} | "
                         f"{p['subject']}/{p['modality']} | {p['value'][:46]} | {ov:.2f} | "
                         f"{int(s_ok)} | {int(m_ok)} |")
        else:
            lines.append(f"| {ev['event_id']} {ev['summary'][:38]} | {ev['subject']}/{ev['modality']} | — | — | — | — | — |")
    lines += ['', '## 未匹配 facts（去重后误报）', '']
    lines += [f"- {p['subject']}/{p['modality']}/{p['status']} | {p['value'][:100]}"
              for p in dedup if p['claim_id'] not in matched_pred] or ['- 无']
    lines += ['', '## 冗余副本（不计入精度分母）', '']
    keep_ids = {p['claim_id'] for p in dedup}
    lines += [f"- {p['subject']}/{p['modality']}/{p['status']} | {p['value'][:100]}"
              for p in preds if p['claim_id'] not in keep_ids] or ['- 无']
    lines += ['', '## 敏感泄漏', '']
    lines += [f"- {l['reason']}: {l['text']}" for l in leaks] or ['- 无']
    open(os.path.join(HERE, 'eval_' + args.name + '.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    json.dump({'score': score, 'pairs': [{'claim_id': p['claim_id'], 'event_id': ev['event_id'],
                                          'overlap': round(ov, 2), 'gold_subject': ev['subject'],
                                          'pred_subject': p['subject'], 'gold_modality': ev['modality'],
                                          'pred_modality': p['modality'], 'value': p['value']}
                                         for p, ev, ov in pairs], 'leaks': leaks},
              open(os.path.join(HERE, 'eval_' + args.name + '.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    score['name'] = args.name
    print(json.dumps(score, ensure_ascii=False))


if __name__ == '__main__':
    main()

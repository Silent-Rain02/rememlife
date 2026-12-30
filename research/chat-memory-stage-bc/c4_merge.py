"""Stage C step 4b: deterministic event-level merge of duplicate facts.

The evaluation deduplicates repeated claims about the same event before scoring
precision, but the written ledger did not: the same event could appear as two or
three cards with different partial citations. This pass applies the exact same
grouping rule as eval_fact.dedup_preds inside the pipeline, merges the evidence
into one representative claim, and marks the copies as context (never deleting
originals). No model calls, no changes to subject/modality/state.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import p1_anchor as A
import eval_fact as F

DB = os.path.join(HERE, 'chat_memory_episodes.sqlite')


def main():
    con = A.connect(DB)
    rows = [dict(r) for r in con.execute("SELECT * FROM claims WHERE layer='facts' ORDER BY claim_id")]
    for r in rows:
        r['support'] = json.loads(r['evidence_json'])
        r['gate'] = json.loads(r['gate_reasons_json'] or '[]')
    dedup, redundant = F.dedup_preds(rows)
    # Reconstruct groups so every duplicate points to the exact representative.
    reps = {p['claim_id']: p for p in dedup}
    groups = {}
    for p in rows:
        rep = reps.get(p['claim_id'])
        if rep is None:
            # Find the representative whose group this claim belongs to.
            for cand in dedup:
                a, b = set(p['support']), set(cand['support'])
                if p['subject'] == cand['subject'] and (
                        len(a & b) / max(1, len(a | b)) >= 0.6 or a <= b or b <= a):
                    rep = cand
                    break
        if rep is None or rep['claim_id'] == p['claim_id']:
            continue
        groups.setdefault(rep['claim_id'], []).append(p)
    report = {'input_facts': len(rows), 'representatives': len(dedup),
              'redundant_detected': redundant, 'merged_groups': 0,
              'merged_claims': 0, 'evidence_unions': 0, 'groups': []}
    for rep_id, copies in groups.items():
        rep = reps[rep_id]
        union = list(dict.fromkeys(rep['support']))
        for c in copies:
            before = len(union)
            union.extend(c['support'])
            union = list(dict.fromkeys(union))
            reasons = list(c['gate']) + ['归并:duplicate_of:' + rep_id]
            con.execute("UPDATE claims SET layer='context', gate_reasons_json=? WHERE claim_id=?",
                        (json.dumps(reasons, ensure_ascii=False), c['claim_id']))
        r_rep = list(rep['gate']) + [f'归并:merged={len(copies)}']
        con.execute('UPDATE claims SET evidence_json=?, gate_reasons_json=? WHERE claim_id=?',
                    (json.dumps(union, ensure_ascii=False), json.dumps(r_rep, ensure_ascii=False), rep_id))
        report['merged_groups'] += 1
        report['merged_claims'] += len(copies)
        report['evidence_unions'] += len(union) - len(rep['support'])
        report['groups'].append({'representative': rep_id, 'value': rep['value'][:80],
                                 'merged': [c['claim_id'] for c in copies],
                                 'support_before': len(rep['support']),
                                 'support_after': len(union)})
    con.commit()
    left = con.execute("SELECT count(*) FROM claims WHERE layer='facts'").fetchone()[0]
    report['facts_after'] = left
    json.dump(report, open(os.path.join(HERE, 'c4_merge_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    print(json.dumps({k: report[k] for k in ('input_facts', 'representatives', 'merged_groups',
                                             'merged_claims', 'evidence_unions', 'facts_after')},
                     ensure_ascii=False))
    con.close()


if __name__ == '__main__':
    main()

"""Replay deterministic C3 program gates on frozen model outputs (no cloud calls)."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import p1_anchor as A
import c2_episodes as C2E
import c3_claims as C3
import p2_subjects as S


def main():
    con = A.connect(C3.DB)
    msgs, seq = C2E.load_msgs(con)
    sp_map, alias, ids, sources = S.build_map(con)
    names = sorted({S.OWNER} | set(sp_map.values()) | set(alias.values()))
    events = {}
    for r in con.execute('SELECT * FROM episode_events'):
        e = dict(r)
        e['evidence'] = json.loads(e['evidence_json'])
        events[e['event_id']] = e
    frozen = json.load(open(os.path.join(HERE, 'c3_claims.json'), encoding='utf-8'))
    out, repairs = [], {}
    for c in frozen:
        ev = events[c['event_id']]
        _, id_map = C3.build_prompt(ev, msgs, seq, names, sp_map)
        c = dict(c)
        before = (c['subject'], c['modality'], c['layer'], tuple(c['support']))
        c = C3.apply_gates(c, ev, msgs, seq, names, sp_map, alias, id_map)
        after = (c['subject'], c['modality'], c['layer'], tuple(c['support']))
        if before != after:
            repairs[c['event_id']] = {'before': list(before), 'after': list(after),
                                      'repairs': c['repairs']}
        out.append(c)
    con.execute('DELETE FROM claims')
    for c in out:
        con.execute(
            'INSERT OR REPLACE INTO claims VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            (c['event_id'], c['event_id'], c['link_id'], c['source_id'], c['kind'],
             c['subject'], c['stated_by'], c['modality'], c['status'], c['slot'],
             c['scope'], c['layer'], c['value'], c['qualifier'], c['time_range'],
             c['time_precision'], json.dumps(c['support'], ensure_ascii=False),
             int(c['stateful']), json.dumps(c['gate_reasons'], ensure_ascii=False), A.now()),
        )
    versions = C3.build_state_versions(con, out)
    con.commit()
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='c3_claims_r3.json')
    ap.add_argument('--report', default='c3_reapply_report.json')
    args = ap.parse_args()
    json.dump(out, open(os.path.join(HERE, args.out), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    summary = {'input': len(frozen), 'facts': sum(c['layer'] == 'facts' for c in out),
               'context': sum(c['layer'] == 'context' for c in out),
               'changed': len(repairs), 'state_versions': len(versions), 'repairs': repairs}
    json.dump(summary, open(os.path.join(HERE, args.report), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    print(json.dumps({k: summary[k] for k in ('input', 'facts', 'context', 'changed', 'state_versions')},
                     ensure_ascii=False))
    con.close()


if __name__ == '__main__':
    main()

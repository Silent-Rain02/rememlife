"""P2 step 3: build state chains and merge duplicate-evidence observations.

Program-side deterministic work only. Model classifications decide semantics;
this script validates stateful flags, links superseded states, merges near
duplicates while keeping every evidence id, and exports facts / context layers.
"""
import argparse
import collections
import datetime
import json
import os
import re
import sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))
import p2_subjects as S

ADDRESS_VALUE = re.compile(r'收件人|详细地址|所在地区|邮政编码|快递架|菜鸟驿站|号楼|单元\d+层')

STATEFUL_GATE = {
    '住处': (re.compile(r'住到|搬到|搬了|住在|入住|租了|月租|房租|宿舍'),
             re.compile(r'地址|快递|外卖柜|驿站|门口|民宿|酒店|宝宝|u盘|U盘|家了|搬东西')),
    '工作': (re.compile(r'入职|实习|转正|离职|offer|录用|签约|在.{0,6}(?:实习|工作)'),
             re.compile(r'转正率|同学|师弟|别人|面试超过')),
    '学业': (re.compile(r'考研|保研|答辩|开题|课程|学分|选了.{0,4}门|论文题目|入党培训|中期报告'),
             re.compile(r'师弟|别人|同学')),
    '长期目标': (re.compile(r'打算|计划|目标|方向|狠赚|找对象'), None),
}


def parse_day(s):
    try:
        return datetime.date.fromisoformat(str(s or '')[:10])
    except ValueError:
        return None


def bigrams(s):
    return {s[i:i + 2] for i in range(len(s) - 1)}


def similar(a, b):
    x, y = bigrams(a), bigrams(b)
    if not x or not y:
        return False
    return len(x & y) / min(len(x), len(y)) >= 0.55


def gate_stateful(row, cls):
    if not cls['stateful'] or cls['layer'] != 'facts':
        return False
    rule = STATEFUL_GATE.get(cls['slot'])
    if not rule:
        return False
    pos, neg = rule
    v = row['value']
    if not pos.search(v):
        return False
    if neg and neg.search(v):
        return False
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--db', default=os.path.join(HERE, 'chat_memory_v4.sqlite'))
    ap.add_argument('--cls', default=os.path.join(HERE, 'p2_classifications_v2.json'))
    args = ap.parse_args()
    con = sqlite3.connect(args.db)
    con.row_factory = sqlite3.Row
    rows = [dict(r) for r in con.execute('SELECT * FROM observations')]
    sp_map, _, person_ids, _ = S.build_map(con)
    con.close()
    cls = json.load(open(args.cls, encoding='utf-8'))

    records = []
    for r in rows:
        # Missing classification must stay in the original-text candidate layer,
        # never be promoted to a visible fact by default.
        c = cls.get(r['observation_id'], {'subject': S.resolve(r, sp_map), 'slot': 'none',
                                          'layer': 'context', 'stateful': False, 'source': 'fallback'})
        if ADDRESS_VALUE.search(r['value']) or re.search(r'1[3-9]\d{9}', r['value']):
            c = dict(c, layer='context')
        stateful = gate_stateful(r, c)
        records.append({
            'observation_id': r['observation_id'], 'source_id': r['source_id'],
            'kind': r['kind'], 'when_text': r['when_text'], 'by_who': r['by_who'],
            'value': r['value'], 'modality': r['modality'],
            'evidence': json.loads(r['evidence_json']),
            'display_quote': r['display_quote'],
            'subject': c['subject'], 'person_id': person_ids.get(c['subject'], ''),
            'slot': c['slot'], 'layer': c['layer'],
            'stateful': stateful, 'current': False, 'superseded_by': None,
            'merged_into': None, 'merged_ids': [], 'classifier': c.get('source', 'model'),
        })
    by_id = {r['observation_id']: r for r in records}
    facts = [r for r in records if r['layer'] == 'facts']
    context = [r for r in records if r['layer'] == 'context']

    # 1. State version chains: newest dated state is current; older ones point to successor.
    chains = collections.defaultdict(list)
    for r in facts:
        if r['stateful']:
            chains[(r['subject'], r['slot'])].append(r)
    chain_out = []
    for (subj, slot), arr in sorted(chains.items()):
        arr.sort(key=lambda x: (parse_day(x['when_text']) or datetime.date.min, x['when_text']))
        # Drop exact-value repeats within 14 days (keep the earliest evidence for the same state)
        dedup = []
        for r in arr:
            if dedup and similar(r['value'], dedup[-1]['value']) and \
               parse_day(r['when_text']) and parse_day(dedup[-1]['when_text']) and \
               abs((parse_day(r['when_text']) - parse_day(dedup[-1]['when_text'])).days) <= 14:
                dedup[-1]['evidence'] = list(dict.fromkeys(dedup[-1]['evidence'] + r['evidence']))
                r['merged_into'] = dedup[-1]['observation_id']
                dedup[-1]['merged_ids'].append(r['observation_id'])
            else:
                dedup.append(r)
        for i, r in enumerate(dedup):
            if i < len(dedup) - 1:
                r['superseded_by'] = dedup[i + 1]['observation_id']
            else:
                r['current'] = True
        chain_out.append({'subject': subj, 'person_id': person_ids.get(subj, ''), 'slot': slot, 'versions': [
            {'observation_id': r['observation_id'], 'when': r['when_text'], 'value': r['value'],
             'evidence': r['evidence'], 'current': r['current'], 'superseded_by': r['superseded_by'],
             'merged_ids': r['merged_ids']}
            for r in dedup
        ]})

    # 2. Near-duplicate merge within the same (subject, slot), excluding state chains.
    groups = collections.defaultdict(list)
    for r in facts:
        if not r['stateful'] and r['slot'] != 'none' and r['merged_into'] is None:
            groups[(r['subject'], r['slot'])].append(r)
    for (subj, slot), arr in groups.items():
        arr.sort(key=lambda x: (parse_day(x['when_text']) or datetime.date.min, x['when_text']))
        kept = []
        for r in arr:
            hit = None
            for k in kept:
                if similar(r['value'], k['value']) and parse_day(r['when_text']) and \
                   parse_day(k['when_text']) and \
                   abs((parse_day(r['when_text']) - parse_day(k['when_text'])).days) <= 14:
                    hit = k
                    break
            if hit:
                r['merged_into'] = hit['observation_id']
                hit['evidence'] = list(dict.fromkeys(hit['evidence'] + r['evidence']))
                hit['merged_ids'].append(r['observation_id'])
            else:
                kept.append(r)

    active_facts = [r for r in facts if not r['merged_into']]
    def dump(path, arr):
        with open(os.path.join(HERE, path), 'w', encoding='utf-8') as f:
            for r in arr:
                f.write(json.dumps(r, ensure_ascii=False) + '\n')
    dump('p2_facts.jsonl', active_facts)
    dump('p2_context.jsonl', context)
    json.dump({'chains': chain_out}, open(os.path.join(HERE, 'p2_state_chains_final.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)

    report = {
        'input_observations': len(records),
        'facts_layer': len(facts), 'context_layer': len(context),
        'active_facts_after_merge': len(active_facts),
        'duplicates_merged': sum(len(r['merged_ids']) for r in active_facts),
        'stateful_validated': sum(1 for r in records if r['stateful']),
        'state_chains': [len(c['versions']) for c in chain_out],
        'multi_version_chains': len([c for c in chain_out if len(c['versions']) >= 2]),
        'by_slot': dict(collections.Counter(r['slot'] for r in active_facts)),
        'by_subject': dict(collections.Counter(r['subject'] for r in active_facts)),
        'classifier_fallback': sum(1 for r in records if r['classifier'] == 'fallback'),
    }
    json.dump(report, open(os.path.join(HERE, 'p2_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    lines = ['# P2 归并结果', '', '```json', json.dumps(report, ensure_ascii=False, indent=2), '```',
             '', '## 稳定属性版本链', '']
    for c in chain_out:
        if len(c['versions']) < 2:
            continue
        lines.append(f'## {c["subject"]} · {c["slot"]}（{len(c["versions"])} 版）')
        for v in c['versions']:
            tag = '当前' if v['current'] else '被替代'
            lines.append(f'- [{tag}] {str(v["when"])[:10]} {v["value"]}')
        lines.append('')
    open(os.path.join(HERE, 'p2_audit.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()

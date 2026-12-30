"""Export staging observations and run automatic evidence/quality checks."""
import argparse
import collections
import json
import random
import re

from common import DB_PATH, PIPELINE, connect

FORBIDDEN = re.compile(
    r'圣诞节|平安夜|情人节当天|七夕当天|某件事|某个(?:特点|消息|事情|细节|原因)|'
    r'信息协调者|支持者|型角色|型的人|建议你|你应该|不妨|可以试试'
)
PHONE = re.compile(r'1[3-9]\d{9}|\d{3,4}-\d{7,8}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tag', default='pilot_notes')
    args = ap.parse_args()
    con = connect()
    msgs = {r['message_id']: dict(r) for r in con.execute('SELECT * FROM messages')}
    obs = [dict(r) for r in con.execute('SELECT * FROM observations ORDER BY created_at')]
    out_jsonl = PIPELINE + f'/observations_{args.tag}.jsonl'
    with open(out_jsonl, 'w', encoding='utf-8') as f:
        for o in obs:
            f.write(json.dumps(o, ensure_ascii=False) + '\n')

    stats = {
        'observations': len(obs),
        'by_kind': dict(collections.Counter(o['kind'] for o in obs)),
        'by_modality': dict(collections.Counter(o['modality'] for o in obs)),
        'evidence_count': dict(collections.Counter(len(json.loads(o['evidence_json'])) for o in obs)),
        'quote_exact': 0, 'quote_missing': 0, 'evidence_missing': 0,
        'speaker_matches': 0, 'time_matches': 0,
        'redline_hits': 0, 'phone_leaks': 0, 'duplicate_values': 0,
    }
    seen = set()
    for o in obs:
        ev = json.loads(o['evidence_json'])
        first = msgs.get(ev[0]) if ev else None
        if not all(m in msgs for m in ev):
            stats['evidence_missing'] += 1
        if first:
            if o['display_quote'] == first['text'][:240] or o['display_quote'] + ' …[截断]' == first['text'][:240]:
                stats['quote_exact'] += 1
            else:
                stats['quote_missing'] += 1
            if o['by_who'] == first['speaker_id']:
                stats['speaker_matches'] += 1
            if o['when_text'] == first['sent_at']:
                stats['time_matches'] += 1
        if FORBIDDEN.search(o['value']):
            stats['redline_hits'] += 1
        if PHONE.search(o['value'] + o['display_quote']):
            stats['phone_leaks'] += 1
        key = (o['source_id'], o['value'])
        if key in seen:
            stats['duplicate_values'] += 1
        seen.add(key)
    rng = random.Random(20261229)
    sample = rng.sample(obs, min(20, len(obs)))
    lines = ['# P1 试点自动抽检', '', '```json', json.dumps(stats, ensure_ascii=False, indent=2), '```', '',
             '## 随机 20 条（含原文证据）', '']
    for o in sample:
        ev = json.loads(o['evidence_json'])
        lines.append(f"- **{o['kind']} / {o['modality']}** {o['value']}")
        for m in ev[:3]:
            r = msgs.get(m)
            if r:
                lines.append(f"  - `{m}` {r['sent_at']} {r['speaker_raw']}：{r['text'][:120].replace(chr(10), ' / ')}")
        lines.append('')
    report = PIPELINE + f'/p1_audit_{args.tag}.md'
    open(report, 'w', encoding='utf-8').write('\n'.join(lines))
    print(json.dumps(stats, ensure_ascii=False))
    print('saved', out_jsonl, report)


if __name__ == '__main__':
    main()

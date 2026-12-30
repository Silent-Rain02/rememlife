"""P3 step 1: render P2 fact layer into RememLife-shaped recall cards and run
end-to-end evidence / privacy / identity acceptance checks.

Read-only with respect to the real archive. All output goes to p3_e2e/.
"""
import collections
import json
import os
import re
import sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'p3_e2e')
ARCHIVE = os.environ.get('RL_ARCHIVE_DIR', os.path.join(os.path.expanduser('~'), 'rememlife-archive', '40_日记'))
OWNER = os.environ.get('RL_OWNER_NAME', '档案主人')

SENSITIVE = re.compile(r'(?:\b1[3-9]\d{9}\b|\b\d{16,19}\b|密码|验证码|银行卡|详细地址|所在地区|收件人)')
DETAIL = re.compile(r'(?:\d{3,4}元|\d+\.\d+月租|\d+(?:k|K)/月|号一单元|号楼|路\d+号)')
ADDRESS = re.compile(r'(?:详细地址|所在地区|地址|邮政编码|收件人|姓名)\s*[:：]\s*[^\n]+')


def mask_quote(s):
    """Redact contact details and street addresses while keeping the line readable."""
    out = ADDRESS.sub('[地址信息]', str(s or ''))
    out = re.sub(r'(密码|口令|验证码)\s*[:：为]?\s*\S+', r'\1 [已遮挡]', out)
    out = re.sub(r'1[3-9]\d{9}|\d{3,4}-\d{7,8}', '[联系方式]', out)
    out = re.sub(r'\b\d{16,19}\b', '[账号]', out)
    return out[:240]


def load_jsonl(name):
    return [json.loads(l) for l in open(os.path.join(HERE, name), encoding='utf-8') if l.strip()]


def main():
    os.makedirs(OUT, exist_ok=True)
    con = sqlite3.connect(os.path.join(HERE, 'chat_memory_v4.sqlite'))
    con.row_factory = sqlite3.Row
    msgs = {r['message_id']: dict(r) for r in con.execute('SELECT * FROM messages')}
    sources = {r['source_id']: dict(r) for r in con.execute('SELECT * FROM sources')}
    con.close()

    facts = load_jsonl('p2_facts.jsonl')
    context = load_jsonl('p2_context.jsonl')
    chains = json.load(open(os.path.join(HERE, 'p2_state_chains_final.json'), encoding='utf-8'))['chains']
    rel = json.load(open(os.path.join(ARCHIVE, 'output-rules', 'relationships.json'), encoding='utf-8'))
    person_ids = {p['name']: p['id'] for p in rel['people']}
    superseded = {}
    chain_current = {}
    for c in chains:
        for v in c['versions']:
            if v['current']:
                chain_current[v['observation_id']] = c['slot']
            if v['superseded_by']:
                superseded[v['observation_id']] = v['superseded_by']

    cards, problems = [], []
    for i, r in enumerate(facts, 1):
        ev = []
        for mid in r['evidence']:
            m = msgs.get(mid)
            if not m:
                problems.append(('missing_message', r['observation_id'], mid))
                continue
            src = sources.get(m['source_id'], {})
            file = 'chat/' + os.path.basename(src.get('note_path') or '')
            masked = mask_quote(m['text'])
            ev.append({'message_id': mid, 'file': file, 'line': m['raw_line_start'],
                       'speaker': m['speaker_raw'], 'quote': masked,
                       'redacted': masked != m['text']})
        if not ev:
            problems.append(('no_evidence', r['observation_id'], ''))
        pid = 'self' if r['subject'] == OWNER else person_ids.get(r['subject'], '')
        state = 'superseded' if r['observation_id'] in superseded else ('current' if r['observation_id'] in chain_current else 'active')
        card = {
            'card_id': 'rc-' + r['observation_id'][:12],
            'observation_id': r['observation_id'],
            'subject': r['subject'], 'person_id': pid,
            'slot': r['slot'], 'state': state,
            'when': (r['when_text'] or '')[:10],
            'statement': r['value'], 'kind': r['kind'],
            'display_quote': mask_quote(r['display_quote']),
            'evidence': ev,
            'needs_review': any(e['redacted'] for e in ev),
        }
        cards.append(card)
        if SENSITIVE.search(r['value']) or SENSITIVE.search(card['display_quote']):
            problems.append(('sensitive', card['card_id'], r['value'][:80]))
        for e in ev:
            if SENSITIVE.search(e['quote']):
                problems.append(('sensitive_quote', card['card_id'], e['quote'][:80]))

    # Chat facts are recall-card material only. Portrait material still excludes
    # chat/ by design; this packet is for a controlled comparison experiment.
    material = {'schema': 'rememlife-persona-material/v2', 'scope': 'chat_fact_comparison',
                'optInOnly': True, 'asOf': max((c['when'] for c in cards if c['when']), default=''),
                'byPerson': {}}
    for c in cards:
        if not c['person_id'] or c['state'] == 'superseded' or DETAIL.search(c['statement']):
            continue
        rec = {'kind': 'chat_fact_candidate', 'recordId': c['card_id'],
               'statement': c['statement'], 'candidateDate': c['when'], 'topic': c['slot'],
               'evidence': [{'file': e['file'], 'quote': e['quote'], 'kind': 'chat_excerpt'} for e in c['evidence']]}
        material['byPerson'].setdefault(c['person_id'], []).append(rec)

    def dump(name, obj):
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            if isinstance(obj, list):
                for x in obj:
                    f.write(json.dumps(x, ensure_ascii=False) + '\n')
            else:
                json.dump(obj, f, ensure_ascii=False, indent=2)

    dump('recall_cards.jsonl', cards)
    dump('context_index.jsonl', context)
    dump('persona_material_comparison.json', material)

    stats = {
        'recall_cards': len(cards), 'context_index': len(context),
        'with_rememlife_person_id': sum(1 for c in cards if c['person_id']),
        'owner_cards': sum(1 for c in cards if c['subject'] == OWNER),
        'superseded_cards': sum(1 for c in cards if c['state'] == 'superseded'),
        'current_version_cards': sum(1 for c in cards if c['state'] == 'current'),
        'evidence_total': sum(len(c['evidence']) for c in cards),
        'redacted_evidence_cards': sum(1 for c in cards if any(e['redacted'] for e in c['evidence'])),
        'by_subject': dict(collections.Counter(c['subject'] for c in cards)),
        'by_slot': dict(collections.Counter(c['slot'] for c in cards)),
        'comparison_material_people': {k: len(v) for k, v in material['byPerson'].items()},
        'problems': problems,
    }
    dump('e2e_stats.json', stats)

    lines = ['# P3 端到端阅读验收', '',
             '```json', json.dumps(stats, ensure_ascii=False, indent=2), '```', '',
             '## 回忆卡样例（按主体分层，各 3 条）', '']
    by_subj = collections.defaultdict(list)
    for c in cards:
        by_subj[c['subject']].append(c)
    for subj, arr in sorted(by_subj.items(), key=lambda kv: -len(kv[1])):
        lines.append(f'### {subj}（{len(arr)} 条）')
        for c in arr[:3]:
            quote = (c['display_quote'] or '')[:80].replace('\n', ' / ')
            lines.append(f'- [{c["slot"]} · {c["state"]} · {c["when"]}] {c["statement"]}')
            lines.append(f'  原文：{quote} ｜ 出处：{c["evidence"][0]["file"]}:{c["evidence"][0]["line"]}')
        lines.append('')
    lines.append('## 版本链（当前状态）')
    for ch in chains:
        if len(ch['versions']) < 2:
            continue
        cur = [v for v in ch['versions'] if v['current']]
        lines.append(f'- {ch["subject"]} · {ch["slot"]}：{len(ch["versions"])} 版，当前为「{cur[0]["value"] if cur else "无"}」')
    lines.append('')
    open(os.path.join(OUT, 'e2e_review.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print(json.dumps(stats, ensure_ascii=False))


if __name__ == '__main__':
    main()

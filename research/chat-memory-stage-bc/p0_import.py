"""P0: lossless import + coverage ledger. Never modifies Markdown or the real archive."""
import argparse
import json
import os
import re
import sys

from common import (
    CHAT_NOTES, EXCLUDED_CONVERSATIONS, EXPORT_TXT, IMPORT_REVISION, PIPELINE, connect, coverage_summary,
    load_identity, now, policy_of, seed_exclusions, sha256_file, speaker_id_for,
    text_hash,
)

TS_HEAD = re.compile(r'^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\]\s*(.+?)\s*$')
TS_HEAD_SHORT = re.compile(r'^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\]\s*(.+?)\s*$')
EXPORT_HEAD = re.compile(r'^(?:会话|聊天对象|导出时间|聊天时间|聊天记录)[：:]|^={4,}\s*$')
NOTE_HEAD = re.compile(r'^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) (.+?)：(.+)$')


def authorized_raw_files():
    """Scope = the original exports behind the 19 archived chat notes."""
    out = {}
    for fn in sorted(os.listdir(CHAT_NOTES)):
        if not fn.endswith('.md'):
            continue
        txt = open(os.path.join(CHAT_NOTES, fn), encoding='utf-8').read()
        m = re.search(r'^> .+? · \d+ 条 · 来自 (.+)$', txt, re.M)
        if m:
            src = m.group(1).strip()
            out[src] = os.path.join(CHAT_NOTES, fn)
    return out


def parse_raw_export(path):
    """Yield (seq, sent_at, speaker_raw, text, policy, reason, start, end, header_claim)."""
    lines = open(path, encoding='utf-8', errors='replace').read().split('\n')
    cur = None
    seq = 0
    for idx, line in enumerate(lines, 1):
        raw = line.rstrip('\r')
        m = TS_HEAD.match(raw) or TS_HEAD_SHORT.match(raw)
        if m:
            if cur:
                yield cur
            seq += 1
            cur = {
                'seq': seq, 'sent_at': m.group(1), 'speaker_raw': m.group(2).strip(),
                'body_lines': [], 'start': idx, 'end': idx,
            }
            continue
        if cur is None:
            continue
        if EXPORT_HEAD.match(raw.strip()):
            continue
        if raw.strip():
            cur['body_lines'].append(raw.strip())
            cur['end'] = idx
    if cur:
        yield cur


def parse_chat_note(path):
    txt = open(path, encoding='utf-8').read()
    body = re.sub(r'^---[\s\S]*?---\s*', '', txt)
    title = re.search(r'^# 聊天记录 · (.+)$', body, re.M)
    norm_name = title.group(1).strip() if title else os.path.basename(path)[:-3]
    seq = 0
    cur = None
    for line in body.splitlines():
        m = NOTE_HEAD.match(line)
        if m:
            if cur:
                yield cur
            seq += 1
            cur = {
                'seq': seq, 'sent_at': f'{m.group(1)} {m.group(2)}',
                'speaker_raw': m.group(3), 'body_lines': [m.group(4)],
                'start': seq, 'end': seq,
            }
        elif cur and line.startswith('    ') and line.strip():
            cur['body_lines'].append(line.strip())
            cur['end'] = cur['seq']
    if cur:
        yield cur


def import_scope(con, scope, items, parser, mode):
    canon, _ = load_identity()
    con.execute('DELETE FROM coverage')
    con.execute('DELETE FROM messages WHERE source_id IN (SELECT source_id FROM sources WHERE scope=?)', (scope,))
    con.execute('DELETE FROM speakers WHERE source_id IN (SELECT source_id FROM sources WHERE scope=?)', (scope,))
    con.execute('DELETE FROM sources WHERE scope=?', (scope,))
    con.execute('DELETE FROM chunks WHERE scope=?', (scope,))
    con.execute('DELETE FROM observations WHERE source_id IN (SELECT source_id FROM sources WHERE scope=?)', (scope,))
    con.commit()

    report = {'scope': scope, 'sources': [], 'startedAt': now()}
    for source_id, path, note_path, conv_name in items:
        checksum = sha256_file(path)
        con.execute(
            'INSERT OR REPLACE INTO sources VALUES (?,?,?,?,?,?,?,?,?,?)',
            (source_id, scope, 'wechat', conv_name, os.path.basename(path),
             IMPORT_REVISION, checksum, 'txt', 1, note_path),
        )
        counts = {'eligible': 0, 'hard_noise': 0, 'unavailable_media': 0,
                  'excluded': 0, 'parse_failed': 0}
        header_claim = None
        if mode == 'raw':
            for l in open(path, encoding='utf-8', errors='replace').read().split('\n')[:5]:
                m = re.search(r'共\s*(\d+)\s*条消息', l)
                if m:
                    header_claim = int(m.group(1))
        speakers = {}
        times = []
        for rec in parser(path):
            text = '\n'.join(rec['body_lines']).strip()
            policy, reason = policy_of(text, rec['speaker_raw'])
            if conv_name in EXCLUDED_CONVERSATIONS:
                policy, reason = 'excluded', '排除人物'
            counts[policy] += 1
            sp = rec['speaker_raw']
            sid = speaker_id_for(canon, conv_name, sp)
            speakers[sp] = speakers.get(sp, 0) + 1
            if rec['sent_at']:
                times.append(rec['sent_at'][:10])
            con.execute(
                'INSERT OR REPLACE INTO messages VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
                (f'{source_id}:{rec["seq"]}', source_id, rec['seq'], rec['sent_at'],
                 sp, sid, text, policy, reason, text_hash(text),
                 rec.get('start'), rec.get('end')),
            )
            con.execute(
                'INSERT OR REPLACE INTO speakers VALUES (?,?,?)',
                (source_id, sp, sid),
            )
        con.commit()
        report['sources'].append({
            'source_id': source_id, 'conversation': conv_name,
            'original_file': os.path.basename(path), 'checksum': checksum[:12],
            'header_claim': header_claim, 'counts': counts,
            'speakers': speakers, 'range': [min(times), max(times)] if times else [],
        })
    report['coverage'] = coverage_summary(con, scope)
    report['finishedAt'] = now()
    return report


def run(mode):
    con = connect()
    seed_exclusions(con)
    if mode == 'raw':
        auth = authorized_raw_files()
        items = []
        for src, note in sorted(auth.items()):
            p = os.path.join(EXPORT_TXT, src)
            if not os.path.exists(p):
                print('MISSING EXPORT', src, file=sys.stderr)
                continue
            conv = src.split('_')[0]
            items.append(('raw:' + re.sub(r'[^A-Za-z0-9\u4e00-\u9fff-]', '_', src[:-4]), p, note, conv))
        report = import_scope(con, 'authorized_raw', items, parse_raw_export, mode)
    elif mode == 'notes':
        items = []
        for fn in sorted(os.listdir(CHAT_NOTES)):
            if not fn.endswith('.md'):
                continue
            p = os.path.join(CHAT_NOTES, fn)
            conv = re.search(r'^# 聊天记录 · (.+)$', open(p, encoding='utf-8').read(), re.M)
            conv = conv.group(1).strip() if conv else fn[:-3]
            items.append(('notes:' + fn[:-3], p, p, conv))
        report = import_scope(con, 'pilot_notes', items, parse_chat_note, mode)
    else:
        raise ValueError(mode)
    out = PIPELINE + f'/p0_report_{mode}.json'
    json.dump(report, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(json.dumps({'mode': mode, 'sources': len(report['sources']),
                      'coverage': report['coverage']}, ensure_ascii=False))
    con.close()


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--mode', required=True, choices=['raw', 'notes'])
    run(ap.parse_args().mode)

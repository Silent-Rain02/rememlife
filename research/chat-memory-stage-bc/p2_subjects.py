"""Resolve per-conversation speaker ids to global canonical names and RememLife person ids.

P0 assigns `p0` / `p8f1f1f` etc. *within each source*, so `p0` collides across
16 conversations. Anything that chains or renders observations must first map
(source_id, speaker_id) -> canonical display name + stable RememLife person id.
"""
import json
import os
import re
import sqlite3
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
ARCHIVE = os.environ.get('RL_ARCHIVE_DIR', os.path.join(os.path.expanduser('~'), 'rememlife-archive', '40_日记'))
OWNER = os.environ.get('RL_OWNER_NAME', '档案主人')
UNKNOWN = 'unknown'


def fold(s):
    s = unicodedata.normalize('NFKC', str(s or '')).strip().lower()
    return re.sub(r'[\s\u200b-\u200f\ufe0f]+', '', s)


def load_people():
    """Read canonical names and aliases from the local, user-owned archive."""
    cfg_path = os.environ.get('RL_CONFIG') or os.path.join(ARCHIVE, 'rememlife.config.json')
    rel_path = os.path.join(ARCHIVE, 'output-rules', 'relationships.json')
    if not (os.path.exists(cfg_path) and os.path.exists(rel_path)):
        return {}, {}
    config = json.load(open(cfg_path, encoding='utf-8'))
    rel = json.load(open(rel_path, encoding='utf-8'))
    ids = {p['name']: p['id'] for p in rel.get('people', [])}
    alias = {}
    for p in config.get('people', []):
        name = p['name']
        for a in [name] + list(p.get('aliases') or []):
            alias[fold(a)] = name
    return alias, ids


def canonical(name, alias):
    key = fold(name)
    if not key:
        return UNKNOWN
    if key == '我':
        return OWNER
    if key in alias:
        return alias[key]
    if 'error' in key or 'stderr' in key:
        return UNKNOWN
    return str(name).strip()


def build_map(con):
    """Return {(source_id, speaker_id): canonical_name} and sources metadata."""
    alias, ids = load_people()
    sources = {r['source_id']: dict(r) for r in con.execute('SELECT * FROM sources')}
    out = {}
    for r in con.execute('SELECT source_id, speaker_id, speaker_raw FROM speakers'):
        sid, raw, src = r['speaker_id'], r['speaker_raw'], r['source_id']
        if sid == 'u' or raw == '我':
            out[(src, sid)] = OWNER
            continue
        cand = canonical(raw, alias)
        if cand == UNKNOWN:
            conv = sources.get(src, {}).get('conversation_id') or ''
            cand = canonical(conv, alias)
        out[(src, sid)] = cand
    return out, alias, ids, sources


def resolve(row, sp_map):
    return sp_map.get((row['source_id'], row['by_who']), UNKNOWN)

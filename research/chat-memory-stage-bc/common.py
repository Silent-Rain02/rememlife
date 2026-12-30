"""Shared storage and helpers for the chat memory staging pipeline."""
import hashlib
import json
import os
import re
import sqlite3

# All archive locations come from the environment or a local default. No
# personal archive path is committed to the repository.
ROOT = os.environ.get('RL_ARCHIVE_ROOT', os.path.join(os.path.expanduser('~'), 'rememlife-archive'))
EXPORT_TXT = os.environ.get('RL_EXPORT_TXT', os.path.join(ROOT, 'imports', 'txt'))
CHAT_NOTES = os.environ.get('RL_CHAT_NOTES', os.path.join(ROOT, '40_日记', 'chat'))
CONFIG = os.environ.get('RL_CONFIG', os.path.join(ROOT, '40_日记', 'rememlife.config.json'))
PIPELINE = os.environ.get('RL_PIPELINE_DIR', os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get('RL_DB', os.path.join(PIPELINE, 'chat_memory.sqlite'))

MODEL = os.environ.get('RL_MODEL', 'qwen3-4b-q4km')
BASE = os.environ.get('RL_LOCAL_LLM_BASE', 'http://127.0.0.1:8081/v1')
PROMPT_VERSION = os.environ.get('RL_PROMPT_VERSION', 'p1-observations-v1')
IMPORT_REVISION = os.environ.get('RL_IMPORT_REVISION', '20261229-1')

# Explicit user exclusions, supplied as comma-separated conversation names.
EXCLUDED_CONVERSATIONS = {x.strip() for x in os.environ.get('RL_EXCLUDED_CONVERSATIONS', '').split(',') if x.strip()}

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS exclusions (
  rule_id TEXT PRIMARY KEY, scope TEXT, name TEXT, aliases_json TEXT,
  revision TEXT, reason TEXT
);
CREATE TABLE IF NOT EXISTS sources (
  source_id TEXT PRIMARY KEY, scope TEXT, platform TEXT,
  conversation_id TEXT, original_file TEXT, import_revision TEXT,
  checksum TEXT, format TEXT, authorized INTEGER, note_path TEXT
);
CREATE TABLE IF NOT EXISTS messages (
  message_id TEXT PRIMARY KEY, source_id TEXT NOT NULL, seq INTEGER NOT NULL,
  sent_at TEXT, speaker_raw TEXT, speaker_id TEXT, text TEXT NOT NULL,
  policy TEXT NOT NULL, reason TEXT, text_hash TEXT NOT NULL,
  raw_line_start INTEGER, raw_line_end INTEGER,
  UNIQUE(source_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_messages_source ON messages(source_id, seq);
CREATE INDEX IF NOT EXISTS idx_messages_policy ON messages(policy);
CREATE TABLE IF NOT EXISTS speakers (
  source_id TEXT NOT NULL, speaker_raw TEXT NOT NULL, speaker_id TEXT NOT NULL,
  PRIMARY KEY (source_id, speaker_raw)
);
CREATE TABLE IF NOT EXISTS chunks (
  chunk_id TEXT PRIMARY KEY, scope TEXT, source_id TEXT NOT NULL,
  core_ids_json TEXT NOT NULL, context_ids_json TEXT NOT NULL,
  input_hash TEXT NOT NULL, model TEXT, prompt_version TEXT,
  status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER DEFAULT 0,
  usage_json TEXT, error TEXT, ms INTEGER,
  created_at TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_chunks_status ON chunks(scope, status);
CREATE TABLE IF NOT EXISTS coverage (
  message_id TEXT PRIMARY KEY, chunk_id TEXT, covered_at TEXT
);
CREATE TABLE IF NOT EXISTS observations (
  observation_id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL,
  source_id TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT,
  predicate TEXT, value TEXT NOT NULL, by_who TEXT, modality TEXT,
  when_text TEXT, evidence_json TEXT NOT NULL, display_quote TEXT,
  state TEXT DEFAULT 'active', model TEXT, prompt_version TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_obs_source ON observations(source_id);
CREATE TABLE IF NOT EXISTS run_state (
  key TEXT PRIMARY KEY, value TEXT
);
"""


def connect(db_path=DB_PATH):
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    con = sqlite3.connect(db_path, timeout=60, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    return con


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def text_hash(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()[:16]


def now():
    import datetime
    return datetime.datetime.now().isoformat(timespec='seconds')


def load_identity():
    """Return (canonical_by_alias, canonical_names) from the archive config."""
    cfg = json.load(open(CONFIG, encoding='utf-8'))
    canon = {}
    for p in cfg.get('people', []):
        name = p.get('name')
        if not name:
            continue
        canon[name] = name
        for a in p.get('aliases', []) or []:
            canon[a] = name
    return canon, sorted(set(canon.values()))


def seed_exclusions(con):
    for name in sorted(EXCLUDED_CONVERSATIONS):
        con.execute(
            'INSERT OR REPLACE INTO exclusions VALUES (?,?,?,?,?,?)',
            ('exclude_person:' + name, 'conversation', name, json.dumps([name], ensure_ascii=False),
             IMPORT_REVISION, '用户明确要求移除'),
        )
    con.execute(
        'INSERT OR REPLACE INTO exclusions VALUES (?,?,?,?,?,?)',
        ('exclude_room_prefix', 'conversation', '_at_chatroom', json.dumps(['_at_chatroom', '_at_kefu'], ensure_ascii=False),
         IMPORT_REVISION, '群聊与客服不在授权范围'),
    )
    con.commit()


def policy_of(text, speaker_raw):
    """Classify a raw message body without dropping it from the ledger."""
    s = str(text or '').strip()
    if not s:
        return 'hard_noise', '空正文'
    if speaker_raw in ('系统', '（系统）'):
        return 'hard_noise', '系统消息'
    if re.match(r'^\[[^\]]{1,20}\]$', s):
        return 'unavailable_media', '媒体占位'
    if re.match(r'^\[(?:小程序|文件|位置|链接|语音|图片|视频|动画表情|表情|应用消息)\]', s):
        return 'unavailable_media', '媒体占位'
    if '撤回了一条消息' in s or '撤回了' in s and '消息' in s:
        return 'hard_noise', '撤回'
    if re.match(r'^https?://\S+$', s):
        return 'hard_noise', '纯链接'
    if 'gh_' in s and '@app' in s:
        return 'hard_noise', '小程序推送'
    if '复制并打开' in s or '拼多多' in s or '⇥' in s:
        return 'hard_noise', '口令/推广'
    return 'eligible', None


def speaker_id_for(canon, norm_name, raw):
    """Map a raw speaker to a stable local id; keep raw spelling untouched."""
    if raw == '我':
        return 'u'
    canonical = canon.get(raw, raw)
    if canonical == norm_name:
        return 'p0'
    # Stable short id by canonical name hash, consistent across conversations.
    return 'p' + hashlib.sha1(canonical.encode('utf-8')).hexdigest()[:6]


def coverage_summary(con, scope=None):
    where = 'WHERE s.scope = ?' if scope else ''
    args = (scope,) if scope else ()
    rows = con.execute(
        f'SELECT m.policy, m.reason, COUNT(*) AS n FROM messages m '
        f'JOIN sources s ON s.source_id=m.source_id {where} GROUP BY m.policy, m.reason',
        args,
    ).fetchall()
    counts = {}
    reasons = {}
    for r in rows:
        counts[r['policy']] = counts.get(r['policy'], 0) + r['n']
        if r['reason']:
            reasons[r['reason']] = reasons.get(r['reason'], 0) + r['n']
    n_scope = sum(counts.values())
    return {
        'N_scope': n_scope,
        'N_eligible': counts.get('eligible', 0),
        'N_hard_noise': counts.get('hard_noise', 0),
        'N_unavailable_media': counts.get('unavailable_media', 0),
        'N_excluded': counts.get('excluded', 0),
        'N_parse_failed': counts.get('parse_failed', 0),
        'reasons': reasons,
    }

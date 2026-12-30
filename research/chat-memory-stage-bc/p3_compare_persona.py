"""Controlled comparison: feed filtered chat fact material into RememLife's
actual portrait prompts and inspect for privacy /流水 leakage. Output stays in
p3_e2e/; the real archive is never modified.
"""
import json
import os
import re
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PLUGIN = os.environ.get('RL_PLUGIN_DIR', os.path.abspath(os.path.join(HERE, '..', '..')))
ARCHIVE = os.environ.get('RL_ARCHIVE_DIR', os.path.join(os.path.expanduser('~'), 'rememlife-archive', '40_日记'))
ENV_FILE = os.environ.get('RL_CLOUD_ENV_FILE', '')
ENDPOINT = os.environ.get('RL_CLOUD_ENDPOINT', 'https://api.openai.com/v1/chat/completions')
MODEL = os.environ.get('RL_CLOUD_MODEL', 'GLM-4.5-Flash')

PROMPTS = open(os.path.join(PLUGIN, 'lib', 'portrait-prompts.js'), encoding='utf-8').read()


def js_string(name):
    prefix = f'export const {name} = "'
    for line in PROMPTS.splitlines():
        if line.startswith(prefix) and line.rstrip().rstrip(';').endswith('"'):
            body = line[len(prefix):].rstrip().rstrip(';')
            return body[:-1].replace('\\n', '\n').replace('\\"', '"')
    raise RuntimeError('prompt not found: ' + name)


SELF_SYS = js_string('SELF_PORTRAIT_SYSTEM')
PERSON_SYS = js_string('PERSON_PORTRAIT_SYSTEM')

KEY = os.environ.get('RL_CLOUD_API_KEY', '')
if not KEY and ENV_FILE and os.path.exists(ENV_FILE):
    KEY = next((l.strip().split('=', 1)[1].strip().strip('"').strip("'")
                for l in open(ENV_FILE, encoding='utf-8') if l.startswith('RL_CLOUD_API_KEY=')), '')


def call(sys_prompt, user):
    payload = {'model': MODEL, 'temperature': 0, 'max_tokens': 1600,
               'thinking': {'type': 'disabled'},
               'messages': [{'role': 'system', 'content': sys_prompt},
                            {'role': 'user', 'content': user}]}
    req = urllib.request.Request(ENDPOINT, data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
                                 headers={'content-type': 'application/json', 'authorization': 'Bearer ' + KEY})
    t = time.time()
    with urllib.request.urlopen(req, timeout=90) as r:
        d = json.loads(r.read().decode('utf-8'))
    return d['choices'][0]['message']['content'] or '', d.get('usage', {}), int((time.time() - t) * 1000)


def main():
    mat = json.load(open(os.path.join(HERE, 'p3_e2e', 'persona_material_comparison.json'), encoding='utf-8'))
    rel = json.load(open(os.path.join(ARCHIVE, 'output-rules', 'relationships.json'), encoding='utf-8'))
    names = {p['id']: p['name'] for p in rel['people']}
    targets = [('self', os.environ.get('RL_OWNER_NAME', '档案主人'), SELF_SYS)]
    targets += [(p['id'], p['name'], PERSON_SYS) for p in rel['people'][:2]]
    out = {}
    for pid, label, sys_prompt in targets:
        packet = {'schema': 'rememlife-persona-material/v2', 'scope': 'chat_fact_comparison',
                  'asOf': mat['asOf'], 'records': mat['byPerson'].get(pid, []), 'omittedForBudget': 0}
        text, usage, ms = call(sys_prompt, json.dumps(packet, ensure_ascii=False))
        out[pid] = {'label': label, 'records': len(packet['records']), 'usage': usage, 'ms': ms, 'raw': text}
        print(pid, label, 'records', len(packet['records']), 'usage', usage, 'ms', ms, flush=True)
    json.dump(out, open(os.path.join(HERE, 'p3_e2e', 'persona_comparison.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    lines = ['# 画像材料对照（聊天事实层作为候选输入）', '']
    for pid, d in out.items():
        lines.append(f'## {d["label"]}（{pid}，{d["records"]} 条候选）')
        lines.append(d['raw'])
        lines.append('')
    open(os.path.join(HERE, 'p3_e2e', 'persona_comparison.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    main()

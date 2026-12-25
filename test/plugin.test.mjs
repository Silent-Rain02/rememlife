import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(ROOT, 'demo')
const CONFIG = path.join(DEMO, 'diary-lens.config.json')

test('dsh plugin registers three tools and runs them', async (t) => {
  let mod
  try {
    mod = await import('../lib/index.js')
  } catch (e) {
    t.skip(`@deepseek-ai/dsh-tools not resolvable here (${e.code || e.message})`)
    return
  }
  const registered = []
  mod.apply({ tools: { register: (tool) => registered.push(tool) } })
  assert.deepEqual(registered.map((x) => x.name), ['diary_lens_run', 'diary_lens_verify', 'diary_lens_compare'])
  for (const tool of registered) {
    for (const spec of Object.values(tool.parameters)) {
      assert.ok(spec.required === undefined || spec.required === true, 'optional params must omit required')
    }
  }
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-lens-plugin-'))
  const runText = await registered[0].execute({ diary_dir: DEMO, out_dir: out, config: CONFIG })
  assert.match(String(runText), /verify=pass/)
  const verifyText = await registered[1].execute({ out_dir: out, diary_dir: DEMO })
  assert.match(String(verifyText), /PASS/)
  const compareText = await registered[2].execute({ a_dir: out, b_dir: out, diary_dir: DEMO })
  assert.match(String(compareText), /输出对照/)
})

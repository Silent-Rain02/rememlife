import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(ROOT, 'demo')
const CONFIG = path.join(DEMO, 'rememlife.config.json')

test('dsh plugin registers archive and model advisor tools and runs archive tools', async (t) => {
  let mod
  try {
    mod = await import('../lib/index.js')
  } catch (e) {
    t.skip(`@deepseek-ai/dsh-tools not resolvable here (${e.code || e.message})`)
    return
  }
  const registered = []
  mod.apply({ tools: { register: (tool) => registered.push(tool) } })
  for (const name of ['rememlife_run','rememlife_verify','rememlife_compare','rememlife_model_inspect','rememlife_model_propose','rememlife_memory_sync','rememlife_recall_propose']) assert.ok(registered.find(t=>t.name===name))
  assert.ok(!registered.some(t=>/model_(?:apply|test|configure)|recall_(?:save|review)/.test(t.name)))
  for (const tool of registered) {
    for (const spec of Object.values(tool.parameters)) {
      assert.ok(spec.required === undefined || spec.required === true, 'optional params must omit required')
    }
  }
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rememlife-plugin-'))
  const runText = await registered.find(t=>t.name==='rememlife_run').execute({ diary_dir: DEMO, out_dir: out, config: CONFIG })
  assert.match(String(runText), /verify=pass/)
  const verifyText = await registered.find(t=>t.name==='rememlife_verify').execute({ out_dir: out, diary_dir: DEMO })
  assert.match(String(verifyText), /PASS/)
  const compareText = await registered.find(t=>t.name==='rememlife_compare').execute({ a_dir: out, b_dir: out, diary_dir: DEMO })
  assert.match(String(compareText), /输出对照/)
})

test('client bundle contract matches package name and remote namespace', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const src = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8')
  assert.equal(pkg.name, 'dsh-rememlife')
  assert.match(src, /window\.__ModuleLoader__\.load\(\{\s*\n\s*id: 'dsh-rememlife'/)
  assert.match(src, /var REMOTE_PACKAGE = 'dsh-rememlife'/)
  assert.match(src, /var REMOTE_NAMESPACE = 'rememlife'/)
  assert.match(src, /function unwrap\(/)
  assert.match(src, /exports\.inject = \['slots', 'remote'\]/)
  assert.match(src, /sidebar\.footer\.action/)
  assert.match(src, /shell\.overlay/)
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.exports['./client'], './lib/client.js')
  // First-principles display: text-frequency metrics and explanatory banners stay out of the UI.
  for (const banned of ['提及次数', '覆盖篇数', '活跃期', '相关事件', '关系连接', '首次出现', '怎么读这份画像']) {
    assert.equal(src.includes(banned), false, `client must not show: ${banned}`)
  }
  assert.match(src, /descriptor\('edit'\)/)
  assert.match(src, /descriptor\('timelineEdit'\)/)
  assert.match(src, /descriptor\('personaGenerate'\)/)
  assert.match(src, /descriptor\('personaSave'\)/)
  assert.match(src, /function PersonaWizard\(/)
  assert.match(src, /根据记录整理/)
  assert.match(src, /TA 的画像/)
  assert.match(src, /descriptor\('recallNext'\)/)
  assert.match(src, /descriptor\('recallSave'\)/)
  assert.match(src, /descriptor\('chatImport'\)/)
  assert.match(src, /descriptor\('sourceArchive'\)/)
  assert.match(src, /function RecallHome\(/)
  assert.match(src, /function RecallWizard\(/)
  assert.match(src, /function NewPersonModal\(/)
  assert.match(src, /function MemoriesTab\(/)
  assert.match(src, /回忆一下/)
  assert.match(src, /新建人物/)
  assert.match(src, /导入聊天记录/)
  assert.match(src, /function TimelineEditor\(/)
  assert.match(src, /记一件大事/)
  // Timeline v2 shows short titles, not raw quote blocks.
  assert.equal(src.includes('dl-ev-quote'), false)
  assert.match(src, /rtk|tlDateInfo|function tlDateInfo\(/)
})

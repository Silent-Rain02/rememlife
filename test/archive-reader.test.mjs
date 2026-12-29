import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { RememLifeService, saveState } from '../lib/ui-data.js'
import { DIARY_PAGE_CHARS } from '../lib/archive-reader.js'
import { canSymlink } from './_symlink.mjs'

function fixture(t, flat = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rememlife-reader-'))
  const originalHome = process.env.DSH_HOME
  process.env.DSH_HOME = path.join(root, 'home')
  const diaryDir = path.join(root, 'diary')
  const other = path.join(root, 'other')
  const raw = flat ? diaryDir : path.join(diaryDir, 'raw')
  fs.mkdirSync(raw, { recursive: true })
  fs.mkdirSync(other)
  saveState({ diaryDir })
  const api = new RememLifeService()
  t.after(() => {
    if (originalHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = originalHome
    fs.rmSync(root, { recursive: true, force: true })
  })
  const file = name => (flat ? '' : 'raw/') + name
  const write = (name, text) => { fs.writeFileSync(path.join(raw, name), text); return file(name) }
  return { root, diaryDir, other, raw, api, file, write }
}

test('a cited original opens near its exact unique excerpt and traverses every page unchanged', t => {
  const { diaryDir, api, raw, write } = fixture(t)
  const excerpt = '秋日的那座独特木桥'
  const text = '---\ndate: 2026-10-05\nsource: diary\ntitle: 秋游日记\n---\n# 第一页\n' +
    '啊'.repeat(DIARY_PAGE_CHARS * 2 - 100) + '🙂'.repeat(125) + '\n' + excerpt +
    '\n后来我们在河边一起吃晚饭。\n' + '尾'.repeat(DIARY_PAGE_CHARS * 2) + '\n最后一句'
  const file = write('2026-10-05.md', text)
  const before = fs.readFileSync(path.join(raw, '2026-10-05.md'))
  const opened = api.sourceRead({ diaryDir, file, quote: excerpt })
  assert.equal(opened.ok, true)
  assert.equal(opened.title, '秋游日记')
  assert.equal(opened.date, '2026-10-05')
  assert.equal(opened.dateConfidence, 'exact')
  assert.equal(opened.match.status, 'unique')
  assert.equal(opened.match.start, text.indexOf(excerpt))
  assert.equal(opened.match.end - opened.match.start, excerpt.length)
  assert.equal(opened.text.slice(opened.pageMatch.start, opened.pageMatch.end), excerpt)
  assert.ok(opened.offset > 0)
  assert.ok(opened.previousOffset !== null)
  assert.ok(opened.nextOffset !== null)
  let offset = 0, entire = '', pages = 0
  while (offset !== null) {
    const p = api.sourceRead({ diaryDir, file, offset, sourceRevision: opened.sourceRevision })
    assert.equal(p.ok, true)
    assert.ok(p.text.length <= DIARY_PAGE_CHARS)
    assert.doesNotMatch(p.text, /[\uD800-\uDBFF]$/)
    assert.doesNotMatch(p.text, /^[\uDC00-\uDFFF]/)
    entire += p.text; pages++
    offset = p.nextOffset
    assert.ok(pages < 10)
  }
  assert.equal(entire, text)
  assert.equal(opened.totalChars, text.length)
  assert.deepEqual(fs.readFileSync(path.join(raw, '2026-10-05.md')), before)
  for (const offset of [-1, text.length, 0.5, '0']) assert.equal(api.sourceRead({diaryDir,file,offset}).ok, false)
  assert.equal(api.sourceRead({diaryDir,file,sourceRevision:'wrong'}).ok,false)
  fs.appendFileSync(path.join(raw, '2026-10-05.md'), '\n新文字')
  assert.equal(api.sourceRead({diaryDir,file,sourceRevision:opened.sourceRevision}).ok,false)
})

test('duplicated and absent excerpts never get invented locations or highlighting', t => {
  const {diaryDir, api, write} = fixture(t)
  const file=write('日记.md', '---\ntitle: 只在标题\n---\n说得一样。第二段。又说得一样。')
  const r=api.sourceRead({diaryDir,file,quote:'说得一样'})
  assert.equal(r.match.status,'ambiguous')
  assert.equal(r.match.start,null)
  assert.equal(r.pageMatch,null)
  assert.equal(r.offset,0)
  const miss=api.sourceRead({diaryDir,file,quote:'只在标题'})
  assert.equal(miss.match.status,'missing')
  assert.equal(miss.pageMatch,null)
  const none=api.sourceRead({diaryDir,file})
  assert.equal(none.match.status,'none')
  assert.equal(none.date,'')
  assert.equal(none.dateConfidence,'unknown')
})

test('source reads and keyword search reject absolute/traversal paths, unrelated sources, links and stale archive requests', t => {
  const {root, diaryDir, other, raw, api, write} = fixture(t)
  const file=write('2026-06-05.md','普通虚构日记，独特青梅。')
  const target=path.join(other,'secret.md')
  fs.writeFileSync(target,'绝不能显示的外部文字')
  const canLink = canSymlink(raw)
  if (canLink) {
    fs.symlinkSync(target,path.join(raw,'linked.md'),'file')
    fs.symlinkSync(path.join(raw,'2026-06-05.md'),path.join(raw,'inside.md'),'file')
  }
  try { fs.linkSync(target,path.join(raw,'hard.md')) } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e }
  fs.mkdirSync(path.join(diaryDir,'interviews'))
  fs.mkdirSync(path.join(diaryDir,'chat'))
  fs.mkdirSync(path.join(diaryDir,'output-rules'))
  fs.writeFileSync(path.join(diaryDir,'interviews','recall.md'),'绝不能显示的访谈')
  fs.writeFileSync(path.join(diaryDir,'chat','chat.md'),'绝不能显示的聊天')
  fs.writeFileSync(path.join(diaryDir,'output-rules','profile.md'),'绝不能显示的输出')
  write('profile.md','绝不能显示的混入规则结果')
  write('imported.md','---\nsource: chat\n---\n绝不能显示的误放聊天')
  write('generated.md','---\nschema: rememlife/v1\n---\n绝不能显示的生成内容')
  write('binary.txt','\u0000绝不能显示的文件')
  const large=fs.openSync(path.join(raw,'too-large.txt'),'w');fs.ftruncateSync(large,8*1024*1024+1);fs.closeSync(large)
  for (const invalid of [
    target, path.join(raw,'2026-06-05.md'), 'raw/../chat/chat.md',
    '../other/secret.md','raw/../../other/secret.md','raw\\2026-06-05.md','2026-06-05.md',
    'chat/chat.md','interviews/recall.md','output-rules/profile.md','raw/profile.md',
    ...(canLink ? ['raw/linked.md','raw/inside.md'] : []),
    ...(fs.existsSync(path.join(raw,'hard.md')) ? ['raw/hard.md'] : []),
    'raw/imported.md','raw/generated.md','raw/binary.txt','raw/too-large.txt',
  ]) {
    const result=api.sourceRead({diaryDir,file:invalid})
    assert.equal(result.ok,false,invalid)
    assert.doesNotMatch(JSON.stringify(result), /绝不能显示/)
  }
  assert.equal(api.sourceRead({diaryDir,file}).ok,true)
  const hits=api.searchDiary({diaryDir,query:'绝不能显示'})
  assert.equal(hits.ok,true)
  assert.equal(hits.total,0)
  assert.ok(hits.skipped >= (canLink ? 7 : 5))
  assert.equal(api.searchDiary({diaryDir,query:'独特青梅'}).total,1)
  saveState({diaryDir:other})
  assert.equal(api.sourceRead({diaryDir,file}).ok,false)
  assert.equal(api.searchDiary({diaryDir,query:'独特青梅'}).ok,false)
  assert.equal(api.searchDiary({diaryDir:other,query:'独特青梅'}).total,0)
  if (canLink) {
    const linked=path.join(root,'linked-archive')
    fs.mkdirSync(linked)
    fs.symlinkSync(raw,path.join(linked,'raw'),'dir')
    saveState({diaryDir:linked})
    assert.equal(api.sourceRead({diaryDir:linked,file}).ok,false)
    assert.equal(api.searchDiary({diaryDir:linked,query:'独特青梅'}).ok,false)
  }
})

test('full raw diary search groups a note once, folds full-width words, pages and anchors a later match', t => {
  const {diaryDir, api, write} = fixture(t)
  const file = write('2026-03-03.md', '# 无关标题\n'+'普通。'.repeat(DIARY_PAGE_CHARS*2)+'\n今天与Ｌｉｎ走过长木桥。\n又去长木桥散步。')
  for (let i=0;i<34;i++) write('2026-03-'+String(10+i).padStart(2,'0')+'-'+i+'.txt','Lin 找到长木桥的记录。')
  const p1=api.searchDiary({diaryDir,query:'lin 木桥'})
  assert.equal(p1.ok,true)
  assert.equal(p1.total,35)
  assert.equal(p1.items.length,30)
  assert.equal(p1.nextOffset,30)
  const p2=api.searchDiary({diaryDir,query:'ＬＩＮ 木桥',offset:p1.nextOffset})
  assert.equal(p2.items.length,5)
  assert.equal(p2.nextOffset,null)
  const rows=[...p1.items,...p2.items]
  assert.equal(new Set(rows.map(r=>r.file)).size,35)
  const row=rows.find(r=>r.file===file)
  assert.ok(row)
  assert.match(row.detail,/长木桥/)
  assert.ok(row.quote)
  const read=api.sourceRead({diaryDir,file:row.file,sourceRevision:row.sourceRevision,quote:row.quote})
  assert.equal(read.ok,true)
  assert.equal(read.match.status,'unique')
  assert.ok(read.offset>0)
  assert.equal(read.text.slice(read.pageMatch.start,read.pageMatch.end),row.quote)
  assert.equal(api.searchDiary({diaryDir,query:'   '}).total,0)
  assert.equal(api.searchDiary({diaryDir,query:'../raw/2026-03-03.md'}).total,0)
})

test('legacy flat archive compatibility never exposes generated output or a non-diary source', t => {
  const {diaryDir, api, write} = fixture(t,true)
  const file=write('2026.05.07.txt','旧档案里的虚构原文。')
  write('README.md','隐藏词')
  write('profile.md','隐藏词')
  write('open_questions.md','隐藏词')
  write('run_meta.md','隐藏词')
  write('recall.md','---\nsource: recall\n---\n隐藏词')
  write('config.md','隐藏词')
  saveState({diaryDir,configPath:path.join(diaryDir,'config.md')})
  assert.equal(api.sourceRead({diaryDir,file}).text,'旧档案里的虚构原文。')
  assert.equal(api.sourceRead({diaryDir,file:'profile.md'}).ok,false)
  assert.equal(api.sourceRead({diaryDir,file:'recall.md'}).ok,false)
  assert.equal(api.sourceRead({diaryDir,file:'config.md'}).ok,false)
  assert.equal(api.searchDiary({diaryDir,query:'隐藏词'}).total,0)
  assert.equal(api.searchDiary({diaryDir,query:'虚构原文'}).total,1)
})

import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'

// Run the pure helpers from the unbundled DSH client without a DOM or React.
const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const helpers = source.slice(source.indexOf('function foldText('), source.indexOf('function ArchiveSearch('))
const time = source.slice(source.indexOf('function eventTime('), source.indexOf('function tlDateInfo('))
const { archiveIndex, findArchive } = vm.runInNewContext(time + helpers + '\n({archiveIndex, findArchive})', {
  relOf: p => ({ label: p.relation }), typeOf: t => ({ label: t.type }),
})
const index = archiveIndex({
  people: [{ id: 'p-test', name: '林夏', aliases: ['Xia'], impression: '陪我爬山' }],
  timeline: [{ id: 't-test', title: '爬山', peopleNames: ['林夏'], period: '那年秋天', date: '2020-01-01', custom: true,
    evidence: [{ noteTitle: '登山', quote: '一起看日出', file: 'raw/private.md' }] }],
  sources: [
    { file: 'chat/c.md', kind: 'chat', title: '周末', items: [{ speaker: '小王', text: '爬山' }, { speaker: '林夏', text: '去湖边' }] },
    { file: 'interviews/r.md', kind: 'recall', title: '小时候', turns: [{ q: '哪一年', a: '学校的小木桥' }] },
  ],
})

test('search ranks exact matches and searches visible dates, aliases and evidence, never paths', () => {
  assert.equal(findArchive(index, '林夏')[0].id, 'p-test')
  assert.equal(findArchive(index, 'ＸＩＡ 爬山')[0].id, 'p-test')
  assert.equal(findArchive(index, '秋天 日出')[0].line, 0)
  assert.equal(findArchive(index, '学校 木桥')[0].kind, 'recall')
  for (const q of ['  ', 'private.md', '2020-01-01']) assert.equal(findArchive(index, q).length, 0)
})

test('terms in different chat messages never combine into a speaker match', () => {
  assert.equal(findArchive(index, '小王 湖边').length, 0)
  assert.equal(findArchive(index, '林夏 湖边')[0].line, 1)
})

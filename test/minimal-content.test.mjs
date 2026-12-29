import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
const client=fs.readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
const section=(a,b)=>client.slice(client.indexOf('function '+a+'('),client.indexOf('function '+b+'('))
test('front page gives real actions and content, not a slogan or redundant descriptions',()=>{
 const home=section('ArchiveFront','parseHash')
 assert.doesNotMatch(home,/翻阅已经写下的生活记录|把记得的细节写下来|REMEMLIFE  \/|时间线里的生活记录，可随时/)
 assert.match(home,/聊一段回忆/)
 assert.match(home,/修订这件事/)
 assert.match(home,/EvidenceFold/)
})
test('configuration hides hardware detail, never hides transfer disclosure',()=>{
 const pane=section('ModelSettings','BulkPortraits')
 assert.match(pane,/检查详情/)
 assert.match(pane,/手动设置/)
 assert.match(pane,/Agent 草稿不会自动发送/)
 const transfer=section('modelDisclosure','ModelSettings')
 assert.match(transfer,/含人名、片段/)
 assert.match(transfer,/可能联网、计费/)
 assert.match(transfer,/请确认服务不会转发/)
})
test('recall preview, consent, and edit affordance remain; blank person details do not prompt a questionnaire',()=>{
 const recall=section('RecallAgentLaunch','RecallHome')
 assert.match(recall,/只带所示摘录。草稿发送后交给 DSH 当前模型（可能联网）/)
 assert.match(recall,/preview\.snippets/)
 assert.match(recall,/保存这一篇/)
 const drawer=section('PersonDrawer','PeopleTab')
 assert.doesNotMatch(drawer,/说说 TA 是什么样的人|点右上角「编辑」补上|从一件小事记起/)
 assert.match(drawer,/p.impression\?h\('div'/)
 assert.match(drawer,/basicsList.length\?h\('div'/)
})

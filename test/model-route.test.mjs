import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { RememLifeService, setLlmCaller } from '../lib/ui-data.js'
import { makeDshCaller } from '../lib/llm.js'
import { setDshCaller } from '../lib/model-router.js'
import { localSettings,localCaller } from '../lib/model-transport.js'
import { minimizePacket } from '../lib/model-privacy.js'

const demo=fileURLToPath(new URL('../demo/',import.meta.url))
function setup(t,withArchive=false){
  const svc=new RememLifeService(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'rememlife-test-'))
  const prev=process.env.DSH_HOME;process.env.DSH_HOME=path.join(dir,'dsh')
  setLlmCaller(null);setDshCaller(null)
  t.after(()=>{setDshCaller(null);setLlmCaller(null);if(prev)process.env.DSH_HOME=prev;else delete process.env.DSH_HOME;fs.rmSync(dir,{recursive:true,force:true})})
  const diary=path.join(dir,'virtual-diary')
  if(withArchive){fs.cpSync(demo,diary,{recursive:true});assert.equal(svc.run({diaryDir:diary}).ok,true)}
  return {svc,dir,diary}
}
async function server(t,handler){
  const received=[]
  const srv=http.createServer(async (q,r)=>{
    let body='';for await(const chunk of q)body+=chunk
    const j=JSON.parse(body);received.push({url:q.url,body:j,headers:q.headers})
    await handler(r,j)
  })
  srv.listen(0,'127.0.0.1');await once(srv,'listening')
  t.after(()=>{srv.closeAllConnections();return new Promise(resolve=>srv.close(resolve))})
  return {url:'http://127.0.0.1:'+srv.address().port+'/v1',received}
}
const respond=(r,text)=>{r.writeHead(200,{'content-type':'application/json'});r.end(JSON.stringify({choices:[{message:{content:text},finish_reason:'stop'}]}))}
const good=JSON.stringify({sections:[{title:'记录片段',body:'你写下了一次见面。'}],questions:[],decisions:[]})

test('settings never send; default off even with a legacy provider; invalid settings preserve saved configuration',async t=>{
  const {svc}=setup(t)
  fs.mkdirSync(path.join(process.env.DSH_HOME,'rememlife'),{recursive:true})
  fs.writeFileSync(path.join(process.env.DSH_HOME,'rememlife','llm.json'),JSON.stringify({baseUrl:'https://example.invalid',apiKey:'not-used',model:'ignored'}))
  assert.equal(svc.modelGet().settings.mode,'off')
  assert.equal(svc.get().modelSettings.mode,'off')
  const {url,received}=await server(t,r=>respond(r,'pong'))
  const conf=svc.modelConfigure({mode:'local',baseUrl:url,model:'test:3b'})
  assert.equal(conf.ok,true);assert.equal(conf.settings.ready,true);assert.equal(received.length,0)
  assert.doesNotMatch(JSON.stringify(conf),/not-used/)
  assert.equal(svc.modelConfigure({mode:'local',baseUrl:'https://example.invalid/v1',model:'test'}).ok,false)
  assert.deepEqual(svc.modelGet(),conf)
  assert.equal((await svc.modelTest({routeKey:'stale'})).ok,false);assert.equal(received.length,0)
  assert.equal((await svc.modelTest({routeKey:conf.settings.routeKey,user:'should-never-send'})).ok,true)
  assert.equal(received.length,1);assert.equal(received[0].url,'/v1/chat/completions')
  assert.deepEqual(received[0].body.messages.map(m=>m.content),['Reply with one short word.','ping'])
  assert.equal(received[0].headers.authorization,undefined)
})

test('only literal loopback accepted; names not resolved; no fallback or redirects',async t=>{
  assert.equal(localSettings({baseUrl:'http://localhost:1234',model:'m'}).baseUrl,'http://127.0.0.1:1234/v1')
  assert.equal(localSettings({baseUrl:'http://[::1]:11434/v1/',model:'m'}).baseUrl,'http://[::1]:11434/v1')
  for(const baseUrl of ['http://0.0.0.0:1234','http://192.168.1.2:8000','http://localhost.example/v1','http://user:password@localhost:1234/v1','http://localhost:70000/v1','http://localhost:1234/v1?key=x','http://127.0.0.1:1234/other']) assert.throws(()=>localSettings({baseUrl,model:'m'}))
  const dst=await server(t,r=>respond(r,'should never receive'))
  const src=await server(t,r=>{r.writeHead(307,{location:dst.url+'/chat/completions'});r.end('synthetic private response')})
  await assert.rejects(()=>localCaller({baseUrl:src.url,model:'m'}).call({system:'fixed',user:'fixture'}),e=>/307/.test(e.message)&&!e.message.includes('private'))
  assert.equal(dst.received.length,0)
})

test('DSH unavailable is not local; local is not DSH; actual selected DSH model is bound into key',async t=>{
  const {svc}=setup(t)
  const off=svc.modelConfigure({mode:'dsh'});assert.equal(off.settings.ready,false)
  assert.equal((await svc.modelTest({routeKey:off.settings.routeKey})).ok,false)
  let model='fixture-A',calls=[]
  setDshCaller(makeDshCaller({agentDefaultModel:{currentSelection:()=>({provider:'test',model})},llm:{prepareCall:async sel=>({config:{...sel},async *stream(opts){calls.push({opts,sel});yield {type:'text-delta',text:'pong'}}})}}))
  const key=svc.modelGet().settings.routeKey;assert.equal(svc.modelGet().settings.dshLabel,'test / fixture-A')
  model='fixture-B';assert.equal((await svc.modelTest({routeKey:key})).ok,false);assert.equal(calls.length,0)
  const b=svc.modelGet().settings;assert.equal((await svc.modelTest({routeKey:b.routeKey})).ok,true)
  assert.equal(calls.length,1);assert.equal(calls[0].opts.model,'fixture-B');assert.equal(calls[0].opts.messages[0].content[0].text,'ping')
  assert.equal(svc.modelConfigure({mode:'off'}).settings.ready,false)
  assert.equal((await svc.modelTest({routeKey:b.routeKey})).ok,false);assert.equal(calls.length,1)
})
test('only selected evidence is sent; metadata paths and common contact/payment/location records excluded',()=>{
  const source={schema:'rememlife-persona-material/v2',scope:'person',asOf:'2026-12', records:[
    {kind:'diary_excerpt',file:'raw/private-filename.md',excerpt:'一起去看展览。'},
    {kind:'event_candidate',evidence:[{excerpt:'寄到春风路12号'}]}, {kind:'owner_card',basics:[{label:'联系人',value:'fixture@example.invalid'}]},
    {kind:'owner_card',note:'手机 138 0013 8000'}, {kind:'owner_card',note:'银行卡号 123456'}],extra:'not-sent'}
  const data=JSON.parse(minimizePacket(JSON.stringify(source)))
  assert.deepEqual(data.records,[{kind:'diary_excerpt',excerpt:'一起去看展览。'}]);assert.equal(data.asOf,'2026-12');assert.equal(data.extra,undefined)
})
test('real loopback RPC generation obeys opt-in, archive and route checks; strict failure does not save a rule draft',async t=>{
  const {svc,diary}=setup(t,true);let out=good
  const {url,received}=await server(t,r=>respond(r,out))
  const {settings}=svc.modelConfigure({mode:'local',baseUrl:url,model:'tiny'})
  const request={allowModel:true,requireModel:true,expectedDiaryDir:diary,routeKey:settings.routeKey,target:'self'}
  const pFile=path.join(diary,'rememlife-personas.json')
  assert.equal((await svc.personaGenerate({...request,expectedDiaryDir:'different'})).ok,false)
  assert.equal((await svc.personaGenerate({...request,routeKey:'wrong'})).ok,false)
  assert.equal((await svc.personaGenerate({...request,allowModel:false})).ok,false)
  assert.equal((await svc.personaGenerate({...request,routeKey:null})).ok,false);assert.equal(received.length,0)
  const generated=await svc.personaGenerate(request)
  assert.equal(generated.ok,true,generated.message);assert.equal(generated.source,'model');assert.equal(generated.provider,'本机 / tiny')
  assert.equal(received.length,1)
  const pkt=JSON.parse(received[0].body.messages[1].content)
  assert.equal(pkt.schema,'rememlife-persona-material/v2');assert.ok(pkt.records.length>0);assert.doesNotMatch(JSON.stringify(pkt),/"file":/)
  const prev=fs.readFileSync(pFile,'utf8');out='not-valid-json'
  const bad=await svc.personaGenerate(request);assert.equal(bad.ok,false);assert.equal(fs.readFileSync(pFile,'utf8'),prev)
  assert.equal((await svc.personaGenerate({target:'self'})).source,'rule');assert.equal(received.length,2)
})
test('route switch during generation discards in-flight output and cannot overwrite saved profile',async t=>{
  const {svc,diary}=setup(t,true)
  let go,started;const wait=new Promise(r=>go=r),arrived=new Promise(r=>started=r)
  const {url}=await server(t,async r=>{started();await wait;respond(r,good)})
  const {settings}=svc.modelConfigure({mode:'local',baseUrl:url,model:'tiny'})
  const pending=svc.personaGenerate({allowModel:true,requireModel:true,routeKey:settings.routeKey,expectedDiaryDir:diary})
  await arrived;svc.modelConfigure({mode:'off'});go()
  const result=await pending;assert.equal(result.ok,false);assert.match(result.message,/变更/)
  assert.equal(fs.existsSync(path.join(diary,'rememlife-personas.json')),false)
})
test('bounded local timeout, truncated responses and oversized output never return partial text',async t=>{
  const stalled=await server(t,()=>{})
  await assert.rejects(()=>localCaller({baseUrl:stalled.url,model:'m'}).call({system:'x',user:'y',timeoutMs:60}),/超时/)
  const trunc=await server(t,r=>{r.end('{"choices":[{"finish_reason":"length","message":{"content":"incomplete"}}]}')})
  await assert.rejects(()=>localCaller({baseUrl:trunc.url,model:'m'}).call({system:'x',user:'y'}),/截断/)
  const big=await server(t,r=>respond(r,'a'.repeat(275000)))
  await assert.rejects(()=>localCaller({baseUrl:big.url,model:'m'}).call({system:'x',user:'y'}),/过长/)
})
test('DSH adapter bounds ignored aborts and does not leak provider exception text in RPC diagnostics',async t=>{
  const {svc}=setup(t)
  await assert.rejects(()=>makeDshCaller({agentDefaultModel:{currentSelection:()=>({model:'m'})},llm:{prepareCall:()=>new Promise(()=>{})}}).call({timeoutMs:50}),/超时/)
  setDshCaller({model:'m',provider:'DSH',call(){throw Object.assign(new Error('hidden fake secret'),{safeProviderError:true})}})
  const {settings}=svc.modelConfigure({mode:'dsh'})
  const result=await svc.modelTest({routeKey:settings.routeKey});assert.equal(result.ok,false);assert.doesNotMatch(result.message,/hidden fake/)
})
test('official DSH rc.4 LLM runtime accepts prepared config and handles terminal failure or truncation',async t=>{
  const {svc}=setup(t)
  let cordis, sdk
  try {cordis=await import('@deepseek-ai/cordis');sdk=await import('@deepseek-ai/dsh-llm')} catch {return t.skip('Install DSH rc.4 to run the official runtime integration.')}
  const ctx=new cordis.Context()
  const runtime=new sdk.LlmRuntime(ctx)
  let terminal='stop',seen=[]
  const registration=runtime.registerAdapter(['synthetic'],new class extends sdk.LlmAdapter {
    async *stream(options){seen.push(options);yield {type:'text-delta',index:0,text:'pong'};yield {type:'finish',reason:{kind:terminal}}}
  }())
  t.after(()=>registration())
  setDshCaller(makeDshCaller({llm:runtime,agentDefaultModel:{currentSelection:()=>({provider:'synthetic',model:'no-weights'})}}))
  const {settings}=svc.modelConfigure({mode:'dsh'})
  assert.equal((await svc.modelTest({routeKey:settings.routeKey})).ok,true)
  assert.equal(seen.length,1);assert.equal(seen[0].temperature,0)
  assert.equal(seen[0].messages[0].role,'user');assert.equal(seen[0].messages[0].content[0].text,'ping')
  terminal='max-tokens';assert.equal((await svc.modelTest({routeKey:settings.routeKey})).ok,false)
})

test('sixteen explicitly selected synthetic portraits persist separately, no accidental duplicate model request for protected edit',async t=>{
  const {svc,diary}=setup(t,true)
  const ids=[]
  for(let i=0;i<15;i++){
    const created=svc.edit({create:{name:'虚构人物'+i,relation:'friend'}})
    assert.equal(created.ok,true)
    ids.push(created.id)
  }
  assert.equal(new Set(ids).size,15)
  const {url,received}=await server(t,(res,j)=>{
    const u=JSON.parse(j.messages[1].content)
    respond(res,u.scope==='self'?good:JSON.stringify({body:'你建立了这张人物卡。',howToGetAlong:''}))
  })
  const {settings}=svc.modelConfigure({mode:'local',baseUrl:url,model:'synthetic'})
  const common={allowModel:true,requireModel:true,routeKey:settings.routeKey,expectedDiaryDir:diary,force:false}
  for(const row of [{target:'self'},...ids.map(id=>({target:'person',id}))]){
    const result=await svc.personaGenerate({...common,...row})
    assert.equal(result.ok,true,result.message)
    assert.equal(result.source,'model')
  }
  assert.equal(received.length,16)
  const before=JSON.parse(fs.readFileSync(path.join(diary,'rememlife-personas.json'),'utf8'))
  for(const id of ids)assert.equal(before.people[id].source,'model')
  assert.equal(svc.personaSave({target:'person',id:ids[0],patch:{body:'我自己写的记录。'}}).ok,true)
  assert.equal((await svc.personaGenerate({...common,target:'person',id:ids[0]})).needConfirm,true)
  assert.equal(received.length,16)
  const after=JSON.parse(fs.readFileSync(path.join(diary,'rememlife-personas.json'),'utf8'))
  assert.equal(after.people[ids[0]].body,'我自己写的记录。')
})

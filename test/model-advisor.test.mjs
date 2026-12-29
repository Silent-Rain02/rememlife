import test from 'node:test'
import assert from 'node:assert/strict'
import {createAdvisor,readCatalog} from '../lib/model-advisor.js'
import {registerBundledSkills} from '../lib/bundled-skill.js'
const G=2**30
const hw={system:'linux/x64',threads:8,ramGiB:16,freeRamGiB:9,gpus:[{totalGiB:4,freeGiB:3.4}]}
function fixture(){
  let clock=0,config={routeKey:'a'},w=[],p=[],requests=[],race=false
  const get=async(port,path)=>{requests.push(port+path);if(path==='/api/tags')return {models:[
    {name:'qwen:4b',size:2.3*G},{name:'deepseek:cloud',size:G},{name:'weight:huge',size:45*G},
    {name:'/home/PRIVATE/model.gguf',size:1*G},{name:'Users/PRIVATE/custom-model',size:G},{name:'sk-PRIVATE',size:G},{name:'small',size:1*G,remote_host:'hidden'},{name:'nomic-embed',size:G}]}
    if(path==='/api/ps')return {models:[{name:'qwen:4b',context_length:8000}]}
    if(port===1234)return {models:[{type:'llm',key:'local-llm',size_bytes:2*G,loaded_instances:[]},{type:'embedding',key:'vector',size_bytes:G}]}
    if(port===8080)return {data:[{id:'bad space'},{id:'small',meta:{n_ctx_train:1000}},null]}}
  const a=createAdvisor({get,hardware:async()=>hw,route:()=>config,now:()=>clock,save:req=>{w.push(req);config={...req,routeKey:'b'};return {ok:true,settings:config}},
    probe:async req=>{p.push(req);if(race)config={routeKey:'z'};return {text:'pong'}}})
  return {a,w,p,requests,age(){clock+=301000},race(){race=true}}
}
test('inspect only named catalogs and prefer installed/loaded, fit and supported chat models',async()=>{
  const {a,p,w,requests}=fixture();const r=await a.inspect();assert.equal(r.ok,true)
  assert.deepEqual(requests.sort(),['11434/api/ps','11434/api/tags','1234/api/v1/models','8080/v1/models'])
  assert.deepEqual(r.candidates.map(x=>x.model),['qwen:4b','local-llm'])
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE|hidden|weight:huge|deepseek:cloud|nomic-embed/)
  assert.equal(p.length+w.length,0);assert.equal(await readCatalog(9000,'/anything'),null)
})
test('agent can propose but cannot probe or write. Explicit UI tests just the catalog ID; no supplied text/URL passes through',async()=>{
  const {a,p,w}=fixture(),r=await a.inspect(),key=r.candidates[0].candidateKey
  assert.equal(a.propose(key).ok,true);assert.equal((await a.ui({action:'pending'})).candidate.model,'qwen:4b')
  assert.equal(p.length+w.length,0);assert.equal((await a.ui({action:'apply',candidateKey:'invented'})).ok,false)
  const applied=await a.ui({action:'apply',candidateKey:key,url:'https://external.invalid',archive:'PRIVATE'})
  assert.equal(applied.ok,true);assert.deepEqual(w,[{mode:'local',baseUrl:'http://127.0.0.1:11434/v1',model:'qwen:4b'}]);assert.deepEqual(p,w)
  assert.equal((await a.ui({action:'pending'})).candidate,null);assert.equal(a.propose(key).ok,false)
})
test('expiry and in-flight route change preserve original choice',async()=>{
  const x=fixture();const k=(await x.a.inspect()).candidates[0].candidateKey;x.age()
  assert.equal(x.a.propose(k).ok,false);assert.equal((await x.a.ui({action:'apply',candidateKey:k})).ok,false);assert.equal(x.p.length,0)
  const fresh=(await x.a.inspect()).candidates[0];x.race();assert.equal((await x.a.ui({action:'apply',candidateKey:fresh.candidateKey})).ok,false);assert.equal(x.w.length,0)
})
test('real rc4 SkillRegistry discovers four capabilities and loads packaged setup instructions',async t=>{
  let Context,SkillRegistry
  try{({Context}=await import('@deepseek-ai/cordis'));({SkillRegistry}=await import('@deepseek-ai/dsh-skill'))}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND')return t.skip('DSH host SDK unavailable');throw e}
  const root=new Context()
  try{await root.plugin(SkillRegistry);await root.plugin(Object.assign((ctx)=>registerBundledSkills(ctx),{inject:['skills']}))
    const registry=root.get('skills');const entries=(await registry.list()).filter(x=>x.name.startsWith('rememlife-'))
    assert.deepEqual(entries.map(x=>x.name),['rememlife-memory','rememlife-model-setup','rememlife-pet','rememlife-recall'])
    const skill=await registry.get('rememlife-model-setup');assert.equal(skill.invocation.modelInvocable,true);assert.match(skill.content,/rememlife_model_propose/);assert.match(skill.content,/不要索取 API key/)
    // Execute the official rc4 agent 'skill' tool, not just our provider's read().
    const skillTool=await import('@deepseek-ai/dsh-tool-skill');let tool
    skillTool.apply({skills:registry,tools:{register(t){tool=t}},on(){}})
    const loaded=await tool.execute({name:'rememlife-model-setup'},{signal:new AbortController().signal})
    assert.match(loaded.content,/首次.*?加载|冷启动/);assert.equal(loaded.provider,'rememlife')
    assert.equal(loaded.resourceBase,undefined) // no plugin install path disclosed to the model
  }finally{await root.fiber.dispose()}
})

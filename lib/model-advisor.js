/** Narrow capability: only known model catalog routes on the DSH host. Never scans the LAN,
 * accepts URLs/commands, reads archives or asks a model during inspection. */
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {modelGet,modelConfigure} from './model-router.js'
import {localCaller,providerMessage} from './model-transport.js'

const GiB=2**30, mib=2**20
const presets=[
  {kind:'ollama',label:'Ollama',port:11434},
  {kind:'lmstudio',label:'LM Studio',port:1234},
  {kind:'llamacpp',label:'llama.cpp 兼容接口',port:8080},
]
const allowed=new Set(['11434/api/tags','11434/api/ps','1234/api/v1/models','8080/v1/models'])
export function readCatalog(port,path) {
  if (!allowed.has(port+path)) return Promise.resolve(null)
  return new Promise(resolve=>{
    let req,timer;const finish=v=>{clearTimeout(timer);resolve(v)}
    req=http.get({hostname:'127.0.0.1',port,path,agent:false,headers:{accept:'application/json'}},res=>{
      if(res.statusCode!==200){res.destroy();return finish(null)}
      const chunks=[];let bytes=0
      res.on('data',b=>{bytes+=b.length;if(bytes>256*1024){res.destroy();finish(null)}else chunks.push(b)})
      res.on('end',()=>{try{finish(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{finish(null)}})
      res.on('error',()=>finish(null));res.on('aborted',()=>finish(null))
    })
    timer=setTimeout(()=>{req.destroy();finish(null)},1600)
    req.on('error',()=>finish(null))
  })
}
const n=val=>typeof val==='number'&&Number.isFinite(val)&&val>0?val:null
const gb=bytes=>bytes?Math.round(bytes/GiB*10)/10:null
// Model metadata is untrusted text: do not return paths, display names, prompts or raw errors.
const idOk=id=> typeof id==='string' && id.length<=128 && /^[A-Za-z0-9][A-Za-z0-9_./:-]*$/.test(id)
  && id.split('/').length<=2 && !/^(?:users|home|mnt|tmp|var|etc|private|root)\//i.test(id) && !/^(?:sk-|hf_|gh[pousr]_)/i.test(id)
  && !/(?:\.\.|\/\/|^.:\/|^[/\\]|\/$|(?:cloud|remote)(?:$|[:/_-])|embed|rerank|(?:^|[-/])bge[-/]|minilm|whisper|text-to-speech|stable-diffusion)/i.test(id)
export async function hostResources(){
  const binaries=os.platform()==='win32'?[
    path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','nvidia-smi.exe'),
    path.win32.join(process.env.ProgramFiles||'C:\\Program Files','NVIDIA Corporation','NVSMI','nvidia-smi.exe'),
  ]:['/usr/bin/nvidia-smi','/usr/local/nvidia/bin/nvidia-smi','/usr/lib/wsl/lib/nvidia-smi']
  // Avoid executing a PATH-shadowed binary from a workspace or a project dependency.
  const binary=binaries.find(b=>path.isAbsolute(b)&&fs.existsSync(b))
  const gpus=!binary?[]:await new Promise(resolve=>execFile(binary,['--query-gpu=memory.total,memory.free','--format=csv,noheader,nounits'],
    {timeout:1100,maxBuffer:2048,windowsHide:true},(err,out)=>{
      if(err)return resolve([])
      resolve(String(out).trim().split(/\r?\n/).slice(0,8).map(l=>/^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(l)).filter(Boolean)
        .map(m=>({totalGiB:gb(+m[1]*mib),freeGiB:gb(+m[2]*mib)})))
    }))
  return {system:os.platform()+'/'+os.arch(),threads:os.availableParallelism?.()||os.cpus().length,
    ramGiB:gb(Math.min(os.totalmem(),process.constrainedMemory?.()||Infinity)),freeRamGiB:gb(Math.min(os.freemem(),process.availableMemory?.()??Infinity)),gpus}
}
async function collect(p,get){
  let rows=null
  if(p.kind==='ollama'){
    const [tags,ps]=await Promise.all([get(p.port,'/api/tags'),get(p.port,'/api/ps')])
    if(Array.isArray(tags?.models)){
      const live=new Map((Array.isArray(ps?.models)?ps.models:[]).map(m=>[m?.name,m]))
      rows=tags.models.filter(m=>m&& !m.remote_model && !m.remote_host && !m.remote && n(m.size)>=128*mib)
        .map(m=>({id:m.name,bytes:n(m.size),loaded:live.has(m.name),context:n(live.get(m.name)?.context_length)}))
    }
  }else if(p.kind==='lmstudio'){
    const data=await get(p.port,'/api/v1/models')
    if(Array.isArray(data?.models))rows=data.models.filter(m=>m?.type==='llm' && !m.remote && !m.remote_host && !m.provider?.remote)
      .map(m=>{const l=Array.isArray(m.loaded_instances)?m.loaded_instances:[];return {
        id:l.length?(l[0]?.id||m.key):m.key,bytes:n(m.size_bytes),loaded:l.length>0,context:n(l[0]?.config?.context_length),maxContext:n(m.max_context_length)
      }})
  }else{
    const data=await get(p.port,'/v1/models')
    if(Array.isArray(data?.data))rows=data.data.filter(m=>m && !m.remote && !m.remote_host)
      .map(m=>({id:m.id,bytes:n(m.meta?.size),loaded:null,context:n(m.meta?.n_ctx_train)?null:n(m.meta?.n_ctx),maxContext:n(m.meta?.n_ctx_train)}))
  }
  return {p,reachable:rows!==null,rows:(rows||[]).filter(m=>idOk(m.id)).slice(0,64)}
}
function rate(m,h){
  const loaded=m.loaded===true,size=gb(m.bytes),gpu=Math.max(0,...(h.gpus||[]).map(x=>+x.freeGiB||0))
  const headroom=Math.max(0,gpu*.78,(h.freeRamGiB||0)*.68)
  if(m.context && m.context<2048 || m.maxContext && m.maxContext<2048)return null
  if(!loaded && size && size>headroom)return null
  const why=[loaded?'已加载，可省去冷启动':m.loaded===false?'已在服务目录中，测试可能需要加载':'接口列出此模型，加载状态未知']
  if(size)why.push('权重约 '+size+' GiB')
  if(m.context)why.push('当前上下文 '+m.context+(m.context<16384?'，先试短材料；暂不建议批量画像':'，仍需先用一小份验证效果'))
  else why.push('实际上下文待核实；暂不建议批量画像')
  const chinese=/qwen|glm|yi[-.:/]|deepseek/i.test(m.id)
  // Present this as a conservative ordering, not a quality/throughput measurement.
  let score=(m.context>=16384?160:0)+(loaded?100:0)+(m.bytes?25:0)+(m.context>=4096?25:0)+(chinese?14:0)
  if(size)score+= Math.min(12,size) + (gpu && size<=gpu*.78?12:0)
  return {score,why:why.join('；')}
}
export function createAdvisor({get=readCatalog,hardware=hostResources,route=()=>modelGet().settings,
  save=modelConfigure,probe=cfg=>localCaller(cfg).call({system:'Reply with one short word.',user:'ping',maxTokens:32,temperature:0,timeoutMs:30000}),now=Date.now}={}){
  const batches=new Map();let pending=null,busy=false
  const expired=b=>!b||now()>=b.exp||b.routeKey!==route().routeKey
  function trim(){for(const [key,b] of batches)if(expired(b))batches.delete(key)
    while(batches.size>=16)batches.delete(batches.keys().next().value)
    if(pending&&!batches.has(pending))pending=null}
  function candidate(key){const b=batches.get(key);if(expired(b))return null;return b}
  function pub(b){return {candidateKey:b.key,service:b.p.label,model:b.id,reason:b.why}}
  async function inspect(){
    const oldRoute=route(), routeKey=oldRoute.routeKey
    const [h,services]=await Promise.all([hardware(),Promise.all(presets.map(p=>collect(p,get)))])
    if(route().routeKey!==routeKey)return {ok:false,message:'整理方式已变更，请重新检查。'}
    trim()
    const entries=services.flatMap(s=>s.rows.map(m=>({r:rate(m,h),m,p:s.p})).filter(x=>x.r))
      .sort((a,b)=>b.r.score-a.r.score||a.m.id.localeCompare(b.m.id)).slice(0,3)
      .map(({r,m,p})=>{const b={key:randomUUID(),p,id:m.id,why:r.why,routeKey,exp:now()+5*60*1000};batches.set(b.key,b);return pub(b)})
    return {ok:true,hardware:h,dshModelAvailable:!!oldRoute.dshLabel,currentMode:oldRoute.mode||'off',services:services.filter(s=>s.reachable).map(s=>s.p.label),candidates:entries,
      message:entries.length?'按加载状态、内存余量和上下文排序。':'没有找到可保守推荐的本机对话模型；未更改设置。'}
  }
  function propose(key){
    const b=candidate(key);if(!b)return {ok:false,message:'建议已失效，请重新检查。'}
    pending=b.key;return {ok:true,candidate:pub(b),message:'已放入模型设置；仅用户点击「测试并使用」才会发送固定测试词并应用。'}
  }
  async function apply(key){
    const b=candidate(key)
    if(!b||busy)return {ok:false,message:busy?'正在测试，请稍候。':'建议已失效，请重新检查。'}
    busy=true
    try{
      const req={mode:'local',baseUrl:'http://127.0.0.1:'+b.p.port+'/v1',model:b.id}
      const res=await probe(req)
      if(!res?.text?.trim())return {ok:false,message:'服务没有返回文本；原设置未变。'}
      if(!candidate(key))return {ok:false,message:'设置已变更或建议过期；原设置未变。'}
      const result=save(req)
      if(result.ok){pending=null;batches.clear()}
      return {...result,message:result.ok?'已通过固定测试并使用此模型；没有发送档案。':result.message}
    }catch(e){return {ok:false,message:providerMessage(e,'未通过固定测试；原设置未变。')}}finally{busy=false}
  }
  return {inspect,propose,async ui(req={}){
    if(req.action==='inspect')return inspect()
    if(req.action==='pending'){const b=candidate(pending);return {ok:true,candidate:b?pub(b):null}}
    if(req.action==='apply')return apply(req.candidateKey)
    return {ok:false,message:'未知的检查操作。'}
  }}
}
export const modelAdvisor=createAdvisor()

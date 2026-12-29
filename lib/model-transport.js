import http from 'node:http'

const MAX_BYTES=256*1024
const safeErrors=new WeakSet()
const fail = message => {const e=new Error(message);safeErrors.add(e);return e}
export const providerMessage = (e,fallback) => safeErrors.has(e) ? e.message : fallback
const bound=(n,min,max,dflt)=> Number.isFinite(n)?Math.min(max,Math.max(min,Math.round(n))):dflt

export function localSettings(cfg,requireModel=true) {
  const raw=String(cfg?.baseUrl??'').trim()
  // Accept exactly an HTTP loopback authority and an optional /v1, not arbitrary URLs.
  // Resolve localhost to a literal; no DNS, credentials, query, fragment, or renamed host.
  const match=/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?(?:\/v1)?\/?$/i.exec(raw)
  if(!match || (match[2] && (+match[2]<1 || +match[2]>65535))) throw fail('本机地址须为 http://127.0.0.1:端口/v1 或 localhost、[::1] 的等价地址。')
  const port=match[2]?':'+Number(match[2]):''
  const baseUrl='http://'+(match[1].toLowerCase()==='localhost'?'127.0.0.1':match[1])+port+'/v1'
  const model=String(cfg?.model??'').trim()
  if((requireModel && !model) || model.length>160 || /[\x00-\x1f\x7f]/u.test(model)) throw fail('请填写本机服务实际加载的模型名称（不超过 160 个字符）。')
  return {baseUrl,model}
}
export function localCaller(cfg) {
  const {baseUrl,model}=localSettings(cfg)
  const url=new URL(baseUrl+'/chat/completions')
  return {mode:'local',provider:'本机',model,async call({system,user,maxTokens,temperature,timeoutMs}) {
    const body=JSON.stringify({model,temperature:boundTemp(temperature),max_tokens:bound(maxTokens,1,4096,900),
      stream:false,messages:[{role:'system',content:String(system)},{role:'user',content:String(user)}]})
    if(Buffer.byteLength(body)>128*1024) throw fail('模型材料过长，本次未发送。')
    const timeout=bound(timeoutMs,50,240000,150000)
    const raw=await new Promise((resolve,reject)=>{
      const req=http.request(url,{method:'POST',agent:false,headers:{'content-type':'application/json','content-length':Buffer.byteLength(body)}},res=>{
        const status=Number(res.statusCode)||0
        if(status!==200) {reject(fail('本机接口返回 HTTP '+status+'。请核对服务地址和模型名。'));res.destroy();return}
        let n=0;const chunks=[]
        res.on('data',b=>{n+=b.length;if(n>MAX_BYTES){reject(fail('模型响应过长，已停止读取。'));res.destroy();return}chunks.push(b)})
        res.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')))
        res.on('aborted',()=>reject(fail('本机服务中断了响应。')))
        res.on('error',()=>reject(fail('本机服务响应未读完。')))
      })
      // Total wall-clock timeout; no proxy and no HTTP redirect following.
      const timer=setTimeout(()=>req.destroy(fail('等待本机模型超时，请确认模型已加载后重试。')),timeout)
      req.on('error',e=>reject(safeErrors.has(e)?e:fail('未连接到本机服务，请确认地址、端口及服务状态。')))
      req.on('close',()=>clearTimeout(timer))
      req.end(body)
    })
    let data;try{data=JSON.parse(raw)}catch{throw fail('本机服务返回了不可解析的响应。')}
    const ch=data?.choices?.[0]
    if(ch?.finish_reason==='length') throw fail('模型输出被截断，请重试或调整本机上下文长度。')
    const content=ch?.message?.content
    const text=Array.isArray(content)?content.filter(x=>x?.type==='text').map(x=>String(x.text||'')).join(''):typeof content==='string'?content:''
    if(!text.trim()) throw fail('模型没有返回正文，请检查是否只输出了思考过程。')
    return {text,model}
  }}
}
function boundTemp(v){return Number.isFinite(v)?Math.max(0,Math.min(2,v)):0.25}

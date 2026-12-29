/** Adapter for the model the user explicitly selected in DSH. Settings and
 * credentials remain in DSH. No fallback to an environment/third-party API. */
export function makeDshCaller(scope) {
  const selected=()=>{try{return scope.agentDefaultModel.currentSelection()||{}}catch{return {}}}
  return {mode:'dsh',
    get provider(){return selected().provider || 'DSH'},
    get model(){return selected().model || ''},
    get reasoningEffort(){return selected().reasoningEffort || ''},
    async call({system,user,maxTokens=900,temperature=0.25,timeoutMs=150000}) {
      const sel=selected()
      if(!sel.model) throw new Error('DSH 尚未选择模型。')
      const ac=new AbortController()
      const ms=Number.isFinite(timeoutMs)?Math.max(50,Math.min(240000,Math.round(timeoutMs))):150000
      let timer
      try {
        const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{ac.abort();reject(new Error('模型请求超时。'))},ms)})
        const run=(async()=>{
          const prepared=await scope.llm.prepareCall({provider:sel.provider,model:sel.model,maxTokens,temperature,...(sel.reasoningEffort?{reasoningEffort:sel.reasoningEffort}:{})},ac.signal)
          if(ac.signal.aborted) throw new Error('模型请求已结束。')
          const message={role:'user',content:[{type:'text',text:user}]}
          // DSH rc.4 checks ALL prepared controls incl. temperature. Never mutate them after prepareCall.
          const options={...prepared.config,messages:[message],system,signal:ac.signal,purpose:'rememlife'}
          let text=''
          for await(const chunk of prepared.stream(options)) {
            if(ac.signal.aborted) throw new Error('模型请求已结束。')
            if(chunk?.type==='text-delta' && typeof chunk.text==='string') text+=chunk.text
            if(text.length>65536){ac.abort();throw new Error('模型输出过长。')}
            if(chunk?.type==='error') throw new Error('DSH 模型请求失败。')
            if(chunk?.type==='finish' && chunk.reason?.kind!=='stop') throw new Error('模型未正常完成。')
          }
          if(!text.trim()) throw new Error('模型没有返回正文。')
          return {text,model:sel.model,provider:sel.provider}
        })()
        return await Promise.race([run,deadline])
      }finally{clearTimeout(timer)}
    },
  }
}

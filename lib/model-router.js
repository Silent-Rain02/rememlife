/**
 * Saved routing is a preference, never consent to send material. The host resolves
 * and pins the selected route for each individual model action. No API keys in
 * these settings. Legacy remote llm.json / provider env are deliberately ignored.
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { localCaller, localSettings, providerMessage } from './model-transport.js'

const modes = new Set(['off','local','dsh'])
const defaultLocal = {baseUrl:'http://127.0.0.1:11434/v1', model:''}
const cfgPath = () => path.join(process.env.DSH_HOME || path.join(os.homedir(),'.dsh'),'rememlife','model-route.json')
let host = null

export function setDshCaller(caller) { host = caller && typeof caller.call === 'function' ? caller : null }

function readRoute() {
  const off = {mode:'off', ...defaultLocal, revision:'initial'}
  try {
    const s = JSON.parse(fs.readFileSync(cfgPath(),'utf8'))
    if (s.schema !== 1 || !modes.has(s.mode) || typeof s.revision !== 'string' || s.revision.length>64) return off
    return {mode:s.mode,...localSettings(s,s.mode==='local'),revision:s.revision}
  } catch { return off }
}
function current() {
  const r = readRoute()
  // Loader-facing fallback can only report a ready DSH route when there's a selected model.
  let dshModel = '', dshProvider = ''
  try { dshModel = String(host?.model || '').slice(0,250); dshProvider = String(host?.provider || 'DSH').slice(0,120) } catch {}
  const dshLabel = dshModel ? [dshProvider,dshModel].join(' / ') : ''
  const ready = r.mode === 'local' ? !!r.model : r.mode === 'dsh' && !!dshLabel
  const label = r.mode === 'local' ? '本机 / '+r.model : r.mode === 'dsh' ? dshLabel : '不使用模型'
  const routeKey = createHash('sha256').update(JSON.stringify([r, r.mode==='dsh' ? [dshLabel,String(host?.reasoningEffort||'')] : ''])).digest('hex').slice(0,32)
  return {r,settings:{mode:r.mode,baseUrl:r.baseUrl,model:r.model,dshLabel,ready:!!ready,label,routeKey}}
}
export function modelGet() { return {ok:true,settings:current().settings} }
export function modelConfigure(req={}) {
  if (!modes.has(req.mode)) return {ok:false,message:'请选择本机、DSH 或不使用模型。'}
  try {
    const prev=readRoute()
    const cfg=localSettings({
      baseUrl:req.mode==='local' ? req.baseUrl ?? prev.baseUrl : prev.baseUrl,
      model:req.mode==='local' ? req.model ?? prev.model : prev.model,
    },req.mode==='local')
    const file=cfgPath(), tmp=file+'.'+randomUUID()+'.tmp'
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700})
    try {
      fs.writeFileSync(tmp,JSON.stringify({schema:1,mode:req.mode,...cfg,revision:randomUUID()},null,2)+'\n',{mode:0o600,flag:'wx'})
      fs.renameSync(tmp,file)
    } finally { try {fs.unlinkSync(tmp)} catch {} }
    return modelGet()
  } catch (e) { return {ok:false,message:providerMessage(e,'模型设置未保存。')} }
}
export function resolveRoute(routeKey) {
  const {r,settings}=current()
  if (!routeKey || routeKey!==settings.routeKey) throw new Error('模型设置已变更，请重新选择并确认。')
  if (!settings.ready) throw new Error(settings.mode==='dsh'?'DSH 尚未选定模型，请先在 DSH 中配置。':'请先配置要使用的模型。')
  if(r.mode==='local') return localCaller(r)
  // The real adapter snapshots currentSelection on entry. Refuse if the selection changed
  // while the user was looking at a previous provider's disclosure.
  const pinnedHost=host
  return {mode:'dsh',provider:String(pinnedHost.provider || 'DSH'),model:String(pinnedHost.model),
    call(args){if (current().settings.routeKey!==routeKey) throw new Error('模型设置已变更，请重新选择并确认。')
      return pinnedHost.call(args)}}
}
export async function modelTest(req={}) {
  // Never accept user-supplied probe text, settings, provider args or archive values.
  let caller
  try {caller=resolveRoute(req.routeKey)} catch(e){return {ok:false,message:e.message}}
  try {
    const r=await caller.call({system:'Reply with one short word.',user:'ping',maxTokens:32,temperature:0,timeoutMs:30000})
    if(!r?.text?.trim()) return {ok:false,message:'服务可达，但没有返回文本。'}
    if (current().settings.routeKey!==req.routeKey) return {ok:false,message:'模型设置已变更，请重新测试。'}
    return {...modelGet(),message:'测试成功。仅发送了固定测试词，没有使用档案内容。'}
  } catch (e) {return {ok:false,settings:current().settings,message:providerMessage(e,'测试未通过，请确认所选模型服务已启动、型号正确。')}}
}

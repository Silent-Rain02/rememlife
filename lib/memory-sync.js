import { refreshMemoryIndex, selectMemoryContext } from './memory-index.js'
/**
 * Host only. The caller supplies the active state, not an arbitrary path.
 * A UI request pins the archive when it was opened; native tool returns
 * counts only, never private source text itself.
 */
export function syncArchiveMemory(state, req = {}) {
  if (!state?.diaryDir || req.diaryDir !== state.diaryDir) {
    return { ok:false,message:'档案已切换或尚未选择，请重新打开档案。' }
  }
  try {
    const result=refreshMemoryIndex(state,{diaryDir:state.diaryDir})
    if(!result.ok || !result.index) return {ok:false,message:'记忆未能同步；没有展示旧摘要。'}
    const selected=selectMemoryContext(result.index,{maxSources:6,maxChars:4300})
    if(!selected.ok)return {ok:false,message:'记忆摘要读取失败；没有展示旧摘要。'}
    return {ok:true,changes:result.changes,partial:!!(selected.partial||result.index.partial),
      overview:selected.overview,coverage:selected.coverage,items:selected.items}
  } catch { return {ok:false,message:'记忆未能同步；原始日记未被修改。'} }
}

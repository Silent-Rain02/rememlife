import {fileURLToPath} from 'node:url'
import {readFile} from 'node:fs/promises'
// rc4 BUNDLED_SKILL_RANK. Do not require the optional skill service on tools-only hosts.
const BUNDLED_SKILL_RANK=600
export function registerBundledSkills(scope){
  const specs=[
    ['rememlife-model-setup','为 RememLife 选本机或 DSH 模型。只读检查当前宿主，提出建议，不安装、不上传档案、不自行切换。'],
    ['rememlife-recall','用户主动开始 RememLife 回忆时使用：有边界的个性化开场、陪伴与可核对的纪要。'],
    ['hatch-pet','Create a custom animated atlas with the bundled OpenAI Codex hatch-pet guides and scripts when an image generation tool is available.'],
    ['rememlife-pet','用户主动制作、导入、更换桌宠时，使用 Codex 兼容资源流程；不读取档案。'],
    ['rememlife-memory','用户要求整理或更新已有聊天与日记时使用：按来源形成局部与整体摘要，保留更正和引用。'],
  ]
  const candidates=specs.map(([name,description])=>{const url=new URL('../skills/'+name+'/',import.meta.url)
    const files=name==='rememlife-pet'||name==='hatch-pet'?{resourceBase:{kind:'directory',path:fileURLToPath(url)}}:{}
    return {...files,name,description,invocation:{modelInvocable:true,userInvocable:true},provider:'rememlife',source:'bundled',
      rank:BUNDLED_SKILL_RANK,locator:new URL('SKILL.md',url)}})
  scope.skills.registerProvider(()=>({name:'rememlife',list:async()=>candidates,
    async get(candidate){const s=candidates.find(x=>x.name===candidate.name);if(!s)throw new Error('Unknown bundled skill')
      const {locator,rank,...info}=s;return {...info,content:await readFile(locator,'utf8')}}}))
}

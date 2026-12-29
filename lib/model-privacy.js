/**
 * Minimize the structured packet before sending it to either real provider.
 * The filter drops whole records (incl. all derived indexes) rather than
 * fabricating redacted evidence. This is a heuristic, not anonymization.
 */
const sensitive = /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?86[- ]?)?1[3-9](?:[- ]?\d){9}(?!\d)|\b(?:\d[ -]?){13,19}[\dXx]\b|(?:验证码|身份证(?:号)?|银行卡(?:号)?|密码|手机号|联系电话|联系方式|收件地址|家庭住址|收货地址|开户行|转账金额|支付密码|微信号|支付宝账号|到账|收款码)|(?:\d+号楼|\d+栋\d*|\d+单元|\d{2,5}室|(?:路|街|巷)\s*\d+号)|(?:sk-[a-zA-Z0-9_-]{12,}))/iu
const strip=(k,v)=>['file','fileName','filename','path','filePath','sourceFile','absolutePath'].includes(k)?undefined:v
export function minimizePacket(text) {
  const parsed=JSON.parse(text)
  if(parsed?.schema!=='rememlife-persona-material/v2' || !Array.isArray(parsed.records)) throw new Error('材料格式不适用于模型。')
  const packet=JSON.parse(JSON.stringify(parsed,strip))
  const records=packet.records.filter(r=>!sensitive.test(JSON.stringify(r)))
  // Known header fields only; scope/asOf describe selection and mustn't carry free text.
  if(!['self','person'].includes(packet.scope)) throw new Error('模型材料范围未知。')
  const data={schema:packet.schema,scope:packet.scope,records,omittedForBudget:Number.isSafeInteger(packet.omittedForBudget)?Math.max(0,packet.omittedForBudget):0}
  if(typeof packet.asOf==='string' && /^\d{4}(?:-\d{2}){0,2}$/.test(packet.asOf)) data.asOf=packet.asOf
  if(!records.length) throw new Error('没有可发送的材料。')
  return JSON.stringify(data)
}

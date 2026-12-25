/**
 * dsh-diary-lens · 画像模型调用（两种通道）
 *
 *  1) openai-compatible（先用免费云端模型）：读 $DSH_HOME/diary-lens/llm.json
 *       { "baseUrl": "https://llmapi.paratera.com/v1", "apiKey": "…", "model": "GLM-4.5-Flash" }
 *     或环境变量 PARATERA_API_KEY / PARATERA_BASE_URL / DIARY_LENS_MODEL。
 *     也可写成 { "mode": "dsh" } 表示"直接用 dsh 配置的模型"。
 *  2) dsh 配置的模型：由 index.js 通过 ctx.llm + ctx.agentDefaultModel 注入（正式版通道）。
 *
 * 密钥只在本机读取，不写日志、不进快照、不进仓库。
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function lensDir() {
  return path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'diary-lens')
}

function readCfg() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(lensDir(), 'llm.json'), 'utf8'))
    if (raw && typeof raw === 'object') return raw
  } catch { /* no llm.json */ }
  return null
}

/** Returns null, { mode: 'dsh' } or { mode, provider, model, call }. */
export function getDirectLlm() {
  let cfg = readCfg()
  if (!cfg && process.env.PARATERA_API_KEY) {
    cfg = {
      baseUrl: process.env.PARATERA_BASE_URL || 'https://llmapi.paratera.com/v1',
      apiKey: process.env.PARATERA_API_KEY,
      model: process.env.DIARY_LENS_MODEL || 'GLM-4.5-Flash',
      provider: 'paratera',
    }
  }
  if (!cfg) return null
  if (cfg.mode === 'dsh') return { mode: 'dsh' }
  const baseUrl = String(cfg.baseUrl || '').trim().replace(/\/+$/, '')
  const apiKey = String(cfg.apiKey || '').trim()
  const model = String(cfg.model || '').trim()
  if (!baseUrl || !apiKey || !model) return null
  return {
    mode: 'openai',
    provider: String(cfg.provider || 'openai').trim() || 'openai',
    model,
    call: openAiCaller({ baseUrl, apiKey, model }),
  }
}

function openAiCaller({ baseUrl, apiKey, model, disableThinking = false }) {
  return async function call({ system, user, maxTokens = 1400, temperature = 0.4, timeoutMs = 120000 }) {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    try {
      const res = await fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({
          model,
          temperature,
          max_tokens: maxTokens,
          ...(disableThinking ? { thinking: { type: 'disabled' } } : {}),
          stream: false,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: ac.signal,
      })
      const textBody = await res.text()
      if (!res.ok) throw new Error(`模型接口返回 ${res.status}：${textBody.slice(0, 160)}`)
      let data
      try { data = JSON.parse(textBody) } catch { throw new Error('模型接口返回的不是 JSON') }
      const choice = data && Array.isArray(data.choices) ? data.choices[0] : null
      const content = choice && choice.message ? choice.message.content : ''
      const out = Array.isArray(content) ? content.map((x) => (x && x.text) || '').join('') : String(content || '')
      if (!out.trim()) throw new Error('模型返回为空')
      return { text: out, model: String(data.model || model) }
    } finally {
      clearTimeout(timer)
    }
  }
}

/** Wrap dsh's ctx.llm + ctx.agentDefaultModel (正式版：直接用 dsh 里配置的模型). */
export function makeDshCaller(scope) {
  return {
    mode: 'dsh',
    get provider() { return 'dsh' },
    get model() {
      try { return scope.agentDefaultModel.currentSelection().model } catch { return '' }
    },
    async call({ system, user, maxTokens = 1400, temperature = 0.4, timeoutMs = 90000 }) {
      const sel = scope.agentDefaultModel.currentSelection()
      const ac = new AbortController()
      const timer = setTimeout(() => ac.abort(), timeoutMs)
      try {
        const prepared = await scope.llm.prepareCall({ provider: sel.provider, model: sel.model, maxTokens }, ac.signal)
        const message = {
          id: 'dl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
          role: 'user',
          content: [{ type: 'text', text: user }],
        }
        const options = {
          ...prepared.config,
          provider: sel.provider,
          model: sel.model,
          messages: [message],
          system,
          maxTokens,
          temperature,
          signal: ac.signal,
          purpose: 'diary-lens',
        }
        let text = ''
        for await (const chunk of prepared.stream(options)) {
          if (chunk && chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
        }
        if (!text.trim()) throw new Error('模型返回为空')
        return { text, model: sel.model, provider: sel.provider }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const client=readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
const bridge=client.slice(client.indexOf('function openNativeVoiceSettings('),client.indexOf('function RecallVoiceGuide()'))
const open=runInNewContext(bridge+'\nopenNativeVoiceSettings')
test('voice guide opens exactly the host details on explicit action; no enabling, recording, download, or submission',()=>{
  const history=[]
  assert.equal(open({get:k=>({openBundle:id=>history.push([k,id])})},{close:()=>history.push('close')}),true)
  assert.deepEqual(history,[['pluginNavigation','@deepseek-ai/dsh-experimental-voice-input-bundle'],'close'])
  const body=client.slice(client.indexOf('function RecallVoiceGuide()'),client.indexOf('function Onboarding('))
  assert.match(body,/SenseVoiceSmall \(INT8\) 本地识别/)
  assert.match(body,/自动模式可能把录音发到 DeepSeek 云端/)
  assert.doesNotMatch(body,/getUserMedia|MediaRecorder|SpeechRecognition|fetch\(|\.submit\(/)
})
test('unsupported host leaves plugin open with a manual path rather than simulating speech',()=>{
  assert.equal(open({get:()=>undefined},{close:()=>assert.fail()}),false)
  assert.equal(open({get:()=>({openBundle(){throw Error()}})},{close:()=>assert.fail()}),false)
})

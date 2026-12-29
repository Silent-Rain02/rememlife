import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {test} from 'node:test'
const client=readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
const logic=client.slice(client.indexOf('var COMPANION_PREF='),client.indexOf('function useCompanionPreference()'))
function fixture({blocked=false,stored=null}={}){
 const handlers=new Set(),reads=[],writes=[]
 const w={localStorage:{getItem(k){reads.push(k);if(blocked)throw Error('blocked');return stored},setItem(k,v){if(blocked)throw Error('blocked');writes.push([k,v]);stored=v}},addEventListener(k,f){assert.equal(k,'storage');handlers.add(f)},removeEventListener(k,f){assert.equal(k,'storage');handlers.delete(f)}}
 const f=runInNewContext(logic+'\n;({read:readCompanionPreference,set:setCompanionPreference,subscribe:subscribeCompanion,key:COMPANION_PREF,atlas:petAtlas,style:petSpriteStyle})',{window:w})
 const pref={...f,read:()=>JSON.parse(f.read())};return {pref,handlers,reads,writes}
}
test('imported pet defaults off, never inherits the removed fox, and preserves selection with each size',()=>{
 const {pref,reads,writes}=fixture();assert.deepEqual(pref.read(),{id:'',mode:'off'});assert.deepEqual(writes,[])
 assert.equal(fixture({stored:'on'}).pref.read().mode,'off');assert.equal(fixture({stored:'invalid-json'}).pref.read().mode,'off')
 pref.set({id:'pet-example',mode:'on'});assert.deepEqual(pref.read(),{id:'pet-example',mode:'on'})
 pref.set({id:'pet-example',mode:'compact'});assert.deepEqual(pref.read(),{id:'pet-example',mode:'compact'})
 pref.set({id:'pet-example',mode:'off'});assert.deepEqual(pref.read(),{id:'pet-example',mode:'off'})
 pref.set({id:'../elsewhere',mode:'on'});assert.deepEqual(pref.read(),{id:'',mode:'off'})
 assert.deepEqual([...new Set(reads)],[pref.key]);assert(!pref.key.includes('bookfox'))
})
test('preference works in memory when storage unavailable and listens only to its own updates',()=>{
 const {pref,handlers}=fixture({blocked:true});let changes=0
 const dispose=pref.subscribe(()=>{changes++});pref.set({id:'pet-ok',mode:'compact'});assert.equal(pref.read().mode,'compact')
 for(const f of handlers){f({key:'unrelated'});f({key:pref.key});f({key:null})}
 assert.equal(changes,3);dispose();assert.equal(handlers.size,0)
})
test('rejects wrong dimensions, stale sprite, non-image MIME and URL injection',()=>{
 const {pref}=fixture(),valid={pet:{id:'pet-1',width:1536,height:1872,rows:9,displayName:'豆豆'},mime:'image/png',base64:'aGVsbG8='}
 assert(pref.atlas(valid,'pet-1'));assert.equal(pref.atlas(valid,'pet-2'),null)
 assert.equal(pref.atlas({...valid,mime:'image/svg+xml'},'pet-1'),null)
 assert.equal(pref.atlas({...valid,base64:'https://example.com/evil'},'pet-1'),null)
 assert.equal(pref.atlas({...valid,pet:{...valid.pet,height:2000}},'pet-1'),null)
 assert(pref.atlas({...valid,mime:'image/webp',pet:{...valid.pet,height:2288,rows:11}},'pet-1'))
})
test('frame offsets match both exact grids and disallow empty padding cells',()=>{
 const {pref}=fixture(),src='data:image/png;base64,aA=='
 const v1=pref.style(9,3,3,src),v2=pref.style(11,7,5,src)
 assert.equal(v1.backgroundSize,'800% 900%');assert.equal(v1.backgroundPosition,(300/7)+'% 37.5%')
 assert.equal(v2.backgroundSize,'800% 1100%');assert.equal(v2.backgroundPosition,(500/7)+'% 70%')
 assert.equal(pref.style(9,0,6,src),null);assert.equal(pref.style(11,3,4,src),null);assert.equal(pref.style(9,9,0,src),null)
})
test('brand and sidebar contain pure text and no legacy baked-in fox',()=>{
 const entry=client.slice(client.indexOf('function FooterEntry('),client.indexOf('var REL_ORDER'))
 assert.doesNotMatch(entry,/h\(Icon/)
 assert.doesNotMatch(client,/BookFoxDrawing|dl-logo|dl-fox-perch/)
 assert.match(client,/h\('div', \{ className: 'dl-title' \}, 'RememLife'\)/)
})
test('browser decoding is required before any imported sprite is rendered',async()=>{
 const body=client.slice(client.indexOf('function decodePetAtlas('),client.indexOf('function usePetAsset('))
 const sample={id:'pet-1',rows:9,src:'data:image/png;base64,aA=='}
 function decoder({bad=false,width=1536,height=1872}={}){
  const Image=class {constructor(){this.naturalWidth=width;this.naturalHeight=height}decode(){return bad?Promise.reject(Error('broken image')):Promise.resolve()}}
  return runInNewContext(body+'\n;decodePetAtlas',{Image,setTimeout,clearTimeout,Error})
 }
 assert.equal(await decoder()(sample),sample)
 await assert.rejects(decoder({bad:true})(sample),/无法打开/)
 await assert.rejects(decoder({width:100})(sample),/无法打开/)
})

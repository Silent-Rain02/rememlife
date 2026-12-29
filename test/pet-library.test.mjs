import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {deflateSync,deflateRawSync} from 'node:zlib'
import {parsePetZip,inspectAtlas,createPetLibrary} from '../lib/pet-library.js'
import {canSymlink} from './_symlink.mjs'
const crcT=Uint32Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;return i>>>0})
function crc(b){let c=0xffffffff;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function chunk(type,data){const head=Buffer.alloc(8),tail=Buffer.alloc(4);head.writeUInt32BE(data.length);head.write(type,4);tail.writeUInt32BE(crc(Buffer.concat([Buffer.from(type),data])));return Buffer.concat([head,data,tail])}
function png(w=1536,h=1872){const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6
return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',deflateSync(Buffer.alloc(h*(1+w*4)))),chunk('IEND',Buffer.alloc(0))])}
const atlas=png()
// Valid 1536×1872/2288 transparent lossless WebPs, generated offline by Pillow.
const webps=[
 'UklGRpgAAABXRUJQVlA4TIsAAAAv/8XTEQcQEREAUKT//ymi/6n//e9///vf//73v//973//+9///ve///3vf//73//+97///e9///vf//73v//973//+9///ve///3vf//73//+97///e9///vf//73v//973//+9///ve///3vf//73//+97///e9///vf//73v//973//+9///q8CAA==',
 'UklGRrQAAABXRUJQVlA4TKgAAAAv/8U7EgcQEREQkCT93x8Y0f+M//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Of/aQA='
].map(s=>Buffer.from(s,'base64'))
function files(prefix='',m={}){return [
 {name:prefix+'pet.json',data:Buffer.from(JSON.stringify({id:'sample',displayName:'测试桌宠',description:'图集测试',spritesheetPath:'spritesheet.png',...m}))},
 {name:prefix+'spritesheet.png',data:atlas}
]}
function zip(entries){
 const locals=[],central=[];let offset=0
 for(const row of entries){
  const {name,data,deflate=true,symlink=false,descriptor=false,size=data.length,trailing=false}=row,n=Buffer.from(name),compressed=deflate?(trailing?Buffer.concat([deflateRawSync(data),Buffer.from('extra')]):deflateRawSync(data)):data,check=crc(data),lh=Buffer.alloc(30),ch=Buffer.alloc(46)
  lh.writeUInt32LE(0x04034b50);lh.writeUInt16LE(20,4);lh.writeUInt16LE(descriptor?0x808:0x800,6);lh.writeUInt16LE(deflate?8:0,8);lh.writeUInt16LE(n.length,26)
  if(!descriptor){lh.writeUInt32LE(check,14);lh.writeUInt32LE(compressed.length,18);lh.writeUInt32LE(size,22)}
  ch.writeUInt32LE(0x02014b50);ch.writeUInt16LE(0x314,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(descriptor?0x808:0x800,8);ch.writeUInt16LE(deflate?8:0,10)
  ch.writeUInt32LE(check,16);ch.writeUInt32LE(compressed.length,20);ch.writeUInt32LE(size,24);ch.writeUInt16LE(n.length,28);ch.writeUInt32LE(symlink?0xa1ff0000:name.endsWith('/')?0x41ed0010:0x81a40000,38);ch.writeUInt32LE(offset,42)
  const dd=descriptor?Buffer.alloc(16):Buffer.alloc(0);if(descriptor){dd.writeUInt32LE(0x08074b50);dd.writeUInt32LE(check,4);dd.writeUInt32LE(compressed.length,8);dd.writeUInt32LE(size,12)}
  locals.push(lh,n,compressed,dd);central.push(ch,n);offset+=lh.length+n.length+compressed.length+dd.length
 }
 const dir=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,dir,end])
}
test('root or wrapped Codex ZIP, stored/deflated/descriptor, deterministic identity',()=>{
 const a=parsePetZip(zip(files())),b=parsePetZip(zip([{name:'my-pet/',data:Buffer.alloc(0),deflate:false},...files('my-pet/').map(r=>({...r,descriptor:true}))]))
 assert.deepEqual(a.pet,b.pet);assert.match(a.pet.id,/^pet-[0-9a-f]{64}$/);assert.equal(a.pet.rows,9);assert.equal(a.mime,'image/png')
 assert.equal(inspectAtlas(png(1536,2288)).height,2288)
})
test('strict archive security: traversal, symlinks, duplicates, extras, mismatched sizes, malicious or corrupt files',()=>{
 const mutations=[
  files().map((r,i)=>i===1?{...r,trailing:true}:r),
  files().map((r,i)=>i===0?{...r,data:Buffer.from(r.data.toString().replace('"id":"sample"','"id":"first","\\u0069d":"sample"'))}:r),
  [...files(),{name:'../secret',data:Buffer.from('x')}],
  files('../'),
  files('C:/'),
  files('safe/').map((r,i)=>i===1?{...r,symlink:true}:r),
  [...files(),{...files()[0],name:'PET.JSON'}],
  [...files(),{name:'payload.js',data:Buffer.from('x')}],
  files().map((r,i)=>i===1?{...r,size:0x7fffffff}:r),
  files().map((r,i)=>i===1?{...r,size:10}:r),
  files().map((r,i)=>i===1?{...r,data:png(64,64)}:r),
  files('',{spritesheetPath:'../../outside.png'}),
 ]
 for(const m of mutations)assert.throws(()=>parsePetZip(zip(m)))
 const b=zip(files());b[b.indexOf('pet.json')]=48;assert.throws(()=>parsePetZip(b))
 assert.throws(()=>inspectAtlas(Buffer.from(atlas.subarray(0,-5))))
 assert.throws(()=>parsePetZip(Buffer.alloc(8*1024*1024+1)))
})
test('valid static WebP for both atlas row counts, rejects wrong extension and RIFF truncation',()=>{
  for(const [i,w] of webps.entries()){
    const r=parsePetZip(zip(files('',{spritesheetPath:'spritesheet.webp'}).map((r,k)=>k===1?{name:'spritesheet.webp',data:w}:r)))
    assert.equal(r.pet.rows,i===0?9:11);assert.equal(r.mime,'image/webp')
    assert.throws(()=>parsePetZip(zip(files().map((r,k)=>k===1?{...r,data:w}:r))))
    assert.throws(()=>inspectAtlas(w.subarray(0,-5)))
  }
})
test('safe library entry points: persistent, duplicate no overwrite, invalid id, no arbitrary file writes, symlink inaccessible',()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'rememlife-pets-test-'));try{
 const a=createPetLibrary({home:()=>home}),dir=path.join(home,'rememlife','pets')
 const r=a.petImport({base64:zip(files()).toString('base64')});assert.equal(r.ok,true,JSON.stringify(r));const id=r.pet.id
 const b=createPetLibrary({home:()=>home})
 assert.deepEqual(b.petList().pets,[r.pet]);assert.deepEqual(b.petGet({id}),{ok:true,pet:r.pet,base64:atlas.toString('base64'),mime:'image/png'})
 const before=fs.statSync(path.join(dir,id+'.pet'));assert.equal(a.petImport({base64:zip(files('repack/')).toString('base64')}).pet.id,id)
 assert.equal(fs.statSync(path.join(dir,id+'.pet')).mtimeMs,before.mtimeMs);assert.equal(fs.readdirSync(dir).length,1)
 assert.equal(b.petImport({base64:'@@@='}).ok,false);assert.equal(b.petDelete({id:'../../outside'}).ok,false)
 const evil='pet-'+'f'.repeat(64),target=path.join(home,'private.txt');fs.writeFileSync(target,'private')
 if (canSymlink(dir)) {
  fs.symlinkSync(target,path.join(dir,evil+'.pet'));assert.equal(b.petGet({id:evil}).ok,false);assert.equal(b.petDelete({id:evil}).ok,false)
 }
 assert.equal(fs.readFileSync(target,'utf8'),'private');assert.equal(b.petDelete({id}).ok,true);assert.deepEqual(b.petList().pets,[])
 }finally{fs.rmSync(home,{recursive:true,force:true})}
})
test('DSH host descriptor and mounted service expose exactly four pet RPCs, no pet tool for agents',async t=>{
 let mod
 try{mod=await import('../lib/index.js')}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND')return t.skip('DSH host unavailable');throw e}
 let descriptors,service
 const tools=[];mod.apply({tools:{register(a){tools.push(a)}},inject(names,fn){if(names.includes('typert'))fn({provide(n,v){service=v},typert:{register(x){descriptors=x.invocations}}})}})
 assert.deepEqual(descriptors.filter(d=>d.method.startsWith('pet')).map(d=>d.method),['petList','petImport','petGet','petDelete'])
 assert.equal(typeof service.petImport,'function');assert(!tools.some(x=>/^pet|rememlife_pet/.test(x.name)))
 assert.equal(service.petGet({id:'raw/path'}).ok,false)
})

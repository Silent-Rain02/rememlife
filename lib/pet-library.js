// Imported Codex pet atlases are inert data. No ZIP path is used for filesystem access.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {inflateRawSync,inflateSync} from 'node:zlib'
const MAX=8*1024*1024, MANIFEST=4096, LIMIT=24, ID=/^pet-[a-f0-9]{64}$/
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
const invalid=message=>{throw new Error(message)}
const badZip=()=>invalid('ZIP 无效或使用了不支持的压缩格式。请重新打包 pet.json 和图片。')
const badImage=()=>invalid('图片无效；需要 1536×1872 或 1536×2288 的静态 PNG/WebP 图集。')
const utf=b=>{try{return decoder.decode(b)}catch{badZip()}}
function checkExtra(b){
  const seen=new Set
  for(let i=0;i<b.length;){
    if(i+4>b.length)badZip()
    const type=b.readUInt16LE(i),len=b.readUInt16LE(i+2);i+=4
    // Ordinary timestamp/UID metadata are ignored. Reject alternative path/name
    // fields, ZIP64, Unix link metadata and unknown interpretations.
    if(i+len>b.length||![0x5455,0x7875,0x000a].includes(type)||seen.has(type))badZip()
    seen.add(type);i+=len
  }
}
function manifestObject(b){
  const text=utf(b),m=JSON.parse(text),seen=new Set
  // JSON.parse alone silently discards duplicate keys (including escaped aliases).
  // Scan complete string tokens; valid JSON object shape is checked by caller.
  for(let i=0;i<text.length;i++)if(text[i]==='"'){
    const start=i
    for(i++;i<text.length;i++){if(text[i]==='\\'){i++;continue}if(text[i]==='"')break}
    if(/^\s*:/.test(text.slice(i+1))){const key=JSON.parse(text.slice(start,i+1));if(seen.has(key))badZip();seen.add(key)}
  }
  return m
}
const u24=(b,o)=>b[o]+(b[o+1]<<8)+(b[o+2]<<16)
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;return i>>>0})
const crc=b=>{let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function safeName(name){
  const directory=name.endsWith('/'), parts=name.replace(/\/$/,'').split('/')
  if(parts.length>2||!name||name.length>180||name!==name.normalize('NFC')||/[\u202a-\u202e\u2066-\u2069\ufeff]/u.test(name)||
    parts.some(s=>!s||s==='.'||s==='..'||s.startsWith('.')||/[\\\x00-\x1f\x7f<>:"|?*]/u.test(s)||/[. ]$/.test(s)||
     /^(?:con|nul|aux|prn|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)))badZip()
  return {directory,parts}
}
// A narrow ZIP reader (not a general-purpose extraction tool). Central directory and
// each local header must agree; no encryption, ZIP64, links, multi-disk or overlaps.
export function parsePetZip(zip){
  if(!Buffer.isBuffer(zip)||zip.length>MAX||zip.length<22)badZip()
  let e=-1
  for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--)if(zip.readUInt32LE(i)===0x06054b50&&i+22+zip.readUInt16LE(i+20)===zip.length){e=i;break}
  if(e<0||zip.readUInt16LE(e+4)||zip.readUInt16LE(e+6))badZip()
  const count=zip.readUInt16LE(e+10),size=zip.readUInt32LE(e+12),start=zip.readUInt32LE(e+16)
  if(count!==zip.readUInt16LE(e+8)||count<2||count>4||start>e||start+size!==e)badZip()
  const entries=new Map, ranges=[], names=new Set;let at=start,total=0
  for(let i=0;i<count;i++){
    if(at+46>e||zip.readUInt32LE(at)!==0x02014b50)badZip()
    const flags=zip.readUInt16LE(at+8),method=zip.readUInt16LE(at+10),check=zip.readUInt32LE(at+16),cs=zip.readUInt32LE(at+20),us=zip.readUInt32LE(at+24),
      nl=zip.readUInt16LE(at+28),el=zip.readUInt16LE(at+30),cl=zip.readUInt16LE(at+32),disk=zip.readUInt16LE(at+34),attr=zip.readUInt32LE(at+38),off=zip.readUInt32LE(at+42)
    if(flags&~0x080e||![0,8].includes(method)||disk||at+46+nl+el+cl>e||us>MAX||cs>MAX||off+30>start)badZip()
    checkExtra(zip.subarray(at+46+nl,at+46+nl+el))
    const nameBytes=zip.subarray(at+46,at+46+nl),name=utf(nameBytes),{directory,parts}=safeName(name),kind=(attr>>>16)&0xf000
    const folded=name.replace(/\/$/,'').toLowerCase()
    if(names.has(folded)||kind&&kind!==(directory?0x4000:0x8000)||attr&0x400)badZip()
    names.add(folded)
    if(directory&&(us||check||cs>4))badZip()
    if(!directory){
      if(parts.at(-1)==='pet.json'&&us>MANIFEST)badZip()
      total+=us;if(total>MAX+MANIFEST)badZip()
    }
    if(zip.readUInt32LE(off)!==0x04034b50||zip.readUInt16LE(off+6)!==flags||zip.readUInt16LE(off+8)!==method)badZip()
    const localNL=zip.readUInt16LE(off+26),localEL=zip.readUInt16LE(off+28),begin=off+30+localNL+localEL,end=begin+cs
    if(end>start||localNL!==nl||!nameBytes.equals(zip.subarray(off+30,off+30+localNL)))badZip()
    checkExtra(zip.subarray(off+30+localNL,begin))
    let next=end
    const localCRC=zip.readUInt32LE(off+14),localCS=zip.readUInt32LE(off+18),localUS=zip.readUInt32LE(off+22)
    if(flags&8){
      if((localCRC!==0&&localCRC!==check)||(localCS!==0&&localCS!==cs)||(localUS!==0&&localUS!==us))badZip()
      // Some ordinary ZIP writers stream and append a signed or unsigned descriptor.
      if(end+12>start)badZip()
      if(zip.readUInt32LE(end)===0x08074b50)next+=4
      if(next+12>start||zip.readUInt32LE(next)!==check||zip.readUInt32LE(next+4)!==cs||zip.readUInt32LE(next+8)!==us)badZip()
      next+=12
    }else if(localCRC!==check||localCS!==cs||localUS!==us)badZip()
    ranges.push([off,next])
    const compressed=zip.subarray(begin,end)
    let bytes
    try{if(method===0){if(cs!==us)badZip();bytes=compressed}else{const r=inflateRawSync(compressed,{maxOutputLength:Math.max(1,us),info:true});if(r.engine.bytesWritten!==compressed.length)badZip();bytes=r.buffer}}catch{badZip()}
    if(bytes.length!==us||crc(bytes)!==check)badZip()
    entries.set(name,{directory,parts,bytes})
    at+=46+nl+el+cl
  }
  ranges.sort((a,b)=>a[0]-b[0]);let end=0
  for(const [lo,hi] of ranges){if(lo!==end)badZip();end=hi}
  if(at!==e||end!==start)badZip()
  const files=[...entries].filter(([,v])=>!v.directory)
  const manifest=files.find(([,v])=>v.parts.at(-1)==='pet.json')
  if(!manifest||files.length!==2)invalid('ZIP 只应包含 pet.json 和 spritesheet PNG/WebP。')
  const prefix=manifest[0].slice(0,-'pet.json'.length)
  for(const [name,v] of entries)if(v.directory&&name!==prefix)badZip()
  let m;try{m=manifestObject(manifest[1].bytes)}catch{invalid('pet.json 无法读取。')}
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).sort().join(',')!=='description,displayName,id,spritesheetPath')invalid('pet.json 需要 id、displayName、description 和 spritesheetPath 四个字段。')
  const clean=(s,max,required=true)=>{if(typeof s!=='string'||s.length>max||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(s)||(required&&!s.trim()))invalid('pet.json 包含不合法的文字。');return s.trim()}
  const originalId=clean(m.id,100),displayName=clean(m.displayName,80),description=clean(m.description,300,false),sprite=m.spritesheetPath
  if(typeof sprite!=='string'||!/^[-_a-zA-Z0-9]+\.(?:png|webp)$/i.test(sprite))invalid('spritesheetPath 必须是同目录 PNG/WebP 文件名。')
  const entry=entries.get(prefix+sprite)
  if(!entry||entry.directory||!entry.bytes.length)invalid('pet.json 指向的图集不在同一目录。')
  const info=inspectAtlas(entry.bytes)
  if((info.mime==='image/png')!==/\.png$/i.test(sprite))badImage()
  const id='pet-'+createHash('sha256').update(JSON.stringify([originalId,displayName,description])).update(entry.bytes).digest('hex')
  return {pet:{id,displayName,description,width:info.width,height:info.height,rows:info.height/208},mime:info.mime,bytes:entry.bytes}
}
const dimensions=(w,h)=>{if(w!==1536||![1872,2288].includes(h))badImage()}
export function inspectAtlas(b){
  if(!Buffer.isBuffer(b)||b.length<33||b.length>MAX)badImage()
  if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){
    let off=8,w,h,bit,color,scanbytes,seenHdr=false,seenEnd=false,seenIDAT=false,idatEnded=false,palette=false,trans=false;const pieces=[]
    while(off+12<=b.length){
      const len=b.readUInt32BE(off),type=b.toString('ascii',off+4,off+8),end=off+12+len
      if(end>b.length||!/^[a-zA-Z]{4}$/.test(type)||crc(b.subarray(off+4,end-4))!==b.readUInt32BE(end-4))badImage()
      const d=b.subarray(off+8,end-4)
      if(!seenHdr&&type!=='IHDR')badImage()
      if(type==='IHDR'){
        if(seenHdr||len!==13)badImage();seenHdr=true
        w=d.readUInt32BE(0);h=d.readUInt32BE(4);dimensions(w,h);bit=d[8];color=d[9]
        const depths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]}
        if(!depths[color]?.includes(bit)||d[10]||d[11]||d[12]>1)badImage()
        const channels={0:1,2:3,3:1,4:2,6:4}[color]
        const passes=d[12]===0?[[0,0,1,1]]:[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]
        scanbytes=passes.map(([x,y,dx,dy])=>({rows:Math.ceil((h-y)/dy),stride:1+Math.ceil(Math.ceil((w-x)/dx)*channels*bit/8)}))
      }else if(type==='IDAT'){if(idatEnded)badImage();seenIDAT=true;pieces.push(d)}
      else {
        if(seenIDAT)idatEnded=true
        if(type==='IEND'){if(len||!seenIDAT||end!==b.length)badImage();seenEnd=true}
        else if(type==='PLTE'){if(seenIDAT||palette||!len||len>768||len%3)badImage();palette=true}
        else if(type==='tRNS'){if(seenIDAT||trans||![0,2,3].includes(color)||!len)badImage();trans=true}
        else if(['acTL','fcTL','fdAT'].includes(type)||/^[A-Z]/.test(type))badImage()
      }
      off=end
    }
    if(!seenEnd||!seenIDAT||off!==b.length||color===3&&!palette)badImage()
    const size=scanbytes.reduce((s,u)=>s+u.rows*u.stride,0);let raw
    try{const compressed=Buffer.concat(pieces),r=inflateSync(compressed,{maxOutputLength:size,info:true});if(r.engine.bytesWritten!==compressed.length)badImage();raw=r.buffer}catch{badImage()}
    if(raw.length!==size)badImage()
    let pos=0;for(const {rows,stride} of scanbytes)for(let i=0;i<rows;i++,pos+=stride)if(raw[pos]>4)badImage()
    return {width:w,height:h,mime:'image/png'}
  }
  if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
    if(b.readUInt32LE(4)+8!==b.length)badImage()
    let off=12,canvas=null,image=null
    while(off+8<=b.length){
      const kind=b.toString('ascii',off,off+4),len=b.readUInt32LE(off+4),end=off+8+len
      if(end+(len%2)>b.length)badImage();const d=b.subarray(off+8,end)
      if(kind==='VP8X'){if(canvas||off!==12||len!==10||d[0]&0xc3||d[1]||d[2]||d[3])badImage();canvas=[u24(d,4)+1,u24(d,7)+1];dimensions(...canvas)}
      else if(kind==='VP8L'){if(image||len<6||d[0]!==0x2f||d[4]&0xe0)badImage();const bits=d.readUInt32LE(1);image=[(bits&16383)+1,((bits>>>14)&16383)+1];dimensions(...image)}
      else if(kind==='VP8 '){if(image||len<11||(d[0]&1)||d[3]!==0x9d||d[4]!==1||d[5]!==0x2a)badImage();image=[d.readUInt16LE(6)&16383,d.readUInt16LE(8)&16383];dimensions(...image)}
      else if(!['ALPH','ICCP','EXIF','XMP '].includes(kind))badImage()
      off=end+(len%2)
    }
    if(!image||off!==b.length||canvas&&(canvas[0]!==image[0]||canvas[1]!==image[1]))badImage()
    return {width:image[0],height:image[1],mime:'image/webp'}
  }
  badImage()
}

const publicFailure=message=>({ok:false,message})
const settingsHome=()=>path.resolve(process.env.DSH_HOME||path.join(os.homedir(),'.dsh'))
function checkedDir(p){
  try{fs.mkdirSync(p,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  const st=fs.lstatSync(p);if(st.isSymbolicLink()||!st.isDirectory())throw Error('unsafe storage')
}
const headerLimit=2048
export function createPetLibrary({home=settingsHome}={}){
  function root(){
    const base=home();fs.mkdirSync(base,{recursive:true,mode:0o700})
    const dir=path.join(base,'rememlife');checkedDir(dir)
    const p=path.join(dir,'pets');checkedDir(p);return p
  }
  const file=(dir,id)=>{if(typeof id!=='string'||!ID.test(id))throw Error('invalid id');return path.join(dir,id+'.pet')}
  function read(dir,id,withImage=false){
    const f=file(dir,id),st=fs.lstatSync(f)
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>MAX+headerLimit||st.size<20)throw Error('unsafe file')
    const fd=fs.openSync(f,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0))
    try{
      const actual=fs.fstatSync(fd);if(!actual.isFile()||actual.size!==st.size||actual.ino!==st.ino||actual.dev!==st.dev||actual.nlink!==1)throw Error('changed file')
      const h=Buffer.alloc(Math.min(headerLimit,actual.size)),n=fs.readSync(fd,h,0,h.length,0),delim=h.subarray(0,n).indexOf(10)
      if(delim<0)throw Error('invalid header')
      const info=JSON.parse(h.toString('utf8',0,delim)),pet=info.pet
      if(pet?.id!==id||typeof pet.displayName!=='string'||pet.displayName.length>80||typeof pet.description!=='string'||pet.description.length>300||
        pet.width!==1536||![1872,2288].includes(pet.height)||pet.rows!==pet.height/208||!['image/png','image/webp'].includes(info.mime))throw Error('invalid header')
      const safePet={id,displayName:pet.displayName,description:pet.description,width:pet.width,height:pet.height,rows:pet.rows}
      if(!withImage)return {pet:safePet}
      const bytes=Buffer.alloc(actual.size-delim-1);if(bytes.length>MAX||bytes.length<33||fs.readSync(fd,bytes,0,bytes.length,delim+1)!==bytes.length)throw Error('invalid image')
      const atlas=inspectAtlas(bytes);if(atlas.mime!==info.mime||atlas.width!==pet.width||atlas.height!==pet.height)throw Error('invalid image')
      return {pet:safePet,base64:bytes.toString('base64'),mime:info.mime}
    }finally{fs.closeSync(fd)}
  }
  function ids(dir){return fs.readdirSync(dir).filter(s=>s.endsWith('.pet')&&ID.test(s.slice(0,-4))).map(s=>s.slice(0,-4)).sort()}
  return {
    petList(){try{const dir=root(),pets=[];for(const id of ids(dir).slice(0,LIMIT))try{pets.push(read(dir,id).pet)}catch{};return {ok:true,pets}}catch{return publicFailure('无法读取本机桌宠库。')}},
    petGet(req={}){if(!ID.test(typeof req.id==='string'?req.id:''))return publicFailure('找不到有效的本机桌宠。');try{return {ok:true,...read(root(),req.id,true)}}catch{return publicFailure('找不到有效的本机桌宠。')}},
    petImport(req={}){
      const s=req.base64;if(typeof s!=='string'||s.length>Math.ceil(MAX/3)*4||s.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))return publicFailure('请选择不超过 8 MiB 的 ZIP 文件。')
      let r;try{const b=Buffer.from(s,'base64');if(b.toString('base64')!==s||b.length>MAX)badZip();r=parsePetZip(b)}catch(e){return publicFailure(e instanceof RangeError?'ZIP 内容太大或格式无效。':e.message)}
      try{
        const dir=root(),dest=file(dir,r.pet.id)
        try{const old=read(dir,r.pet.id,true);if(old.mime===r.mime&&old.base64===r.bytes.toString('base64'))return {ok:true,pet:old.pet};return publicFailure('该桌宠原有文件异常，未覆盖。')}
        catch(e){if(e.code!=='ENOENT')return publicFailure('该桌宠原有文件异常，未覆盖。')}
        if(ids(dir).length>=LIMIT)return publicFailure('本机已导入 24 个桌宠，请先移除不需要的桌宠。')
        const tmp=path.join(dir,'.'+randomUUID()+'.tmp')
        try{
          fs.writeFileSync(tmp,Buffer.concat([Buffer.from(JSON.stringify({pet:r.pet,mime:r.mime})+'\n'),r.bytes]),{flag:'wx',mode:0o600})
          // Atomic exclusive publication; unlike rename, never overwrites a library entry.
          fs.linkSync(tmp,dest)
        }finally{try{fs.unlinkSync(tmp)}catch{}}
        return {ok:true,pet:r.pet}
      }catch{return publicFailure('桌宠未保存；请检查 DSH 本机存储。')}
    },
    // Single persistent inbox. Requests carry only an opaque job ID, never a filesystem path.
    petStudio(req={}){
      const bad=publicFailure, partial='尚未收到成品。请等 DSH 完成制作，再回来接收。'
      try{
        const action=req.action
        if(!['status','begin','receive','cancel'].includes(action))return bad('未知的桌宠制作操作。')
        root();const base=fs.realpathSync(home()),box=path.join(base,'rememlife','pets','studio')
        checkedDir(box)
        if(fs.realpathSync(box)!==box)throw Error('unsafe inbox')
        const marker=path.join(box,'active'),pattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
        const readFixed=(name,max)=>{
          const before=fs.lstatSync(name)
          const valid=st=>st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size>0&&st.size<=max
          if(!valid(before))throw Error('unsafe item')
          const fd=fs.openSync(name,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0))
          try{
            const now=fs.fstatSync(fd);if(!valid(now)||now.dev!==before.dev||now.ino!==before.ino||now.size!==before.size)throw Error('item changed')
            const bytes=Buffer.alloc(now.size);let pos=0
            while(pos<bytes.length){const n=fs.readSync(fd,bytes,pos,bytes.length-pos,pos);if(!n)throw Error('short read');pos+=n}
            const end=fs.fstatSync(fd);if(end.size!==now.size||end.mtimeMs!==now.mtimeMs||end.ctimeMs!==now.ctimeMs)throw Error('item changed')
            return bytes
          }finally{fs.closeSync(fd)}
        }
        let id
        try{id=readFixed(marker,36).toString('ascii')}catch(e){if(e.code!=='ENOENT')throw e}
        if(id&&!pattern.test(id))throw Error('invalid marker')
        if(!id&&action==='begin'){id=randomUUID();fs.writeFileSync(marker,id,{flag:'wx',mode:0o600})}
        if(!id)return action==='status'?{ok:true,job:null}:bad('制作任务已关闭，请重新开始。')
        const destination=path.join(box,id+'.zip')
        if(action==='status'||action==='begin')return {ok:true,job:{id,destination}}
        if(req.id!==id)return bad('制作任务已变化，请重新打开设置。')
        if(action==='cancel'){
          // Never recursively remove a path. Discard only our own regular result; an unsafe entry stays untouched.
          try{const st=fs.lstatSync(destination);if(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1)fs.unlinkSync(destination)}catch(e){if(e.code!=='ENOENT')throw e}
          fs.unlinkSync(marker);return {ok:true}
        }
        let bytes
        try{bytes=readFixed(destination,MAX)}catch(e){return bad(e.code==='ENOENT'?partial:'成品须是独立的本机 ZIP，不超过 8 MiB；不能是链接。')}
        const received=this.petImport({base64:bytes.toString('base64')})
        if(!received.ok)return received
        fs.unlinkSync(destination);fs.unlinkSync(marker)
        return received
      }catch{return bad('无法打开本机制作收件箱；也可以直接导入 ZIP。')}
    },
    petDelete(req={}){if(!ID.test(typeof req.id==='string'?req.id:''))return publicFailure('没有移除桌宠；本机文件不存在或无效。');try{const dir=root(),f=file(dir,req.id);read(dir,req.id);fs.unlinkSync(f);return {ok:true}}catch{return publicFailure('没有移除桌宠；本机文件不存在或无效。')}}
  }
}

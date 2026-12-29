#!/usr/bin/env node
import path from 'node:path'
import {refreshMemoryIndex,selectMemoryContext} from './memory-index.js'

// Local-only inspection. The CLI does not write to the selected archive.
// Redirect stdout only to a private location: the digest contains private quotes.
const args=process.argv.slice(2)
const usage='node lib/memory-index-cli.js --archive <档案目录> [--query <词>] [--limit <1–16>]'
try{
  const allowed=new Set(['--archive','--query','--limit']), opt={}
  for(let i=0;i<args.length;i+=2){
    if(!allowed.has(args[i])||!args[i+1])throw Error(usage)
    opt[args[i]]=args[i+1]
  }
  if(!opt['--archive'])throw Error(usage)
  const root=path.resolve(opt['--archive']),r=refreshMemoryIndex({diaryDir:root},{diaryDir:root})
  if(!r.ok)throw Error(r.message)
  const out=selectMemoryContext(r.index,{query:opt['--query'],maxSources:Number(opt['--limit']||6)})
  console.log(JSON.stringify({changes:r.changes,partial:r.index.partial,written:r.written,recovered:r.recovered,overview:out.overview,coverage:out.coverage},null,2))
}catch(e){console.error(e.message);process.exitCode=1}

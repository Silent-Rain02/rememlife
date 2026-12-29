import assert from 'node:assert/strict'
import fs from 'node:fs'
import {test} from 'node:test'
const c=fs.readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
test('decorative folio is an original local vector with no user content or interaction',()=>{
 const plate=c.slice(c.indexOf('function FolioPlate('),c.indexOf('function ArchiveFront('))
 assert.match(plate,/aria-hidden':'true'/)
 assert.match(plate,/viewBox:'0 0 720 170'/)
 assert.doesNotMatch(plate,/fetch\(|https?:|onClick|props\.|<image/)
 assert.match(c,/h\(FolioPlate\)/)
})
test('display hierarchy and companion are distinct, with narrow and reduced-motion fallbacks',()=>{
 assert.match(c,/--dl-display:/)
 assert.match(c,/\.dl-front-title\{font-family:var\(--dl-display/)
 assert.match(c,/@container\(min-width:850px\)\{\.dl-pet-dock/)
 assert.match(c,/@media\(prefers-reduced-motion:reduce\)/)
 assert.match(c,/showCompanionDock=.*hasOutput.*!sourceReader.*!modelSettingsOpen/)
})

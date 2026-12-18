// Optional icon refresh only. Normal builds use the committed multi-size ICO.
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
const sharp=createRequire(import.meta.url)('sharp')
const art=readFileSync(new URL('../src/fieldline.svg',import.meta.url))
const sizes=[16,20,24,32,40,48,64,128,256]
const header=Buffer.alloc(6+16*sizes.length)
header.writeUInt16LE(1,2)
header.writeUInt16LE(sizes.length,4)
const images=[]
let offset=header.length
for(const [index,size] of sizes.entries()){
  const png=await sharp(art,{density:1152}).resize(size,size).ensureAlpha().png().toBuffer()
  const entry=6+index*16
  header[entry]=header[entry+1]=size%256
  header.writeUInt16LE(1,entry+4)
  header.writeUInt16LE(32,entry+6)
  header.writeUInt32LE(png.length,entry+8)
  header.writeUInt32LE(offset,entry+12)
  images.push(png)
  offset+=png.length
}
writeFileSync(new URL('../desktop/Fieldline.ico',import.meta.url),Buffer.concat([header,...images]))

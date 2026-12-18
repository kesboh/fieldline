import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8').replaceAll('\r\n','\n')
const src=file=>read('src/'+file)
function bundle(...names){
  const body=names.map(name=>src(name+'.js').replace(/^import .+$/gm,'').replace(/^export \{.+$/gm,'').replace(/^export /gm,'')).join('\n')
  return '"use strict";\nconst recipes='+src('recipes.json')+';\n'+body
}
const worker=bundle('model','solver','workflows','worker')
const main=bundle('icons','model','cases','drawing','main','design','start')
const script='const workerSource='+JSON.stringify(worker)+';\n'+main
new Function(worker)
new Function(script)
const html=src('index.html').replace('/* STYLES */',()=>src('bareboard.css')+src('styles.css')+src('layout.css'))
  .replaceAll('"fieldline.svg"','"data:image/svg+xml;base64,'+Buffer.from(src('fieldline.svg')).toString('base64')+'"')
  .replace('/* SCRIPT */',()=>script.replace(/<\/script/gi,'<\\/script'))
  .replace('<!-- NOTICES -->',()=>'<template id="notices">'+['LICENSE-Bareboard.txt','LICENSE'].map(f=>read(f).replaceAll('&','&amp;').replaceAll('<','&lt;')).join('\n')+'</template>')
mkdirSync(new URL('../dist',import.meta.url),{recursive:true})
writeFileSync(new URL('../dist/index.html',import.meta.url),html)
console.log('Built standalone dist/index.html, '+Buffer.byteLength(html)+' bytes')

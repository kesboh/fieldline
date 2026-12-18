import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import {importCases} from '../src/cases.js'
const read=f=>fs.readFileSync(f,'utf8')
const html=read('dist/index.html'),worker=JSON.parse(html.match(/const workerSource=(.*);\r?\n/)[1])
const {cases,trials}=JSON.parse(read('comparison/results.json'))
const inputs=importCases(JSON.parse(read('comparison/cases.json')))
assert.deepEqual(importCases(JSON.parse(read('comparison/cases-added.json'))),inputs.slice(23))
assert.deepEqual(importCases(JSON.parse(read('comparison/coplanar.json'))),inputs.filter(c=>c.references.coplanarGrounds))
assert.equal(trials.before.length,16)
assert.equal(trials.unbacked.length,5)
assert.equal(trials.widthSweep.length,5)
for(const t of trials.before){
  const c=cases.find(c=>c.id===t.id)
  if(c.inputs[1])assert.ok(Math.abs(c.metrics[0].percent)<Math.abs(t.percent))
  else assert.equal(c.metrics[0].local,t.old)
}
for(const t of trials.unbacked){
  const m=cases.find(c=>c.id===t.id).metrics
  const pair=t.bemC.length===2
  const referenceC=t.bemC.reduce((a,b)=>a+b,0)
  assert.ok(Math.abs(m[pair?10:3].local/referenceC-1)<.002)
  if(pair){
    assert.ok(Math.abs(m[11].local/(-t.bemC[1])-1)<.002)
    assert.ok(Math.abs(m[3].local/t.bemEven-1)<.002)
  }
  assert.ok(Math.abs(t.localPct)<.2)
  assert.ok(Math.abs(t.bem/t.bemCoarse-1)<.0003)
  assert.ok(Math.abs(t.boxPct)<.01)
  for(const m of t.inductance)assert.ok(Math.abs(m.localPct)<.1)
}
const cpRows=read('comparison/coplanar.csv').trim().split(/\r?\n/)
assert.equal(cpRows.length,17)
assert.ok(cpRows.every(r=>r.split(',').length===11))
const report=read('comparison/index.html')
assert.ok(!/NaN|undefined|Infinity/.test(report))
assert.equal(inputs.length,55)
assert.equal(report.match(/<details>/g).length,55)
assert.equal(report.match(/<section id=/g).length,24)
const rows=read('comparison/metrics.csv').trim().split(/\r?\n/)
assert.ok(rows.every(r=>r.split(',').length===rows[0].split(',').length))
assert.equal(rows.length,1+cases.reduce((s,c)=>s+c.metrics.length,0))
assert.ok(fs.readFileSync('desktop/dist/Fieldline.exe').includes(Buffer.from(html)))
console.log(rows.length-1,'metrics. Windows embeds the same page.')
let last
const self={postMessage(data){last=data}}
vm.runInNewContext(worker,{self,structuredClone,performance,crypto})
for(let [i,c] of inputs.entries()){
  last=null
  self.onmessage({data:{kind:'nominal',c}})
  assert.ok(last.result,last.error)
  assert.ok(Math.abs(cases[i].metrics[0].local-last.result.z)<1e-7)
  assert.ok(report.includes('<b>'+cases[i].id+'</b>'))
}
console.log(inputs.length,'standalone impedances match the report')

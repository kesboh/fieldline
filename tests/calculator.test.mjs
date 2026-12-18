import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {recipes,configuration,changeRecipe,delta,edges,geometry,matchLayers,parameter,vary} from '../src/model.js'
import {calculate,sweep,synthesize,gridOptions,tolerances} from '../src/workflows.js'
import {prepare,importCases,parseNumber} from '../src/cases.js'
import {drawing} from '../src/drawing.js'

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
// The saved Fieldline outputs detect numerical regressions. Independent checks follow.
const baselines=read('fieldline.jsonl').trim().split('\n').map(JSON.parse)
const edited=importCases(JSON.parse(read('edited.json')))
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<=Math.abs(b)*tol,`${a} differs from ${b}`)

function compare(c,ref){
  const q=calculate(c)
  close(q.z,ref.ohms,1e-5)
  assert.equal(q.Z.length,ref.Z.length)
  for(let i=0;i<q.Z.length;i++){
    for(let j=0;j<q.Z.length;j++){
      assert.ok(Math.abs(q.Z[i][j]-ref.Z[i][j])<1e-5*ref.Z[i][i])
      // Verify Z C Z = L, including asymmetric pairs.
      let value=0
      for(let k=0;k<q.Z.length;k++)for(let l=0;l<q.Z.length;l++)value+=q.Z[i][k]*q.C[k][l]*q.Z[l][j]
      close(value,q.L[i][j])
    }
  }
}
test('Fieldline regression cases cover all 82 presets',()=>{
  const refs=baselines.slice(0,recipes.length)
  assert.equal(refs.length,82)
  assert.deepEqual(refs.map(r=>r.id),recipes.map(r=>r.id))
  for(const ref of refs){
    const c=prepare(configuration(ref.id))
    const xml=drawing(c,geometry(c),null,700,400,{potential:false,dimensions:true})
    assert.doesNotMatch(xml,/NaN|Infinity|undefined/)
    compare(c,ref)
  }
})
test('Edited designs cover asymmetric pairs, foil and negative taper',()=>{
  const refs=baselines.slice(recipes.length)
  assert.equal(refs.length,6)
  assert.deepEqual(refs.map(r=>r.id),edited.map(c=>c.id))
  edited.forEach((c,i)=>compare(c,refs[i]))
})
test('Unbacked coplanar lines agree with independent boundary element results',()=>{
  const panels=JSON.parse(read('../comparison/free-space.json'))
  const cases=importCases(JSON.parse(read('../comparison/coplanar.json')))
  for(const id of ['UF1','UF2','UF3','FP1','FP2']){
    const c=cases.find(item=>item.id==='sierra-'+id)
    const q=calculate(c),ref=panels[id][1]
    close(q.z,ref.z,.002)
    if(c.traces.length===2)close(q.even,ref.even,.002)
    ref.L.forEach((v,j)=>close(q.L[0][j]*1e9,v,.001))
  }
})
test('Grounds follow the adjacent taper and maintain the base clearance',()=>{
  for(const id of ['G035','G037','G043','G047','G067','G075']){
    const c=configuration(id)
    const {metals,n}=geometry(c)
    const [left,right]=metals.slice(n)
    const above=c.traces[0].faceOrientation==='base-above-top'
    const base=above?left.hi:left.lo
    for(const m of [left,right]){
      close(above?m.w1:m.w0,400)
      close(above?m.w0:m.w1,374.6)
    }
    close(edges(metals[0],base)[0]-edges(left,base)[1],150)
    close(edges(right,base)[0]-edges(metals[n-1],base)[1],150)
    const rect=geometry(vary(c,'delta',0))
    assert.ok(rect.metals.every(m=>m.w0===m.w1))
    const reverse=geometry(vary(c,'delta',-8e-6))
    close(reverse.metals.at(-1).opp,408)
    assert.throws(()=>geometry({...c,groundWidthM:20e-6}),/Ground width/)
    assert.throws(()=>geometry(vary(c,'delta',-155e-6)),/overlap/)
  }
})
test('Unlinked pair grounds handle independent foil, orientation and custom taper',()=>{
  const c=configuration('G075')
  c.tracesLinked=false
  c.groundThicknessM=25e-6
  Object.assign(c.traces[0].taper,{basis:'explicit-starting-foil',startingCopperThicknessM:17.5e-6})
  c.traces[1].faceOrientation='base-above-top'
  c.traces[1].taper={mode:'custom',customDeltaWidthM:8e-6}
  const [,,left,right]=geometry(prepare(c)).metals
  close(left.hi-left.lo,25)
  close(left.w0,400);close(left.w1,387.3)
  close(right.w0,392);close(right.w1,400)
})
test('The section and conformal mask use the same tapered ground outlines',()=>{
  const c=configuration('G037')
  const svg=drawing(c,geometry(c),null,800,360,{potential:false,dimensions:true})
  const outlines=Array.from(svg.matchAll(/<polygon points="([^"]+)"/g),m=>m[1])
  assert.equal(outlines.length,6)
  assert.deepEqual(outlines.slice(0,3),outlines.slice(3))
  for(const ground of outlines.slice(-2)){
    const [a,b,d,e]=ground.split(' ').map(point=>Number(point.split(',')[0]))
    close((d-e)/(b-a),374.6/400)
  }
})
test('Geometric scaling and unit changes preserve impedance',()=>{
  const c=configuration('G001')
  c.traces[0].taper={mode:'custom',customDeltaWidthM:18e-6}
  const q=calculate(c)
  c.displayLengthUnit='mil'
  c.traces[0].widthBaseM*=2;c.traces[0].thicknessM*=2
  c.traces[0].taper.customDeltaWidthM*=2;c.dielectrics.below[0].thicknessM*=2
  close(calculate(c).z,q.z)
})
test('Homogeneous stripline and symmetry relations',()=>{
  const c=configuration('G029'),q=calculate(c)
  close(q.z,2*q.odd);close(q.common,q.even/2)
  close(q.oddDelay,Math.sqrt(4.1)/299792458)
  close(q.evenDelay,q.oddDelay)
  const single=configuration('G013')
  close(calculate(single).effective,4.1)
})
test('Changing structures preserves geometry and matches composite recipes',()=>{
  const c=changeRecipe(configuration(),'G017')
  assert.equal(c.recipeId,'G018')
  assert.equal(c.targetOhm,100)
  c.dielectrics.below.pop();matchLayers(c)
  assert.equal(c.recipeId,'G017')
  assert.equal(vary(c,'width',140e-6).traces[1].widthBaseM,140e-6)
  c.tracesLinked=false
  assert.equal(vary(c,'width',140e-6).traces[1].widthBaseM,185e-6)
  const d=changeRecipe(c,'G029')
  d.dielectrics.above[0].thicknessM=65e-6
  assert.equal(d.dielectrics.below[0].thicknessM,100e-6)
})
test('Bad geometry, unsupported taper and malformed inputs fail before a solve',()=>{
  assert.throws(()=>geometry(vary(configuration(),'width',20e-6)))
  assert.throws(()=>geometry(vary(configuration('G017'),'delta',-170e-6)))
  assert.throws(()=>delta(vary(configuration(),'thickness',1e-6).traces[0]))
  for(const bad of ['','2 000','1.0.5','0xff','1e600'])assert.throws(()=>parseNumber(bad))
  assert.equal(parseNumber('1,25'),1.25)
  assert.throws(()=>parameter(configuration(),'__proto__'))
})
test('Imports skip unrelated tools, clear stale results and preserve SI values',()=>{
  const c=configuration()
  const [item]=importCases({formatVersion:2,configurations:[{...c,result:{z:1}},{toolId:'via'}]})
  assert.deepEqual(item,c)
  assert.throws(()=>importCases({configurations:[{toolId:'capacitor'}]}))
  assert.throws(()=>prepare({...c,recipeId:'G999'}))
})
test('Synthesis proposes a forward-checked width without mutating inputs',()=>{
  const c=configuration(),snapshot=structuredClone(c)
  const found=synthesize(c)
  assert.ok(Math.abs(calculate(vary(c,'width',found.value)).z-c.targetOhm)<=.05)
  assert.deepEqual(c,snapshot)
  assert.throws(()=>synthesize(c,()=>({z:30})),/crossing/)
})
test('Sweep includes nominal and failed samples, tolerance sampling respects method',()=>{
  const c=configuration()
  const run=x=>{geometry(x);return {z:x.traces[0].widthBaseM}}
  c.sweep.minimumM=10e-6
  const samples=sweep(c,run)
  assert.equal(samples.length,10)
  assert.equal(samples.filter(s=>s.current).length,1)
  assert.ok(samples[0].error)
  c.tolerances.variables=['width','mask','thickness'].map(parameter=>({parameter,plusMinus:2e-6}))
  assert.equal(tolerances(c,run).length,7)
  c.tolerances.method='corners'
  assert.equal(tolerances(c,run).length,9)
  c.tolerances.variables.push(c.tolerances.variables[0])
  assert.throws(()=>tolerances(c,run))
})

test('Legacy cases get routing defaults and retain custom design limits on export',()=>{
  const old=configuration()
  delete old.allowedPercent;delete old.routingGridM
  const c=prepare(old)
  assert.equal(c.allowedPercent,10)
  assert.equal(c.routingGridM,5e-6)
  c.allowedPercent=7.5;c.routingGridM=2.54e-6
  assert.deepEqual(prepare(JSON.parse(JSON.stringify(c))),c)
  assert.throws(()=>prepare({...c,allowedPercent:100}))
  assert.throws(()=>prepare({...c,routingGridM:0}))
})
test('Grid search checks neighboring dimensions within bounds without modifying the case',()=>{
  const c=configuration()
  c.synthesis={parameter:'width',minimumM:100e-6,maximumM:110e-6}
  const run=input=>({z:50+(parameter(input,'width')-102e-6)*1e6})
  const snapshot=structuredClone(c)
  const {ideal,options}=gridOptions(c,run)
  close(ideal.value,102e-6)
  assert.equal(options.length,2)
  close(options[0].z,48);close(options[1].z,53)
  assert.deepEqual(c,snapshot)
  assert.throws(()=>gridOptions({...c,routingGridM:60e-6},run),/finer grid/)
  assert.throws(()=>gridOptions({...c,routingGridM:0},run),/positive routing grid/)
})

test('Dielectric type metadata round-trips independently of layer colors and geometry',()=>{
  const c=configuration()
  const render=input=>drawing(input,geometry(input),null,700,400,{potential:false,dimensions:true})
  const initial=render(c)
  c.dielectrics.below[0].type='core'
  c.dielectrics.below[1].type='prepreg'
  const [loaded]=importCases(JSON.parse(JSON.stringify({configurations:[c]})))
  assert.deepEqual(loaded.dielectrics.below.map(layer=>layer.type),['core','prepreg'])
  assert.equal(render(loaded),initial)
})

// Re-run from the repository root with node comparison/compare.mjs.
// Fixed observations from the Sierra Circuits Impedance Calculator.
// https://www.protoexpress.com/tools/pcb-impedance-calculator/
// The script makes no network requests. Values are in Sierra's metric display units.
import {configuration,vary} from '../src/model.js'
import {calculate,gridOptions} from '../src/workflows.js'
import {importCases,prepare} from '../src/cases.js'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const write=(file,data)=>writeFileSync(new URL(file,import.meta.url),data)
import {extra} from './additional.mjs'
const observations=[
  // ID, recipe, [width, taper reduction, copper thickness, H1, Er1, H2, Er2, gap, mask], outputs.
  // All dimensions in µm. H1 below, H2 above. All coating heights equal, Er = 3.3.
  // Single outputs: Z0, delay ps/cm, L nH/cm, C pF/cm, effective Dk.
  ['M1','G001',[185,25.4,35,100,4.1],[49.73128,57.40176,2.85466,1.15424,2.96136]],
  ['M2','G001',[100,25.4,35,100,4.1],[67.26349,55.58885,3.7391,0.82643,2.77726]],
  ['M3','G001',[300,25.4,35,100,4.1],[37.17701,59.0137,2.19395,1.58737,3.13002]],
  ['M4','G001',[185,0,35,100,4.1],[48.88821,57.1119,2.7921,1.16821,2.93153]],
  ['M5','G001',[185,20,35,200,4],[72.43851,55.41605,4.01426,0.76501,2.76002]],
  ['M6','G001',[185,15,18,100,3.5],[54.46898,54.07935,2.94565,0.99285,2.62848]],
  ['C1','G003',[185,25.4,35,100,4.1,null,null,null,15],[47.96977,59.50962,2.85466,1.24056,3.18285]],
  ['C2','G003',[185,25.4,35,100,4.1,null,null,null,30],[47.0837,60.62953,2.85466,1.2877,3.30377]],
  ['C3','G003',[185,25.4,35,200,4,null,null,null,15],[70.23309,57.3647,4.0289,0.81678,2.95754]],
  ['E1','G005',[185,25.4,35,100,4.1,100,4.1],[43.94997,64.95256,2.85466,1.47788,3.7917]],
  ['E2','G005',[150,20,35,100,4.1,200,3.6],[48.31597,64.99068,3.14009,1.34512,3.79615]],
  ['S1','G013',[185,25.4,35,100,4.1,100,4.1],[30.91333,67.54158,2.08793,2.18487,4.1]],
  ['S2','G013',[80,15,18,100,4.1,100,4.1],[50.43473,67.54158,3.40644,1.33919,4.1]],
  ['S3','G013',[150,20,35,100,4.1,200,3.6],[42.08302,65.62997,2.76191,1.55954,3.8712]],
  // Pair outputs: Zdiff, K %, Zodd, Zeven, even/odd delay ps/cm, even/odd Dk,
  // self/mutual L nH/cm, trace-to-reference/mutual C pF/cm.
  ['D1','G017',[185,25.4,35,100,4.1,null,null,160],[89.11157,10.01397,44.55579,54.47245,59.51305,54.50979,3.18321,2.67049,2.83527,0.40655,1.09253,0.06544]],
  // D2 uses the companion uncoated result from the P2 model.
  ['D2','G017',[185,25.4,35,100,4.1,null,null,80],[79.57997]],
  ['D3','G017',[185,25.4,35,100,4.1,null,null,300],[94.85605,4.69962,47.42802,52.10573,58.71991,55.70391,3.09893,2.78877,2.85079,0.20886,1.12694,0.02378]],
  ['P1','G019',[185,25.4,35,100,4.1,null,null,160,15],[85.17577,10.73936,42.58788,52.83578,61.35656,57.02858,3.38348,2.92298,2.83527,0.40655,1.16127,0.08891]],
  ['P2','G019',[185,25.4,35,100,4.1,null,null,80,15],[74.98149,20.06207,37.49074,56.30889,61.4588,56.36267,3.39476,2.85512,2.78688,0.6738,1.09146,0.20596]],
  ['P3','G019',[185,25.4,35,100,4.1,null,null,300,15],[91.18854,4.91282,45.59427,50.30566,60.82106,57.94427,3.32468,3.0176,2.85079,0.20886,1.20903,0.03092]],
  ['T1','G029',[185,25.4,35,100,4.1,100,4.1,160],[59.46725,3.68082,29.73363,32.00616,67.54159,67.54159,4.1,4.1,2.085,0.07675,2.11027,0.08064]],
  ['T2','G029',[80,15,18,100,4.1,100,4.1,120],[92.87557,7.72025,46.43779,54.20788,67.54159,67.54159,4.1,4.1,3.39888,0.2624,1.24597,0.10424]],
  ['T3','G029',[120,20,35,120,4,120,4,75],[70.04344,18.8976,35.02172,51.34248,66.71282,66.71282,4,4,2.8808,0.5444,1.29937,0.30276]]
]
const single=['Z0 (ohm)','Delay (ps/mm)','L (nH/m)','C (pF/m)','Effective Dk']
const pair=['Zdiff (ohm)','Coupling (%)','Zodd (ohm)','Zeven (ohm)','Even delay (ps/mm)','Odd delay (ps/mm)','Even Dk','Odd Dk','Self L (nH/m)','Mutual L (nH/m)','Trace to reference C (pF/m)','Mutual C (pF/m)']
const configurations=[],table=[],cases=[]
const um=x=>x*1e-6
const layer=(l,h,dk)=>Object.assign(l,{thicknessM:um(h),relativePermittivity:dk})
const round=x=>+x.toFixed(7)
for(const [id,recipe,inputs,raw,meta={}] of [...observations,...extra]){
  const [w,d,t,h,er,H,ER,gap,mask]=inputs
  const c=configuration(recipe)
  c.name=id+' · '+c.name+(gap?' pair':'')+' · W '+w+(gap?' / S '+gap:'')+' µm'
  c.id='sierra-'+id
  layer(c.dielectrics.below[0],h,er)
  if(H)layer(c.dielectrics.above[0],H,ER)
  if(mask)layer(c.coating,mask,3.3)
  if(gap)c.pairGapAtBaseM=um(gap)
  for(const trace of c.traces){
    trace.widthBaseM=um(w)
    trace.thicknessM=um(t)
    Object.assign(trace.taper,{mode:'custom',customDeltaWidthM:um(d)})
  }
  const differential=c.traces.length===2
  if(meta.outerH)layer(c.dielectrics.below[1],meta.outerH,meta.outerDk)
  if(meta.clearance){c.clearanceLeftM=c.clearanceRightM=um(meta.clearance); c.groundWidthM=um(meta.ground)}
  if(meta.middleH){layer(c.between[0],meta.middleH,meta.middleDk);c.lateralOffsetM=um(meta.offset)}
  if(recipe==='G033')c.traces[1].faceOrientation='base-above-top'
  if(recipe==='G009'||recipe==='G025')for(const t of c.traces)t.faceOrientation='base-below-top'
  const validated=prepare(c)
  configurations.push(validated)
  const q=calculate(validated)
  const scales=differential?[1,1,1,1,.1,.1,1,1,100,100,100,100]:[1,.1,100,100,1]
  const ref=(differential&&!q.odd?raw.slice(0,1):raw).map((v,i)=>v*scales[i])
  const local=differential?[q.z,100*q.coupling,q.odd,q.even,q.evenDelay*1e9,q.oddDelay*1e9,
    (q.evenDelay*299792458)**2,(q.oddDelay*299792458)**2,q.L[0][0]*1e9,q.L[0][1]*1e9,
    (q.C[0][0]+q.C[0][1])*1e12,-q.C[0][1]*1e12]:[q.z,q.delay*1e9,q.L[0][0]*1e9,q.C[0][0]*1e12,q.effective]
  const metrics=ref.map((r,i)=>{
    const m={quantity:(differential?pair:single)[i],local:round(local[i]),sierra:round(r),delta:round(local[i]-r),percent:round(100*(local[i]/r-1))}
    assert.ok(Number.isFinite(m.percent))
    table.push([id,recipe,w,d,t,h,er,H,ER,gap,mask,mask?3.3:null,meta.outerH,meta.outerDk,meta.middleH,meta.middleDk,meta.offset,meta.clearance,meta.ground,c.traces.map(t=>t.faceOrientation).join("/"),...Object.values(m)])
    return m
  })
  cases.push({id,recipe,inputs,meta,metrics})
  console.log(id,recipe,...Object.values(metrics[0]).slice(1), 'mesh %', (100*q.change).toFixed(3))
}
const inputsJSON={formatVersion:2,configurations}
assert.deepEqual(importCases(JSON.parse(JSON.stringify(inputsJSON))),configurations)
write('cases.json',JSON.stringify(inputsJSON,null,2))
write('cases-added.json',JSON.stringify({formatVersion:2,configurations:configurations.slice(observations.length)},null,2))
write('coplanar.json',JSON.stringify({formatVersion:2,configurations:configurations.filter(c=>c.references.coplanarGrounds)},null,2))
const header='Case,Recipe,W_um,DeltaW_um,T_um,H1_um,Er1,H2_um,Er2,Gap_um,Mask_um,Mask_Dk,Outer_um,Outer_Dk,Middle_um,Middle_Dk,Offset_um,GroundClearance_um,GroundWidth_um,BaseOrientation,Quantity,Local,Sierra,Local_minus_Sierra,Difference_percent'
write('metrics.csv',header+'\r\n'+table.map(row=>row.join(',')).join('\r\n')+'\r\n')
const widths=[]
for(const [id,sierraWidth,sierraZ] of [['M1',182.88,50.04861],['D1',147.32,99.98677]]){
  const c=configurations.find(c=>c.id==='sierra-'+id)
  const {ideal,options}=gridOptions(c)
  const best=options.filter(r=>r.z).sort((a,b)=>Math.abs(a.z-c.targetOhm)-Math.abs(b.z-c.targetOhm))[0]
  widths.push({id,target:c.targetOhm,sierraWidth,sierraZ,localAtSierra:calculate(vary(c,'width',um(sierraWidth))).z,localWidth:ideal.value*1e6,localZ:ideal.z,gridWidth:best.value*1e6,gridZ:best.z})
}
console.log(widths)
const defaultZ=calculate(configuration()).z
console.log('G004',defaultZ)
import {sensitivity} from './sensitivity.mjs'
const trials=sensitivity(cases,configurations)
write('results.json',JSON.stringify({cases,widths,defaultZ,trials},null,2))

// Generate the stand-alone comparison sheet from the same full precision results.
const catalog=[["G001","Bare microstrip","UncoatedMicrostripSingleEnded"],
["G003","Coated microstrip","CoatedMicrostripSingleEnded"],
["G002","Stacked bare microstrip","compositeSingleEndedUncoatedMicrostrip"],
["G004","Stacked coated microstrip","compositeSingleEndedCoatedMicrostrip"],
["G005","Embedded microstrip","EmbeddedMicrostripSingleEnded"],
["G009","Inverted embedded microstrip","EmbeddedMicrostripSingleEndedInverted"],
["G013","Stripline","StriplineSingleEnded"],
["G017","Bare microstrip pair","UncoatedMicrostripDifferentialPair"],
["G019","Coated microstrip pair","CoatedMicrostripDifferentialPair"],
["G018","Stacked bare microstrip pair","CompositeUncoatedDifferential"],
["G020","Stacked coated microstrip pair","CompositeCoatedDifferential"],
["G021","Embedded microstrip pair","EmbeddedMicrostripDifferentialPair"],
["G025","Inverted embedded pair","EmbeddedMicrostripDifferentialPairInverted"],
["G029","Stripline pair","StriplineDifferentialPair"],
["G033","Broadside pair","BroadSideCoupledStriplinePair"],
["G034","Broadside pair over core","BroadSideCoupledStriplinePairOverCore"],
["G035","Coplanar bare microstrip","CoplanarUncoatedMicrostripSingleEnded"],
["G037","Coplanar coated microstrip","CoplanarCoatedMicrostripSingleEnded"],
["G047","Coplanar stripline","CoplanarStriplineSingleEnded"],
["G051","Coplanar bare microstrip pair","CoplanarUncoatedMicrostripDifferentialPair"],
["G053","Coplanar coated microstrip pair","CoplanarcoatedMicrostripDifferentialPair"],
["G063","Coplanar stripline pair","CoplanarStriplineDifferentialPair"],
["G067","Unbacked coplanar line","CoplanarUncoatedMicrostripSingleEndedWithoutGroundPlane"],
["G075","Unbacked coplanar pair","CoplanarUncoatedMicrostripDifferentialPairWithoutGroundPlane"]]
const groups=Object.fromEntries(catalog)
const paths=Object.fromEntries(catalog.map(([id,,path])=>[id,path]))
assert.equal(cases.filter(c=>groups[c.recipe]).length,cases.length)
assert.equal(new Set(cases.map(c=>c.id)).size,cases.length)
const plain=cases.filter(c=>!c.meta.clearance),coplanar=cases.filter(c=>c.meta.clearance)
const coatedStack=cases.filter(c=>c.meta.outerH&&c.inputs[8])
const lookup=id=>cases.find(c=>c.id===id).metrics[0]
const n=(x,p=3)=>x.toFixed(p)
const signed=(x,p=3)=>(x>0?'+':'')+n(x,p)
const mean=(arr,key)=>arr.reduce((s,r)=>s+Math.abs(r.metrics[0][key]),0)/arr.length
const max=(arr,key)=>Math.max(...arr.map(r=>Math.abs(r.metrics[0][key])))
const head=(...labels)=>'<tr>'+labels.map(s=>'<th>'+s+'</th>').join('')+'</tr>'
const row=(...labels)=>'<tr>'+labels.map(s=>'<td>'+s+'</td>').join('')+'</tr>'
const block=(labels,rows)=>'<div class="wrap"><table><thead>'+head(...labels)+'</thead><tbody>'+rows.join('')+'</tbody></table></div>'
const families=Object.entries(groups).map(([k,name])=>{
  const subset=cases.filter(c=>c.recipe===k)
  return row('<a href="#'+k+'">'+name+'</a>',subset.length,n(mean(subset,'percent'))+'%',n(max(subset,'percent'))+'%',n(max(subset,'delta'))+' Ω')
})
const targets=widths.map(w=>row(w.id+' · '+w.target+' Ω',n(w.sierraWidth,2),n(w.sierraZ),n(w.localAtSierra),n(w.localWidth,2),n(w.localZ),n(w.gridWidth,0)+' µm / '+n(w.gridZ)+' Ω'))
const outputRows=[...new Set(table.map(r=>r.at(-5)))].map(key=>{
  const values=cases.flatMap(c=>c.metrics.filter(m=>m.quantity===key).map(m=>({id:c.id,pct:Math.abs(m.percent)}))).sort((a,b)=>b.pct-a.pct)
  return row(key.replace('ohm','Ω'),values.length,n(values.reduce((s,v)=>s+v.pct,0)/values.length)+'%',n(values[0].pct)+'%',values[0].id)
})
const benchmarks=[['G004','Default stack · 185 µm'],['G004W','Wide trace · 370 µm'],['G020','Pair · 185 µm, 160 µm gap'],['G020S','Pair · 185 µm, 120 µm gap']].map(([id,label])=>{
  const m=lookup(id)
  return row(label,n(m.local),n(m.sierra),signed(m.delta),signed(m.percent)+'%')
})
const {before,unbacked,widthSweep,airCheck}=trials
const summaryRows=[['With backing plane',coplanar.filter(c=>!c.recipe.match(/^G0(67|75)$/))],
  ['Unbacked single-ended',coplanar.filter(c=>c.recipe==='G067')],
  ['Unbacked differential',coplanar.filter(c=>c.recipe==='G075')],
  ['All coplanar',coplanar]].map(([label,subset])=>{
    const original=subset.map(c=>Math.abs(before.find(x=>x.id===c.id).percent))
    return row(label,subset.length,n(original.reduce((a,b)=>a+b)/original.length)+'%',n(mean(subset,'percent'))+'%',n(max(subset,'percent'))+'%')
})
const tests=before.map(t=>{
  const c=cases.find(c=>c.id===t.id),m=c.metrics[0]
  return row(t.id+' · '+groups[c.recipe],n(m.sierra),n(t.old),signed(t.percent)+'%',n(m.local),signed(m.percent)+'%')
})
const compareRows=unbacked.map(t=>row(t.id,n(lookup(t.id).local),n(t.bem),n(lookup(t.id).sierra),signed(t.localPct)+'%',signed(t.sierraPct)+'%'))
const widthRows=widthSweep.map(t=>row(t.width,n(t.local),n(t.bem),n(t.sierra),signed(t.percent)+'%',n(t.localL),n(t.bemL),n(t.sierraL)))
const diagRows=unbacked.map(t=>row(t.id,n(t.fine,4),n(t.expanded,4),n(t.dense,4),signed(t.boxPct,4)+'%',n(t.bemCoarse,4),n(t.bem,4)))
const fp=cases.find(c=>c.id==='FP1').metrics
const maximum=f=>Math.max(...unbacked.map(t=>Math.abs(f(t))))
const modeRows=unbacked.flatMap(t=>{
  const m=cases.find(c=>c.id===t.id).metrics
  const items=t.bemEven?[
    ['Even impedance (Ω)',m[3],t.bemEven],
    ['Trace to reference C (pF/m)',m[10],t.bemC[0]+t.bemC[1]],
    ['Mutual C (pF/m)',m[11],-t.bemC[1]]
  ]:[['Capacitance (pF/m)',m[3],t.bemC[0]]]
  return items.map(([label,v,b])=>row(t.id+' · '+label,n(v.local),n(b),n(v.sierra),signed(100*(v.local/b-1))+'%',signed(100*(v.sierra/b-1))+'%'))
})
const Lrows=unbacked.flatMap(t=>t.inductance.map((m,j)=>row(t.id+(j?' · Mutual':' · Self'),n(m.local),n(m.bem),n(m.sierra),signed(m.localPct)+'%',signed(m.sierraPct)+'%')))
write('coplanar.csv',['Case,Recipe,Clearance_um,GroundBase_um,DeltaW_um,Sierra_ohm,Before_ohm,Before_pct,After_ohm,After_pct,OpenBEM_ohm',...before.map(t=>{
  const c=cases.find(c=>c.id===t.id),m=c.metrics[0]
  return [t.id,c.recipe,c.meta.clearance,c.meta.ground,c.inputs[1],m.sierra,t.old,n(t.percent,7),m.local,m.percent,unbacked.find(x=>x.id===t.id)?.bem].join(',')
})].join('\r\n')+'\r\n')
const sections=Object.entries(groups).map(([k,name])=>{
  const subset=cases.filter(c=>c.recipe===k)
  const items=subset.map(c=>{
    const [w,d,t,h,er,H,ER,s,m]=c.inputs, z=c.metrics[0]
    const inputs=['W '+w,'ΔW '+d,'T '+t,'H1 '+h+' @ '+er,H?'H2 '+H+' @ '+ER:'',s?'Gap '+s:'',m?'Mask '+m+' @ 3.3':''].filter(Boolean)
    const {outerH,outerDk,clearance,ground,middleH,middleDk,offset}=c.meta
    if(outerH)inputs.push('Outer '+outerH+' @ '+outerDk)
    if(clearance)inputs.push('Clearance '+clearance,'Ground '+ground)
    if(middleH)inputs.push('Middle '+middleH+' @ '+middleDk,'Offset '+offset)
    const cells=c.metrics.map(v=>row(v.quantity.replace('ohm','Ω'),n(v.local,5),n(v.sierra,5),signed(v.delta,5),signed(v.percent)+'%'))
    return '<details><summary><b>'+c.id+'</b><span>'+inputs.join(' · ')+'</span><strong>'+n(z.local)+'</strong><span>'+n(z.sierra)+'</span><span>'+signed(z.delta)+'</span><span>'+signed(z.percent)+'%</span></summary>'+
      block(['Output','Local','Sierra','Δ','Δ %'],cells)+(c.id==='D2'?'<p>D2 uses the uncoated impedance displayed alongside P2. No other D2 parameters were taken from the coated calculation.</p>':'')+'</details>'
  })
  return '<section id="'+k+'"><h3>'+name+' <small>'+subset[0].recipe+'</small><a href="https://impedance.app.protoexpress.com/'+paths[k]+'">Sierra model ↗</a></h3>'+
    '<div class="wrap"><div class="lines"><div class="key"><span>ID</span><span>Dimensions in µm · height @ Dk</span><span>Local Ω</span><span>Sierra Ω</span><span>Δ Ω</span><span>Δ %</span></div>'+items.join('')+'</div></div></section>'
}).join('')
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fieldline · Sierra Circuits comparison</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#191918;color:#eeeae4;font:15px/1.52 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1100px,94%);margin:36px auto 70px}header{color:#dfa367;font-weight:600;letter-spacing:.05em}
h1{font-size:clamp(26px,4vw,38px);letter-spacing:-.035em;line-height:1.2;margin:9px 0 18px}h2{margin:32px 0 8px;font-size:22px}h3{font-size:16px;margin:23px 0 7px}
p{max-width:95ch;color:#cbc7c2;margin:9px 0 15px}a{color:#a0dcd4;text-underline-offset:3px}strong,b{color:#ffce99}small,h3 a{color:#b3b1aa;font-size:12px;font-weight:500;margin-left:9px}h3 a{float:right}
.wrap{border-radius:7px;overflow:auto;border:1px solid #44413e;background:#242322}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:8px 14px;text-align:right;white-space:nowrap}td:first-child,th:first-child{text-align:left}
th,.key{color:#bdb7ad;font-size:12px;font-weight:600}tr+tr,tbody,details{border-top:1px solid #3a3835}
tbody tr:hover,summary:hover{background:#312e2b}.lines{min-width:830px}summary,.key{display:grid;grid-template-columns:83px 1fr repeat(4,88px);align-items:center;text-align:right;padding:11px 13px;font-size:13px;gap:6px}
summary{cursor:pointer}summary b:before{content:'＋';margin-right:6px}details[open] summary b:before{content:'− '}.key{font-size:12px}
summary>*:nth-child(-n+2),.key>*:nth-child(-n+2){text-align:left}details[open]{background:#302b26}details .wrap{margin:0 12px 12px}details p{margin:10px 20px;font-size:13px}
nav{display:flex;flex-wrap:wrap;gap:18px;font-size:14px}code{color:#eec79f}
@media print{body,.wrap,details[open]{background:white;color:#111}p,small,a,th,b,strong,.key,header,code{color:#333}main{width:100%;margin:0}.wrap{overflow:visible}.lines{min-width:0}summary,.key{grid-template-columns:62px 1fr repeat(4,53px);font-size:10px;padding:5px}th,td{font-size:10px;padding:5px}details,tr,h3{break-inside:avoid}nav{display:none}}
</style><main>
<header>FIELDLINE &nbsp; / &nbsp; SOLVER COMPARISON</header>
<h1>Fieldline and Sierra Circuits</h1>
<p>Across ${cases.length} cases in ${catalog.length} geometries, the mean absolute impedance difference was <strong>${n(mean(cases,'percent'))}%</strong>. The ${plain.length} cases without side grounds averaged <strong>${n(mean(plain,'percent'))}%</strong> and stayed within ${n(max(plain,'percent'))}%. The ${coplanar.length} coplanar cases averaged <strong>${n(mean(coplanar,'percent'))}%</strong>. The largest difference was ${n(max(cases,'percent'))}% on a single unbacked coplanar trace.</p>
<nav><a href="#cases">Inspect all cases ↓</a><a href="#test">Coplanar before and after</a><a href="metrics.csv" download>All outputs · CSV</a><a href="cases.json" download>Calculator inputs · JSON</a><a href="https://www.protoexpress.com/tools/pcb-impedance-calculator/">Sierra Circuits tool ↗</a></nav>
<h2>Default stack and routing examples</h2>
<p>Both calculators use 35 µm copper with a 25.4 µm width reduction, 15 µm of mask at Dk 3.3 and two 100 µm dielectrics. The layer touching the trace has Dk 4.1 and the outer layer has Dk 3.9. The pair rows show differential impedance. Δ is local minus Sierra, with Sierra as the percentage denominator.</p>
${block(['Geometry','Local Ω','Sierra Ω','Δ Ω','Δ %'],benchmarks)}
<p>The seven coated, two-layer cases stayed within ${n(max(coatedStack,'percent'))}%. Reversing the two dielectrics increased the single-ended result by ${n(lookup('G004R').local-lookup('G004').local)} Ω locally and ${n(lookup('G004R').sierra-lookup('G004').sierra)} Ω in Sierra. Both tools capture the effect of layer order.</p>
<h2>Where the results differ</h2>
<p>UF1, an unbacked line at 150 µm clearance, has the largest relative and absolute difference (${n(max(cases,'delta'))} Ω). Select any geometry to see the inputs and electrical outputs.</p>
${block(['Geometry','Cases','Mean |Δ %|','Max |Δ %|','Max |Δ Ω|'],families)}
<p>Local impedance was lower for all 11 bare surface microstrip cases without side grounds, including the two stacked cases. In M1, capacitance was 0.64% higher and inductance 0.06% lower. Both changes lower Z₀ = √(L/C). These are model comparisons. Establishing fabrication accuracy would require measured results.</p>
<h2 id="test">Coplanar grounds · before and after</h2>
<p>Each side ground now uses the adjacent trace’s base orientation and total width reduction. At 400 µm base width and 25.4 µm taper, its opposite face is 374.6 µm wide. All clearances remain fixed at the base. The comparison uses the original 16 Sierra measurements, including six zero-taper controls. <a href="coplanar.csv" download>Download the before and after results</a> or <a href="coplanar.json" download>import the 16 cases</a>.</p>
${block(['Structure','Cases','Before mean |Δ %|','After mean |Δ %|','After max |Δ %|'],summaryRows)}
<p>All ten tapered cases moved closer to Sierra. All six rectangular controls were unchanged. UF3 at 75 µm clearance moved from −3.41% to −1.28%. UF1 is now the largest difference in the original set.</p>
${block(['Case','Sierra Ω','Before Ω','Before Δ %','After Ω','After Δ %'],tests)}
<h2>Unbacked coplanar investigation</h2>
<p>For an independent check, the boundary element method (BEM) uses the same finite copper grounds in open space with a 100 µm dielectric slab at Dk 4.1, air above and below, and zero net charge. Both Δ columns use the finer BEM calculation as reference.</p>
${block(['Case','Fieldline Ω','BEM Ω','Sierra Ω','Fieldline vs BEM','Sierra vs BEM'],compareRows)}
<p>Across the five unbacked cases, Fieldline’s primary impedance agrees with BEM within ${n(maximum(t=>t.localPct))}%. Agreement tests the specified geometry. Sierra’s internal treatment of the return conductors remains unknown.</p>
<h3>Does the ground width change the discrepancy?</h3>
<p>These additional Sierra checks vary only the base width of both grounds in UF1. W is 185 µm, ΔW is 25.4 µm, T is 35 µm and the clearance is 150 µm. The 400 µm row repeats UF1. These controls are excluded from the 55-case statistics. L is external inductance in nH/m.</p>
${block(['Ground µm','Local Ω','BEM Ω','Sierra Ω','Local vs Sierra','Local L','BEM L','Sierra L'],widthRows)}
<p>As the grounds widen from 200 to 2,540 µm, the impedance difference shrinks from 4.00% to 0.46%. With 400 µm grounds and Dk set to 1, local impedance is ${n(airCheck.local)} Ω, BEM gives ${n(airCheck.bem)} Ω and Sierra gives ${n(airCheck.sierra)} Ω. This isolates a discrepancy even without dielectric contrast. The strongest evidence points to a difference in how finite return paths are modeled. No correction factor was applied.</p>
<h3>External inductance in nH/m</h3>
${block(['Case','Local','BEM','Sierra','Local vs BEM','Sierra vs BEM'],Lrows)}
<p>For the unbacked pair, mutual inductance contributes with opposite signs to the odd and even modes. In FP1, the differential impedance is ${signed(fp[0].percent)}% from Sierra, even-mode impedance is ${signed(fp[3].percent)}% and mutual inductance is ${signed(fp[9].percent)}%.</p>
<h3>Capacitance and even-mode impedance</h3>
${block(['Case','Local','BEM','Sierra','Local vs BEM','Sierra vs BEM'],modeRows)}
<h3>Numerical checks</h3>
<p>Doubling the distance to the artificial boundary at fixed mesh density changed raw impedance by at most ${n(maximum(t=>t.boxPct),4)}%. The first three columns show raw finite-element results with different mesh densities and box sizes. The production result uses two-mesh extrapolation. BEM uses 32 and 64 panels per copper edge, with refinement toward corners. The image series for the dielectric slab stops below a coefficient magnitude of 10⁻¹⁰.</p>
${block(['Case','1.9 × 48 Ω','1.9 × 96 Ω','3.0 × 96 Ω','Box Δ %','BEM 32 Ω','BEM 64 Ω'],diagRows)}
<h2>Other electrical outputs</h2>
<p>Of the 55 nominal impedances, ${cases.filter(c=>Math.abs(c.metrics[0].percent)<1).length} differ by less than 1%. Check individual outputs when designing coupled lines.</p>
${block(['Output','Cases','Mean |Δ %|','Max |Δ %|','Largest difference'],outputRows)}
<h2>Width for a target impedance</h2>
<p>M1 and D1 use a 100 µm dielectric at Dk 4.1, 35 µm copper and 25.4 µm taper reduction. The pair has a fixed 160 µm edge gap. Widths are in µm and impedance is in Ω. The local continuous search and the best 5 µm routing-grid candidate are separate results.</p>
${block(['Case · target','Sierra W','Sierra Z','Local Z at Sierra W','Local W','Local Z','Local grid choice'],targets)}
<p>The two continuous width results differ by less than one 5 µm grid step in both examples. Use the forward result at the width you will actually route.</p>
<h2 id="cases">Individual cases</h2>
<p>Expand a row for electrical results. W is base width, ΔW is the total reduction to the opposite face, T is finished copper thickness and gap is edge to edge at the base. H1 is below the trace, H2 above it. Δ is local minus Sierra. Percent differences use Sierra as denominator.</p>
${sections}
<h2>Scope and conventions</h2>
<p>Readings came from <a href="https://www.protoexpress.com/tools/pcb-impedance-calculator/">Sierra’s calculator</a>, including 32 additional cases after sign-in. Coated cases set every available mask height to the same value. The local solver uses a uniform conformal layer. Corner shapes can still differ. H1 is the nearest lower layer. The outer layer extends from it to the reference plane. Coplanar clearances and ground widths apply on both sides.</p>
<p>The inverted cross-sections are mirrored vertically to align the reference planes. Broadside G033 has the wide faces toward the planes. G034 has the wide faces toward the middle dielectric. For these four broadside cases the local solver did not report symmetric odd and even modes, so only differential impedance is compared.</p>
<p>Delays were divided by 10 to convert ps/cm to ps/mm. Inductance and capacitance per cm were multiplied by 100 to express them per metre. Local coupling was multiplied by 100. Coupling Δ is in percentage points. Δ % is relative. Pair trace-to-reference capacitance is C₁₁ + C₁₂, and mutual capacitance is −C₁₂. Modal Dk is derived from (c × delay per metre)². The local app exposes some of these quantities through matrices.</p>
<p>Sierra also offers loss and crosstalk estimates. The local model is lossless and quasi-TEM. The comparison covers shared electrical quantities only. D2 comes from the uncoated result in the coated pair calculation. A separate 75 µm bare-pair trial changed its displayed width and was excluded.</p>
<p>To inspect the cases, use Open in Fieldline with <a href="cases.json">cases.json</a>. This adds all 55 examples to the case library. If you already imported the first 23, use <a href="cases-added.json">the 32 additional cases</a> instead. To regenerate this report and CSV from the stored observations, run <code>node comparison/compare.mjs</code> from the project root. Use Node.js 24. No network connection is required.</p>
</main></html>`
write('index.html',html)








import {check,parameter,vary,range} from './model.js'
import {solve,quantities} from './solver.js'

export function calculate(c,plot=false){
  const start=performance.now()
  const coarse=solve(c,1.15,24),fine=solve(c,1.9,48,plot)
  const change=Math.max(...['z','common'].filter(k=>k in fine).map(k=>Math.abs(coarse[k]/fine[k]-1)))
  check(change<.04,'Large mesh change. Check the dimensions and copper spacing.')
  // Two-grid Richardson estimate for linear-element energy. Corner singularities
  // and sampled mask interfaces can lower the order. Report the raw change too.
  const extrapolate=k=>fine[k].map((row,i)=>row.map((x,j)=>x+(x-coarse[k][i][j])/((1.9/1.15)**2-1)))
  return {...quantities(extrapolate('C'),extrapolate('V')),nodes:fine.nodes,change,elapsed:performance.now()-start,plot:fine.plot}
}
export function sweep(c,run=calculate,progress=()=>{}){
  const o=c.sweep,k=o.parameter,current=parameter(c,k)
  range(o)
  const values=Array.from({length:o.count},(_,i)=>o.minimumM+(o.maximumM-o.minimumM)*i/(o.count-1))
  const same=values.findIndex(x=>Math.abs(current-x)<1e-13)
  if(same===-1)values.push(current)
  else values[same]=current
  const rows=[]
  for(const x of values.sort((a,b)=>a-b)){
    const row={value:x,current:x===current}
    try{row.z=run(vary(c,k,x)).z}catch(e){row.error=e.message}
    rows.push(row);progress(rows,values.length)
  }
  return rows
}
export function synthesize(c,run=calculate,progress=()=>{}){
  const {minimumM:a,maximumM:b,parameter:k}=c.synthesis
  range(c.synthesis)
  check(['width','gap'].includes(k)&&c.targetOhm>0,'Choose width or gap and a positive target')
  const tolerance=Math.max(.05,.001*c.targetOhm)
  let prev,lo,hi
  const rows=[]
  function evaluate(x){
    const z=run(vary(c,k,x)).z
    const row={value:x,z,f:z-c.targetOhm}
    rows.push(row);progress(rows,33)
    return row
  }
  for(let i=0;i<=8;i++){
    let row
    try{row=evaluate(a+(b-a)*i/8)}catch{prev=null;continue}
    if(Math.abs(row.f)<=tolerance)return row
    if(prev&&prev.f*row.f<0){lo=prev;hi=row;break}
    prev=row
  }
  check(lo,'No target crossing found. Adjust the search bounds or geometry.')
  for(let i=0;i<24;i++){
    const t=lo.f/(lo.f-hi.f)
    const row=evaluate(lo.value+(hi.value-lo.value)*(t>.05&&t<.95?t:.5))
    if(Math.abs(row.f)<=tolerance)return row
    if(lo.f*row.f<0)hi=row
    else lo=row
  }
  throw Error('Target search did not settle within tolerance.')
}
// Evaluate manufacturable dimensions independently of the continuous solution.
export function gridOptions(c,run=calculate,progress=()=>{}){
  const {synthesis:o,routingGridM:step}=c
  range(o)
  check(Number.isFinite(step)&&step>0&&Number.isSafeInteger(Math.ceil(o.maximumM/step)),'Enter a positive routing grid.')
  const ideal=synthesize(c,run,progress),nearest=Math.round(ideal.value/step)
  const options=[]
  for(const i of [nearest-1,nearest,nearest+1]){
    const value=i*step
    if(value<o.minimumM-1e-15||value>o.maximumM+1e-15||value<=0)continue
    try{options.push({value,...run(vary(c,o.parameter,value))})}
    catch(e){options.push({value,error:e.message})}
  }
  check(options.some(r=>r.z),'No valid grid point near this solution. Try a finer grid.')
  return {options,ideal}
}
export function tolerances(c,run=calculate,progress=()=>{}){
  const {method,variables}=c.tolerances
  check(variables.length&&new Set(variables.map(v=>v.parameter)).size===variables.length,'Choose distinct tolerance variables')
  check(variables.length<=(method==='corners'?8:128),'Corner sampling supports at most eight variables')
  const nominal=variables.map(v=>parameter(c,v.parameter))
  const bounds=variables.map((v,i)=>{
    const a=v.minimum??(nominal[i]-v.plusMinus),b=v.maximum??(nominal[i]+v.plusMinus)
    check(Number.isFinite(a)&&Number.isFinite(b)&&a<=b,'Check tolerance bounds')
    return [a,b]
  })
  const samples=method==='corners'?bounds.reduce((list,pair)=>list.flatMap(row=>pair.map(x=>[...row,x])),[[]]):
    bounds.flatMap((pair,i)=>pair.map(x=>nominal.with(i,x)))
  samples.unshift(nominal)
  const rows=[]
  for(const values of samples){
    const row={values}
    try{row.z=run(variables.reduce((copy,v,i)=>vary(copy,v.parameter,values[i]),c)).z}
    catch(e){row.error=e.message}
    rows.push(row);progress(rows,samples.length)
  }
  return rows
}

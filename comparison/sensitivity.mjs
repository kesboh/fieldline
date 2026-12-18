// Dedicated diagnostic measurements excluded from the 55 nominal cases.
import {calculate} from '../src/workflows.js'
import {solve} from '../src/solver.js'
import rectangular from './rectangular.json' with {type:'json'}
import panels from './free-space.json' with {type:'json'}
import assert from 'node:assert/strict'

// Sierra per-length conversions are handled in compare.mjs. Here the raw
// Sierra readings are Ω, ps/cm, nH/cm, pF/cm and effective Dk, respectively.
const sweep=[
  [200,94.81036,46.96715,4.45297,.49538,1.98258],
  [400,90.66019,46.0903,4.17856,.50839,1.90924],
  [800,88.78722,45.69711,4.05732,.51468,1.8768],
  [1600,88.08136,45.56396,4.01334,.51729,1.86588],
  [2540,87.90071,45.53571,4.00262,.51804,1.86357]
]
const air=[125.26995,33.35641,4.17856,.26628,1]
const pct=(x,y)=>100*(x/y-1)
export function sensitivity(cases,configs){
  const before=[],unbacked=[]
  const nominal=configs.find(c=>c.id==='sierra-UF1')
  for(const [i,c] of cases.entries()){
    if(!c.meta.clearance)continue
    const {id,metrics}=c, old=rectangular[id],m=metrics[0]
    assert.ok(Number.isFinite(old))
    if(!c.inputs[1])assert.ok(Math.abs(old-m.local)<1e-6)
    before.push({id,old,percent:pct(old,m.sierra)})
    if(!panels[id])continue
    const config=configs[i],pair=config.traces.length===2
    const [low,high]=panels[id]
    const inductance=high.L.map((bem,j)=>{
      const entry=metrics[(pair?8:2)+j]
      return {bem,coarse:low.L[j],local:entry.local,sierra:entry.sierra,
        localPct:pct(entry.local,bem),sierraPct:pct(entry.sierra,bem)}
    })
    const fine=solve(config,1.9,48),expanded=solve(config,1.9,96),dense=solve(config,3,96)
    unbacked.push({id,inductance,bem:high.z,bemCoarse:low.z,bemEven:high.even,bemC:high.cap,localPct:pct(m.local,high.z),sierraPct:pct(m.sierra,high.z),fine:fine.z,expanded:expanded.z,dense:dense.z,
      boxPct:pct(expanded.z,fine.z),meshPct:pct(dense.z,expanded.z)})
  }
  const widthSweep=sweep.map(([width,z,delay,l,cap,er])=>{
    const q=calculate({...nominal,groundWidthM:width*1e-6})
    const panel=panels[width===400?'UF1':'W'+width][1]
    return {width,sierra:z,local:q.z,percent:pct(q.z,z),localL:q.L[0][0]*1e9,sierraL:l*100,bemL:panel.L[0],bem:panel.z,
      sierraDelay:delay/10,sierraC:cap*100,sierraDk:er,localC:q.C[0][0]*1e12,localDk:q.effective}
  })
  const vacuum=structuredClone(nominal)
  vacuum.dielectrics.below[0].relativePermittivity=1
  const v=calculate(vacuum)
  assert.ok(Math.abs(v.effective-1)<1e-9)
  const airCheck={local:v.z,sierra:air[0],bem:panels.UF1[1].L[0]*299792458e-9,readings:air}
  return {before,unbacked,widthSweep,airCheck}
}



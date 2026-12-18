import {check,recipe,configuration,geometry,units,parameters,delta} from './model.js'
import {range} from './model.js'

export function parseNumber(value){
  const s=String(value).trim().replace(',','.')
  check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(+s),'Enter a number using a decimal point or comma')
  return +s
}
export function prepare(input){
  const c=structuredClone(input)
  check(c&&typeof c.name==='string'&&c.name.trim()&&(!c.toolId||c.toolId==='impedance'),'Expected a named impedance case')
  const base=configuration(recipe(c.recipeId).id)
  for(const key of ['displayLengthUnit','targetOhm','allowedPercent','routingGridM','sweep','synthesis','between','tolerances','lateralOffsetM','id','tracesLinked','clearancesLinked'])c[key]??=base[key]
  check(typeof c.id==='string'&&c.id.trim()&&Object.hasOwn(units,c.displayLengthUnit)&&Number.isFinite(c.targetOhm)&&c.targetOhm>0,'Check case ID, units and target')
  check(Number.isFinite(c.allowedPercent)&&c.allowedPercent>0&&c.allowedPercent<100,'Enter a target band between 0 and 100%')
  check(Number.isFinite(c.routingGridM)&&c.routingGridM>0,'Enter a positive routing grid')
  check(c.traces.every(t=>typeof t.net==='string'&&t.net.trim()&&t.id&&['custom','estimated'].includes(t.taper.mode)),'Check trace definitions')
  for(const stack of [c.dielectrics.above,c.dielectrics.below,c.between]){
    check(stack.every(l=>l.id&&['core','prepreg','custom'].includes(l.type))&&new Set(stack.map(l=>l.id)).size===stack.length,'Check layer identities and types')
  }
  for(const t of c.traces){
    if(t.taper.mode==='estimated')check(['explicit-starting-foil','assume-finished-thickness-as-starting'].includes(t.taper.basis),'Unknown taper basis')
    t.taper.resolvedDeltaWidthM=delta(t)
  }
  geometry(c)
  const [a,b]=c.traces
  if(b&&['widthBaseM','thicknessM',...(c.between.length?[]:['faceOrientation'])].some(k=>a[k]!==b[k]))c.tracesLinked=false
  if(b&&['mode','basis','customDeltaWidthM','startingCopperThicknessM'].some(k=>a.taper[k]!==b.taper[k]))c.tracesLinked=false
  if(c.clearanceLeftM!==c.clearanceRightM)c.clearancesLinked=false
  const options=parameters(c)
  for(const o of [c.sweep,c.synthesis]){
    range(o)
    if(!Object.hasOwn(options,o.parameter))o.parameter='width'
  }
  check(Number.isInteger(c.sweep.count)&&['width','gap'].includes(c.synthesis.parameter),'Invalid sweep or synthesis settings')
  check(['corners','one-at-a-time'].includes(c.tolerances.method)&&Array.isArray(c.tolerances.variables),'Check tolerance settings')
  c.tolerances.variables=c.tolerances.variables.filter(v=>Object.hasOwn(options,v.parameter)).map(v=>{
    const {parameter,minimum,maximum}=v
    check(Number.isFinite(minimum)&&Number.isFinite(maximum)&&minimum<=maximum,'Check tolerance bounds')
    return {parameter,minimum,maximum}
  })
  delete c.result
  return c
}
export function importCases(data){
  const items=data.configurations??[data.requestedInputs??data]
  check(Array.isArray(items),'Expected a Fieldline case or collection')
  const selected=items.filter(c=>c&&(c.toolId??'impedance')==='impedance')
  check(selected.length,'No impedance cases found')
  return selected.map(prepare)
}

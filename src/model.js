// Cases store lengths in metres. The drawing and mesher use µm.
import recipes from './recipes.json' with {type:'json'}
export {recipes}
export const units={um:1e-6,mm:1e-3,cm:1e-2,mil:25.4e-6}
export const structures={
  'bare-microstrip':'Bare microstrip', 'coated-microstrip':'Coated microstrip',
  'embedded-microstrip':'Embedded microstrip', 'inverted-embedded-microstrip':'Inverted embedded',
  'stripline':'Stripline','general-broadside-stripline':'Broadside stripline','broadside-pair-over-core':'Broadside over core'
}
export function check(ok,msg){if(!ok) throw Error(msg)}
export function newId(){
  if(crypto.randomUUID)return crypto.randomUUID()
  // Plain HTTP on a LAN does not expose randomUUID.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')
}
export function range(o){
  check(Number.isFinite(o.minimumM)&&o.minimumM>0&&Number.isFinite(o.maximumM)&&o.maximumM>o.minimumM,'Enter positive, increasing bounds')
  if('count' in o)check(Number.isInteger(o.count)&&o.count>=2&&o.count<=128,'Enter 2–128 sweep points')
}
export function recipe(id){
  const r=recipes.find(r=>r.id===id)
  check(r,'Unknown geometry recipe')
  return r
}
export const sheet=(id,er=4.1)=>({id,thicknessM:100e-6,relativePermittivity:er,type:'custom'})
const down='base-below-top',up='base-above-top'
const estimateModel='sierra-guideline-linear-v1'
export function configuration(id='G004'){
  const r=recipe(id), pair=r.signalConductors===2, broad=r.coupling==='broadside', inv=r.structure.startsWith('inverted')
  const layers=(n,k)=>Array.from({length:n},(_,i)=>sheet(k+(i+1),4.1-i*.2))
  const above=layers(r.minimumUpperLayers,'A'),below=layers(r.minimumLowerLayers,'B')
  return {
    id:newId(),name:structures[r.structure],recipeId:id,preset:'project-recipe',
    signalMode:pair?'differential':'single',
    traces:(pair?['P','N']:['SIGNAL']).map((net,i)=>({
      net,id:net,widthBaseM:185e-6,thicknessM:35e-6,faceOrientation:inv||(id==='G034'&&!i)?up:down,
      taper:{mode:'estimated',basis:'assume-finished-thickness-as-starting',estimateModel,startingCopperThicknessM:null,customDeltaWidthM:null,resolvedDeltaWidthM:25.4*1e-6}
    })), tracesLinked:true,pairGapAtBaseM:160e-6,lateralOffsetM:0,
    references:{lowerPlane:r.backingReferencePlane&&!inv,upperPlane:broad||inv||r.structure==='stripline',coplanarGrounds:r.coplanarGrounds,referenceNet:'GND'},
    dielectrics:{above,below,listOrder:'from-relevant-trace-face-outward',traceBandFill:(inv?below:above)[0]?.id??'air-except-mask-and-copper'},
    between:broad?[{...sheet('I1',3.8),thicknessM:120e-6,type:id==='G034'?'core':'custom'}]:[],
    coating:r.solderMask?{model:'uniform-conformal-v1',thicknessM:15e-6,relativePermittivity:3.3}:null,
    clearanceLeftM:150e-6,clearanceRightM:150e-6,clearancesLinked:true,groundWidthM:400e-6,
    displayLengthUnit:'um',targetOhm:pair?100:50,allowedPercent:10,routingGridM:5e-6,
    synthesis:{parameter:'width',minimumM:50e-6,maximumM:600e-6},
    sweep:{parameter:'width',minimumM:100e-6,maximumM:500e-6,count:9},
    tolerances:{method:'one-at-a-time',variables:[]}
  }
}
export function matchLayers(c){
  const r=recipe(c.recipeId),{above,below}=c.dielectrics
  c.dielectrics.traceBandFill=(r.structure.startsWith('inverted')?below:above)[0]?.id??'air-except-mask-and-copper'
  if(!c.between.length) c.recipeId=recipes.find(t=>t.category===r.category&&t.structure===r.structure&&
    t.minimumLowerLayers===Math.min(below.length,2)&&t.minimumUpperLayers===Math.min(above.length,2)).id
}
export function changeRecipe(old,id){
  const c=configuration(id), prev=recipe(old.recipeId), r=recipe(id)
  for(const key of ['id','displayLengthUnit','allowedPercent','routingGridM','pairGapAtBaseM','lateralOffsetM','tracesLinked','clearanceLeftM','clearanceRightM','clearancesLinked','groundWidthM','sweep','synthesis','tolerances']){
    if(old[key]!=null)c[key]=structuredClone(old[key])
  }
  if(old.name!==structures[prev.structure])c.name=old.name
  if(old.targetOhm!==(prev.signalConductors===1?50:100)||r.signalConductors===prev.signalConductors)c.targetOhm=old.targetOhm
  for(const [i,t] of c.traces.entries()){
    const source=old.traces[i]??(old.tracesLinked?old.traces[0]:null)
    if(source) {
      for(const k of ['thicknessM','widthBaseM','taper'])t[k]=structuredClone(source[k])
      if(r.structure===prev.structure)t.faceOrientation=source.faceOrientation
    }
  }
  for(const side of ['above','below']){
    if(!c.dielectrics[side].length)continue
    const previous=old.dielectrics[side]
    c.dielectrics[side]=previous.length?structuredClone(previous):old.dielectrics.below.map(l=>({...structuredClone(l),id:newId()}))
  }
  if(c.between.length&&old.between.length)c.between=structuredClone(old.between)
  if(c.coating&&old.coating)c.coating=structuredClone(old.coating)
  matchLayers(c)
  const valid=parameters(c)
  if(!valid[c.sweep.parameter])c.sweep=configuration(id).sweep
  if(!valid[c.synthesis.parameter])c.synthesis.parameter='width'
  c.tolerances.variables=c.tolerances.variables.filter(v=>valid[v.parameter])
  return c
}
export function delta(t){
  const a=t.taper
  if(a.mode==='custom'){
    check(Number.isFinite(a.customDeltaWidthM),'Enter a custom width reduction')
    return a.customDeltaWidthM
  }
  check(a.mode==='estimated'&&a.estimateModel===estimateModel,'Unsupported taper model')
  const f=(a.basis==='explicit-starting-foil'?a.startingCopperThicknessM:t.thicknessM)*1e6
  check(f>=9-1e-9&&f<=140+1e-9,'Estimated taper requires 9–140 µm foil. Choose custom ΔW for other thicknesses.')
  let x=9,y=12.7
  for(const [u,v] of [[17.5,12.7],[35,25.4],[70,76.2],[105,152.4],[140,177.8]]){
    if(f<=u+1e-9)return (y+(v-y)*(f-x)/(u-x))*1e-6
    x=u;y=v
  }
}
export function edges(m,y){
  const w=m.w0+(m.w1-m.w0)*(y-m.lo)/(m.hi-m.lo)
  return [m.x-w/2,m.x+w/2]
}
export function geometry(c){
  const r=recipe(c.recipeId),{above,below}=c.dielectrics,mid=c.between,ref=c.references
  const inv=r.structure.startsWith('inverted'),broad=r.coupling==='broadside',pair=r.signalConductors===2
  function len(v){check(Number.isFinite(v)&&v>0,'Dimensions must be positive');return v*1e6}
  function dk(l){check(Number.isFinite(l.relativePermittivity)&&l.relativePermittivity>=1,'Dk must be at least 1');return l.relativePermittivity}
  check(!c.physics||c.physics==='lossless-quasi-tem','Only lossless quasi-TEM is supported')
  check(c.traces.length===r.signalConductors&&new Set([...c.traces.map(t=>t.net),ref.referenceNet]).size===r.signalConductors+1,'Check signal and reference nets')
  check(ref.lowerPlane===(r.backingReferencePlane&&!inv)&&ref.upperPlane===(broad||inv||r.structure==='stripline')&&ref.coplanarGrounds===r.coplanarGrounds,'Check reference planes')
  check(above.length>=r.minimumUpperLayers&&below.length>=r.minimumLowerLayers&&!!above.length===!!r.minimumUpperLayers&&!!mid.length===broad,'Check the dielectric stack')
  check(c.dielectrics.listOrder==='from-relevant-trace-face-outward'&&
    (broad||c.dielectrics.traceBandFill===((inv?below:above)[0]?.id??'air-except-mask-and-copper')),'Check layer order and trace fill')
  const ts=c.traces.map(t=>len(t.thicknessM)),thick=Math.max(...ts)
  const top=broad?ts[0]+mid.reduce((a,l)=>a+len(l.thicknessM),0)+ts[1]:thick
  const gap=pair&&!broad?len(c.pairGapAtBaseM):0
  if(broad)check(Number.isFinite(c.lateralOffsetM),'Enter a lateral offset')
  function copper(t,x,lo,h,w,net,pin){
    const opp=w-delta(t)*1e6
    check(opp>0,pin?'Width W must exceed the taper reduction ΔW':'Ground width must exceed the adjacent trace taper ΔW')
    check([down,up].includes(t.faceOrientation),'Unknown base orientation')
    return {x,lo,hi:lo+h,w,opp,w0:t.faceOrientation===down?w:opp,w1:t.faceOrientation===down?opp:w,net,pin}
  }
  const metals=c.traces.map((t,i)=>{
    const w=len(t.widthBaseM)
    const x=broad?i*c.lateralOffsetM*1e6:pair?(i?1:-1)*(gap+w)/2:0
    const lo=inv||(broad&&i)?top-ts[i]:0
    return copper(t,x,lo,ts[i],w,t.net,i+1)
  })
  if(r.coplanarGrounds){
    const w=len(c.groundWidthM),h=c.groundThicknessM==null?thick:len(c.groundThicknessM)
    check(h<=top,'Ground copper exceeds trace height')
    const left=metals[0].x-metals[0].w/2-len(c.clearanceLeftM)-w/2
    const right=metals.at(-1).x+metals.at(-1).w/2+len(c.clearanceRightM)+w/2
    // Keep base clearances fixed. Each ground follows the adjacent trace, even for unlinked pairs.
    const lo=inv?top-h:0
    metals.push(copper(c.traces[0],left,lo,h,w,ref.referenceNet,0),
                copper(c.traces.at(-1),right,lo,h,w,ref.referenceNet,0))
  }
  for(const a of metals)for(const b of metals)if(a!==b&&Math.max(a.lo,b.lo)<=Math.min(a.hi,b.hi)){
    for(const y of [Math.max(a.lo,b.lo),Math.min(a.hi,b.hi)])
      check(a.x<b.x?edges(a,y)[1]<edges(b,y)[0]:edges(b,y)[1]<edges(a,y)[0],'Copper overlaps. Check gap, taper and clearances.')
  }
  const layers=[]
  function stack(arr,y,dir,prefix){
    for(const [i,l] of arr.entries()){
      const end=y+dir*len(l.thicknessM)
      layers.push({lo:Math.min(y,end),hi:Math.max(y,end),er:dk(l),name:prefix+(i+1)})
      y=end
    }
    return y
  }
  const bottom=stack(below,0,-1,'B'),upper=stack(above,top,1,'A')
  if(broad){
    layers.push({lo:0,hi:ts[0],er:dk(mid[0])})
    layers.push({lo:stack(mid,ts[0],1,'I'),hi:top,er:dk(above[0])})
  }else if(above.length)layers.push({lo:0,hi:top,er:dk((inv?below:above)[0])})
  check(!!c.coating===r.solderMask&&(!c.coating||c.coating.model==='uniform-conformal-v1'),'Unsupported coating')
  const mask=c.coating?len(c.coating.thicknessM):0
  const min=Math.min(...metals.map(m=>m.x-Math.max(m.w0,m.w1)/2))
  const max=Math.max(...metals.map(m=>m.x+Math.max(m.w0,m.w1)/2))
  const span=Math.max(-bottom,upper,mask,...metals.filter(m=>m.pin).map(m=>m.w),gap/2)
  check(Number.isFinite(span)&&Number.isFinite(max-min)&&span>0,'Dimensions outside calculation range')
  return {metals,layers,top,bottom,upper,min,max,span,mask,maskEr:mask?dk(c.coating):1,ref,n:r.signalConductors,natural:!r.backingReferencePlane}
}
export function parameters(c){
  const out={width:'Trace width',thickness:'Copper thickness',delta:'Taper ΔW'}
  if(c.traces.length===2&&!c.between.length)out.gap='Pair gap'
  if(c.coating){out.mask='Mask thickness';out['coating.relativePermittivity']='Mask Dk'}
  if(c.references.coplanarGrounds)out.clearance='Ground clearance'
  for(const [key,prefix] of [['dielectrics.below','B'],['dielectrics.above','A'],['between','I']]){
    read(c,key).forEach((_,i)=>{
      out[key+'.'+i+'.thicknessM']=prefix+(i+1)+' height'
      out[key+'.'+i+'.relativePermittivity']=prefix+(i+1)+' Dk'
    })
  }
  return out
}
export const read=(c,path)=>path.split('.').reduce((o,k)=>o[k],c)
export function edit(c,path,value){
  const keys=path.split('.'),key=keys.pop()
  const o=keys.reduce((o,k)=>o[k],c)
  o[key]=value
  if(path==='clearanceLeftM'&&c.clearancesLinked)c.clearanceRightM=value
  if(path.startsWith('traces.0.')&&c.tracesLinked&&c.traces.length===2){
    const a=c.traces[0],b=c.traces[1]
    for(const k of ['widthBaseM','thicknessM','taper'])b[k]=structuredClone(a[k])
    if(!c.between.length)b.faceOrientation=a.faceOrientation
  }
}
const paths={width:'traces.0.widthBaseM',thickness:'traces.0.thicknessM',gap:'pairGapAtBaseM',clearance:'clearanceLeftM',mask:'coating.thicknessM',delta:'traces.0.taper.customDeltaWidthM'}
export function parameter(c,k){
  check(Object.hasOwn(parameters(c),k),'Unavailable parameter')
  return k==='delta'?delta(c.traces[0]):read(c,paths[k]??k)
}
export function vary(c,k,v){
  parameter(c,k)
  const copy=structuredClone(c)
  if(k==='delta')copy.traces[0].taper.mode='custom'
  edit(copy,paths[k]??k,v)
  return copy
}

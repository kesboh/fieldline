import {geometry} from './model.js'
import {calculate,sweep,gridOptions,tolerances} from './workflows.js'

const cache=new Map()
function run(c){
  const key=JSON.stringify(geometry(c))
  if(!cache.has(key)){
    cache.set(key,calculate(c))
    if(cache.size>300)cache.delete(cache.keys().next().value)
  }
  return cache.get(key)
}
self.onmessage=({data:{kind,c,cases}})=>{
  try{
    const progress=(rows,total)=>self.postMessage({rows,total})
    if(kind==='nominal'){
      const result=calculate(c,true)
      cache.set(JSON.stringify(geometry(c)),{...result,plot:undefined})
      self.postMessage({result})
    }else if(kind==='grid'){
      self.postMessage(gridOptions(c,run,rows=>self.postMessage({count:rows.length})))
    }else if(kind==='compare'){
      const rows=[]
      for(const item of cases){
        const row={name:item.name,target:item.targetOhm}
        try{row.z=run(item).z}catch(e){row.error=e.message}
        rows.push(row);progress(rows,cases.length)
      }
      self.postMessage({result:rows})
    }else self.postMessage({result:({sweep,tolerances})[kind](c,run,progress)})
  }catch(e){self.postMessage({error:e.message})}
}

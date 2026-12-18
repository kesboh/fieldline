const targetInput=$('#target'),targetPanel=$('.target')
let mode='width',candidate=null,trialWorker=null
const band=()=>c.targetOhm*c.allowedPercent/100
const sweepRanges=new Map()
const signed=(x,n=2)=>(x>0?'+':'')+x.toFixed(n)
const inside=z=>Math.abs(z-c.targetOhm)<=band()+1e-9
const pretty=x=>fmt(x/factor(),6)+' '+unit()
function resetStudy(){
  for(const [id,x] of [['step',c.routingGridM],['lo',c.synthesis.minimumM],['hi',c.synthesis.maximumM]]){
    $('#'+id).value=display(x,c)
    $('#'+id).nextElementSibling.textContent=unit()
  }
  $('#percent').value=fmt(c.allowedPercent,10)
  targetPanel.querySelectorAll('input').forEach(el=>el.removeAttribute('aria-invalid'))
  mode=c.synthesis.parameter
  $('#unknown').hidden=!parameters(c).gap
  if($('#unknown').hidden)mode='width'
  $('#byWidth').textContent=c.tracesLinked?'Trace width':'First width'
  $('#bounds').title='Search bounds in '+unit()
}
function highlightDimension(){
  const focused=document.activeElement.dataset.num
  all('#section [data-focus]').forEach(n=>n.classList.toggle('lit',n.dataset.focus===focused))
}
editor.addEventListener('focusin',highlightDimension)
editor.addEventListener('focusout',()=>requestAnimationFrame(highlightDimension))
function updateStudy(){
  const q=result
  if(tab==='properties')showProperties()
  $('#byWidth').setAttribute('aria-pressed',mode==='width')
  $('#byGap').setAttribute('aria-pressed',mode==='gap')
  $('#rangeNote').innerHTML='<span>Target band</span><b>'+fmt(c.targetOhm-band(),5)+' – '+fmt(c.targetOhm+band(),5)+' Ω</b>'
  const find=$('#find')
  find.disabled=!q||!!targetPanel.querySelector('[aria-invalid=true]')
  find.innerHTML=trialWorker?'Cancel search':svg('scan')+'Find '+(mode==='width'?'width':'gap')+' for '+fmt(c.targetOhm)+' Ω'
  find.hidden=!!candidate
  if(q)$('#ohms').innerHTML=q.z.toFixed(2)+' <span>Ω</span>'
  $('#ohms').title=q?q.z.toFixed(4)+' Ω':''
  if(targetPanel.querySelector('#target[aria-invalid=true],#percent[aria-invalid=true]')){
    $('#rangeNote').textContent='Enter a positive target and a band below 100%.'
    $('#difference').textContent='Check target and allowed deviation'
    $('#difference').className='outside'
    return
  }
  if(!q)return
  const d=q.z-c.targetOhm
  $('#difference').className=inside(q.z)?'within':'outside'
  $('#difference').innerHTML='<i></i>'+(inside(q.z)?'Inside band':d>0?'Above band':'Below band')+'<b>'+signed(d)+' Ω · '+signed(100*d/c.targetOhm,1)+'%</b>'
  $('#difference').title='Nominal difference from the target center'

}
function clearTrial(){
  if(trialWorker){
    trialWorker.onmessage=trialWorker.onerror=null
    trialWorker.terminate();trialWorker=null
  }
  candidate=null
  $('#trial').hidden=true
  $('#trial').innerHTML=''
  updateStudy()
}
function validateTarget(){
  let ok=true
  for(const [el,max] of [[targetInput,Infinity],[$('#percent'),100]]){
    try{const x=parseNumber(el.value);check(x>0&&x<max);el.removeAttribute('aria-invalid')}
    catch{el.setAttribute('aria-invalid',true);ok=false}
  }
  return ok
}
function recordEdit(el){
  if(!el.dataset.edited){checkpoint();syncHistory();el.dataset.edited='yes'}
}
function changeTarget(event){
  clearTrial()
  if(!validateTarget()){updateStudy();drawBatch();return}
  const t=parseNumber(targetInput.value)
  const percent=parseNumber($('#percent').value)
  if(c.targetOhm!==t||c.allowedPercent!==percent){
    recordEdit(event.target)
    c.allowedPercent=percent
    c.targetOhm=t
    if(tab==='compare'&&result){stop();rows=[];message('Ready')}
    persist()
  }
  updateStudy();drawBatch()
}
targetInput.addEventListener('input',changeTarget)
$('#percent').oninput=changeTarget
$('#bounds').onclick=()=>{$('#limits').hidden=!$('#limits').hidden}
for(const id of ['step','lo','hi'])$('#'+id).oninput=e=>{
  clearTrial()
  try{
    const x=parseNumber(e.target.value)*factor()
    check(x>0&&Number.isFinite(x))
    recordEdit(e.target)
    if(id==='step')c.routingGridM=x
    else c.synthesis[id==='lo'?'minimumM':'maximumM']=x
    e.target.removeAttribute('aria-invalid')
    persist()
  }catch{e.target.setAttribute('aria-invalid',true)}
  updateStudy();drawBatch()
}
function followDimension(){
  if(c.sweep.parameter===mode)return
  sweepRanges.set(c.id+':'+c.sweep.parameter,c.sweep)
  const current=parameter(c,mode)
  c.sweep=sweepRanges.get(c.id+':'+mode)??{
    parameter:mode,minimumM:current*.25,maximumM:current*1.75,count:9
  }
  if(tab==='sweep'){
    rows=[]
    if(result){tableMode=false;launch('sweep')}
  }
}
for(const k of ['width','gap'])$('#'+(k==='width'?'byWidth':'byGap')).onclick=()=>{
  if(mode===k||!g)return
  checkpoint();syncHistory()
  mode=k;c.synthesis.parameter=k
  clearTrial();followDimension();persist();drawBatch()
}
function trialText(str){
  $('#trial').hidden=false;$('#trial').textContent=str
}
function runTrial(){
  if(trialWorker){clearTrial();drawBatch();return}
  try{
    check(result&&validateTarget(),'Check the target and nominal geometry.')
    const o=c.synthesis
    range(o)
    if(tab==='sweep'){followDimension();persist()}
    const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}))
    trialWorker=new Worker(url);URL.revokeObjectURL(url)
    updateStudy();trialText('Searching within the selected limits…')
    trialWorker.onmessage=({data})=>{
      if(data.count){trialText('Evaluating '+(mode==='width'?'width':'gap')+' · '+data.count+' samples');return}
      clearTrial()
      if(data.error){trialText(data.error);$('#limits').hidden=false;return}
      const best=data.options.filter(x=>x.z).sort((a,b)=>Math.abs(a.z-c.targetOhm)-Math.abs(b.z-c.targetOhm))[0]
      candidate={...data,selected:best}
      showTrial()
    }
    trialWorker.onerror=()=>{clearTrial();trialText('Search failed. Check geometry and try again.')}
    trialWorker.postMessage({kind:'grid',c})
  }catch(e){trialText(e.message);$('#limits').hidden=false}
}
$('#find').onclick=runTrial
function showTrial(){
  const {options,selected,ideal}=candidate
  updateStudy()
  $('#trial').hidden=false
  $('#trial').innerHTML='<h3>Grid options<button id="dismiss" class="mini">Dismiss</button></h3>'+
    '<p>Continuous solution ≈ '+fmt(ideal.value/factor(),5)+' '+unit()+'</p>'+
    '<div class="choices">'+options.map((r,i)=>'<button data-choice-index="'+i+'" '+(r.z?'':'disabled')+' aria-pressed="'+(selected===r)+'"><span>'+pretty(r.value)+'</span><b>'+(r.z?r.z.toFixed(2)+' Ω':'Invalid')+'</b><span>'+(r.z?signed(r.z-c.targetOhm)+' Ω':'—')+'</span></button>').join('')+'</div>'+
    '<button id="accept" class="button primary">Apply '+(mode==='width'?'width':'gap')+' · '+pretty(selected.value)+'</button>'+
    '<small>'+(inside(selected.z)?'Nominal inside band':'Nominal outside band')+' · '+signed(selected.z-result.z)+' Ω vs current</small>'
  $('#dismiss').onclick=()=>{clearTrial();drawBatch()}
  $('#accept').onclick=()=>{
    change(()=>{c=vary(c,mode,selected.value)})
  }
  all('[data-choice-index]').forEach(el=>el.onclick=()=>{candidate.selected=options[+el.dataset.choiceIndex];showTrial()})
  drawBatch()
}
function showProperties(){
  $('#batchHead').replaceChildren()
  if(!result){
    batch.innerHTML='<div class="empty">'+esc($('#difference').textContent)+'</div>'
    return
  }
  const pair=c.traces.length>1,alt=candidate?.selected
  const dim=mode==='gap'?'Pair gap':pair&&!c.tracesLinked?'First trace width':'Trace width'
  const metrics=[
    [dim,q=>pretty(q.value??parameter(c,mode))],
    [pair?'Differential impedance':'Impedance',q=>q.z.toFixed(2)+' Ω'],
    ['Deviation from target',q=>signed(q.z-c.targetOhm)+' Ω'],
    ...(pair?[
      ['Common impedance',q=>q.common.toFixed(2)+' Ω'],
      ...(result.odd&&(!alt||alt.odd)?[
        ['Odd impedance',q=>q.odd.toFixed(2)+' Ω'],
        ['Even impedance',q=>q.even.toFixed(2)+' Ω'],
        ['Odd / even delay',q=>fmt(q.oddDelay*1e9,4)+' / '+fmt(q.evenDelay*1e9,4)+' ps/mm'],
        ['Coupling',q=>fmt(q.coupling,5)]
      ]:[
        ['Cross term',q=>q.cross.toFixed(2)+' Ω'],
        ['Fast / slow delay',q=>fmt(q.fast*1e9,4)+' / '+fmt(q.slow*1e9,4)+' ps/mm']
      ])
    ]:[
      ['Effective Dk',q=>fmt(q.effective,5)],
      ['Propagation delay',q=>fmt(q.delay*1e9,5)+' ps/mm'],
      ['Capacitance',q=>fmt(q.C[0][0]*1e12,5)+' pF/m'],
      ['Inductance',q=>fmt(q.L[0][0]*1e9,5)+' nH/m']
    ])
  ]
  const heading=alt?'<th>Proposed</th>':''
  batch.innerHTML='<table class="properties"><thead><tr><th>Property</th><th>Current</th>'+heading+'</tr></thead><tbody>'+
    metrics.map(([label,format],i)=>{
      const cell=q=>'<td class="'+(i===2?(inside(q.z)?'within':'outside'):'')+'">'+esc(format(q))+'</td>'
      return '<tr><th>'+label+'</th>'+cell(result)+(alt?cell(alt):'')+'</tr>'
    }).join('')+'</tbody></table>'
}

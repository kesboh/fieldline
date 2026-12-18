const $=s=>document.querySelector(s)
const all=s=>[...document.querySelectorAll(s)]
const dialog=$('dialog'),editor=$('#editor'),section=$('#section'),batch=$('#batch')
const storage='trace-impedance/v1'
const view={potential:false,dimensions:true}
let c=configuration(),saved=[],result=null,g=null,tab='properties',rows=[],job=null,worker=null,timer
let undo=[],redo=[],draft,tableMode=false
try{
  const state=JSON.parse(localStorage.getItem(storage))
  if(state){saved=state.saved.map(prepare);c=prepare(state.current)}
}catch{}
const factor=()=>units[c.displayLengthUnit]
const unit=()=>unitName(c)
const dkKey=k=>k.endsWith('relativePermittivity')
const inputFactor=k=>dkKey(k)?1:factor()
const measurement=k=>dkKey(k)?'Dk':unit()
const icon=(action,name,label)=>`<button class="icon" data-action="${action}" title="${label}" aria-label="${label}">${svg(name)}</button>`
const mini=(action,label)=>`<button class="mini" data-action="${action}">${label}</button>`
const btn=(action,label,primary=false)=>`<button class="button ${primary?'primary':'secondary'}" data-action="${action}">${label}</button>`
const options=(items,value)=>Object.entries(items).map(([k,v])=>`<option value="${esc(k)}" ${k===String(value)?'selected':''}>${esc(v)}</option>`).join('')
const select=(label,key,items,value)=>`<label>${label}<select data-choice="${key}">${options(items,value)}</select></label>`
const toggle=(label,key)=>`<label><input type="checkbox" data-choice="${key}" ${c[key]?'checked':''}>${label}</label>`
const group=(heading,body,extra="")=>`<section class="group${extra}">${heading?'<h3>'+heading+'</h3>':''}${body}</section>`
const metric=(label,value)=>`<div class="metric"><span>${label}</span><b>${value}</b></div>`
const field=(label,path,aria=label)=>`<label>${label}<span class="field"><input aria-label="${esc(aria)}" data-num="${path}" inputmode="decimal" value="${display(read(c,path),c,path)}">${dkKey(path)?'':'<small>'+unit()+'</small>'}</span></label>`
function message(msg,state=''){
  $('#status').textContent=msg;$('#status').title=msg
  $('.statusbar i').className=state
  $('#cancel').hidden=state!=='busy'
}
function persist(){
  try{localStorage.setItem(storage,JSON.stringify({current:prepare(c),saved}));return true}
  catch{return false}
}
function checkpoint(){undo.push(structuredClone(c));if(undo.length>100)undo.shift();redo=[]}
function syncHistory(){
  $('[data-action=undo]').disabled=!undo.length
  $('[data-action=redo]').disabled=!redo.length
}
function change(fn){
  checkpoint()
  fn()
  render()
}
function traceEditor(t,i){
  const path='traces.'+i+'.',a=t.taper
  const type=a.mode==='custom'?'custom':a.basis==='explicit-starting-foil'?'foil':'estimated'
  const hide=i===1&&c.tracesLinked
  const face=select('Base face',path+'faceOrientation',{'base-below-top':'Bottom','base-above-top':'Top'},t.faceOrientation)
  if(hide)return c.between.length?group('Upper trace',face):''
  const label=c.traces.length===1?'Signal trace':c.tracesLinked?'Trace pair':'Trace '+esc(t.net)
  return group(swatch(copper,label),
    (i===0&&c.traces.length===2?toggle('Link trace dimensions','tracesLinked'):'')+
    '<div class="pairInputs">'+field('Base width · W',path+'widthBaseM')+field('Thickness · T',path+'thicknessM')+'</div>'+
    select('Taper',path+'taper',{estimated:'Estimated',foil:'Starting foil',custom:'Custom ΔW'},type)+
    (type==='custom'?field('Reduction · ΔW',path+'taper.customDeltaWidthM'):type==='foil'?field('Starting foil',path+'taper.startingCopperThicknessM'):'')+
    '<div class="note" id="taper'+i+'"></div>'+
    (c.dielectrics.above.length?face:'')+
    (i===0&&c.traces.length===2?(c.between.length?field('Lateral offset','lateralOffsetM'):field('Pair gap · S','pairGapAtBaseM')):''))
}
function stackEditor(side,title,pre){
  const path=side==='between'?side:'dielectrics.'+side,stack=read(c,path)
  if(!stack.length)return ''
  // The cross-section draws the lower, upper and intermediate stacks in that order.
  const offset=side==='below'?0:c.dielectrics.below.length+(side==='between'?c.dielectrics.above.length:0)
  const columns='<div class="colLabels"><span>ID</span><span>Height</span><span>Dk</span></div>'
  return group(title+mini('add:'+side,'+ Layer'),columns+stack.map((_,i)=>{
    const key=path+'.'+i+'.'
    const color=layerColor(offset+i)
    return `<div class="sheet"><div class="row">${swatch(color,'<strong>'+pre+(i+1)+'</strong>')}
      ${field('',key+'thicknessM',pre+(i+1)+' height ('+unit()+')')}${field('',key+'relativePermittivity',pre+(i+1)+' Dk')}
      <div class="sheetOps">${i?'<button class="mini" title="Move toward trace" data-action="up:'+side+':'+i+'">↑</button>':''}${stack.length>1?icon('remove:'+side+':'+i,'close','Remove layer'):''}</div>
    </div></div>`
  }).join(''),' stack')
}
function editorHTML(){
  const r=recipe(c.recipeId),pair=r.signalConductors===2,broad=r.coupling==='broadside'
  const types=Object.fromEntries(Object.entries(structures).filter(([k])=>pair||!k.includes('broadside')))
  const cp={plane:'Plane only',cp:'Plane + grounds'}
  if(recipes.some(t=>t.structure===r.structure&&!t.backingReferencePlane))cp.free='Unbacked CPW'
  return group('',`<div class="segmented"><button data-action="single" aria-pressed="${!pair}">Single-ended</button><button data-action="pair" aria-pressed="${pair}">Differential</button></div>
  <select class="structure" aria-label="Structure" data-choice="structure">${options(types,r.structure)}</select>`+
    (broad?'':select('Reference','ref',cp,!r.backingReferencePlane?'free':r.coplanarGrounds?'cp':'plane')))+
    c.traces.map(traceEditor).join('')+
    (r.coplanarGrounds?group('Coplanar grounds',toggle('Link clearances','clearancesLinked')+field(c.clearancesLinked?'Clearance':'Left clearance','clearanceLeftM')+(!c.clearancesLinked?field('Right clearance','clearanceRightM'):'')+field('Ground base width','groundWidthM')+(c.groundThicknessM!=null?field('Ground height','groundThicknessM'):'')+
      '<div class="note">Each ground follows the adjacent trace taper.</div>'):'')+
    (c.coating?group(swatch(maskColor,'Solder mask'),'<div class="pairInputs">'+field('Thickness · M','coating.thicknessM')+field('Dk','coating.relativePermittivity')+'</div>'):'')+
    stackEditor('above','Upper dielectric','A')+stackEditor('between','Between traces','I')+stackEditor('below','Lower dielectric','B')
}
function switchType(mode,structure,ref){
  const r=recipe(c.recipeId)
  let n=mode?mode==='single'?1:2:r.signalConductors
  structure??=r.structure
  if(n===1&&structure.includes('broadside'))structure='stripline'
  const cp=ref?ref!=='plane':r.coplanarGrounds,back=ref?ref!=='free':r.backingReferencePlane
  const available=recipes.filter(t=>t.structure===structure&&t.signalConductors===n)
  const next=available.find(t=>t.coplanarGrounds===cp&&t.backingReferencePlane===back)??available.find(t=>t.coplanarGrounds===cp)??available[0]
  if(next.structure!==r.structure||next.category!==r.category)change(()=>{c=changeRecipe(c,next.id)})
}
function render(){
  resetStudy()
  $('#unit').value=c.displayLengthUnit
  $('#case').textContent=c.name;$('#recipe').textContent=c.recipeId
  $('#target').value=fmt(c.targetOhm,10)
  editor.innerHTML=editorHTML()
  syncHistory();refresh()
}
function draw(){
  requestAnimationFrame(highlightDimension)
  if(!g)return
  section.innerHTML=drawing(c,g,result?.plot,section.clientWidth,section.clientHeight,view)
  $('#legend').innerHTML=legend(g)
}
function renderResult(error){
  const q=result,pair=c.traces.length>1
  $('#quantity').textContent=pair?(q&&!q.odd?'Differential port · Zdd':'Differential impedance'):'Single-ended impedance'
  if(!q){
    $('#ohms').textContent='—'
    $('#difference').className=''
    $('#difference').textContent=error??'Solving…'
  }
  $('[data-action=copy]').disabled=!q
  updateStudy()
  if(!q){$('#metrics').innerHTML='';return}
  const ohm=x=>x.toFixed(3)+' Ω',delay=x=>fmt(x*1e9,5)+' ps/mm'
  const info=pair?
    metric('Common port',ohm(q.common))+(q.odd?metric('Odd mode',ohm(q.odd))+metric('Even mode',ohm(q.even))+metric('Coupling',fmt(q.coupling,5))+metric('Odd delay',delay(q.oddDelay))+metric('Even delay',delay(q.evenDelay)):
      metric('Cross term',ohm(q.cross))+metric('Fast delay',delay(q.fast))+metric('Slow delay',delay(q.slow))+'<p>Asymmetric pair with coupled modes.</p>'):
    metric('Effective Dk',fmt(q.effective,5))+metric('Propagation delay',delay(q.delay))+metric('Capacitance',fmt(q.C[0][0]*1e12,5)+' pF/m')+metric('Inductance',fmt(q.L[0][0]*1e9,5)+' nH/m')
  const matrices=['Z','C','V','L'].map((k,i)=>'<p>'+['Impedance · Ω','Capacitance · pF/m','Vacuum capacitance · pF/m','Inductance · nH/m'][i]+'</p><table>'+q[k].map(row=>'<tr>'+row.map(v=>'<td>'+fmt(v*[1,1e12,1e12,1e9][i],6)+'</td>').join('')+'</tr>').join('')+'</table>').join('')
  $('#metrics').innerHTML='<div hidden>'+info+'</div>'+
    '<details class="group"><summary>Electrical matrices</summary>'+matrices+'</details>'+
    '<details class="group solver"><summary>Solver details</summary>'+metric('Fine mesh',q.nodes.toLocaleString('en-US')+' nodes')+metric('Grid change',(100*q.change).toFixed(2)+'%')+metric('Solve time',Math.round(q.elapsed)+' ms')+'<p>Two-grid FEM estimate. '+mini('help','Model limits')+'</p></details>'
}
function stop(){
  clearTimeout(timer)
  if(worker&&job){worker.onmessage=null;worker.onerror=null;worker.terminate();worker=null}
  job=null
}
function refresh(){
  stop();result=null;g=null;rows=[]
  clearTrial()
  $('#legend').innerHTML=''
  all('[id^=taper]').forEach(el=>el.textContent='')
  try{
    check(!$('#editor input[aria-invalid=true]'),'Complete the highlighted input')
    check(Number.isFinite(c.targetOhm)&&c.targetOhm>0,'Target must be positive')
    g=geometry(c)
    c.traces.forEach((t,i)=>{
      const el=$('#taper'+i)
      if(el)el.innerHTML='<span>ΔW '+display(delta(t),c)+' '+unit()+'</span><span>W₁ '+display(t.widthBaseM-delta(t),c)+' '+unit()+'</span>'
    })
  }catch(e){
    section.innerHTML='<div class="empty">'+esc(e.message)+'</div>'
    renderResult(e.message);drawBatch();message(e.message,'bad');return
  }
  syncHistory();persist();draw();renderResult();drawBatch()
  message('Solving cross-section…','busy')
  timer=setTimeout(()=>launch('nominal'),160)
}
function launch(kind){
  stop()
  const cases=[{...c,name:c.name+' (current)'},...saved]
  if(kind!=='nominal')rows=[]
  if(!worker){
    const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}))
    worker=new Worker(url)
    URL.revokeObjectURL(url)
  }
  job=kind
  drawBatch()
  const label={nominal:'Solving cross-section',sweep:'Sweeping',compare:'Comparing cases',tolerances:'Sampling'}[kind]
  message(label+'…','busy')
  function failed(msg){
    stop()
    message(msg,'bad')
    if(kind==='nominal')renderResult(msg)
  }
  worker.onerror=e=>failed(e.message||'Worker failed to start')
  worker.onmessage=({data})=>{
    if(data.error)return failed(data.error)
    if(data.rows){
      message(label+' · '+data.rows.length+' / '+data.total,'busy')
      rows=data.rows;drawBatch()
      return
    }
    job=null
    if(kind==='nominal'){
      result=data.result;renderResult();draw()
      if(tab==='sweep'&&c.sweep.count<=16)return launch('sweep')
    }else{rows=data.result;drawBatch()}
    message('Ready · '+c.recipeId+' · '+structures[recipe(c.recipeId).structure])
  }
  worker.postMessage({kind,c,cases})
}
function batchData(){
  if(tab==='sweep')return [[parameters(c)[c.sweep.parameter]+' ('+measurement(c.sweep.parameter)+')','Impedance (Ω)','Status'],...rows.map(r=>[display(r.value,c,c.sweep.parameter),r.z?.toFixed(4)??'—',r.error??(r.current?'Current':'OK')])]
  if(tab==='compare')return [['Case','Target (Ω)','Impedance (Ω)','Δ (Ω)'],...rows.map(r=>[r.name,r.target,r.z?.toFixed(3)??'—',r.error??(r.z-r.target).toFixed(3)])]
  const keys=c.tolerances.variables.map(v=>v.parameter)
  return [[...keys.map(k=>parameters(c)[k]+' ('+measurement(k)+')'),'Z (Ω)'],...rows.map(r=>[...r.values.map((x,i)=>display(x,c,keys[i])),r.error??r.z.toFixed(3)])]
}
function drawBatch(){
  all('[data-tab]').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===tab))
  $('.analysis').classList.toggle('show-properties',tab==='properties')
  if(tab==='properties')return showProperties()
  let caption,action=mini('run',job===tab?'Stop':'Run')
  if(tab==='sweep'){
    const k=c.sweep.parameter
    caption='<button class="sweepLabel" data-action="settings">'+parameters(c)[k]+' ('+measurement(k)+') '+svg('down')+'</button>'+
      '<span class="bandKey">Target '+fmt(c.targetOhm)+' Ω ±'+c.allowedPercent+'%</span>'
    if(rows.length)action=mini('table',tableMode?'Plot':'Table')+action
  }else if(tab==='compare')caption='Current + '+saved.length+' saved'
  else{
    const zs=rows.filter(r=>r.z).map(r=>r.z)
    caption=zs.length?'Sampled '+fmt(Math.min(...zs),5)+' – '+fmt(Math.max(...zs),5)+' Ω':c.tolerances.variables.length+' variables'
  }
  const invalid=rows.filter(r=>r.error).length
  const variation=tab==='tolerances'&&rows.length&&job!==tab
  if(variation)caption='<span class="sweepLabel">'+rows.filter(r=>r.z&&inside(r.z)).length+' / '+rows.length+' in band</span>'+caption
  $('#batchHead').innerHTML=caption+(invalid?' · '+invalid+' failed':'')+action
  if(!rows.length){
    const note=tab==='tolerances'?'Set the variables and bounds to sample.':tab==='compare'?'Save cases to compare them with this design.':'Impedance across the selected range'
    batch.innerHTML='<div class="empty">'+(job===tab?'Calculating…':note+mini('settings',tab==='compare'?'Manage cases':'Settings'))+'</div>'
  }else if(tab==='sweep'&&!tableMode)batch.innerHTML=chart(rows,c,batch.clientWidth-16,batch.clientHeight-7,c.sweep.parameter===mode?candidate?.selected:null)
  else batch.innerHTML='<table>'+batchData().map((row,i)=>'<tr>'+row.map(v=>i?'<td>'+esc(v)+'</td>':'<th>'+esc(v)+'</th>').join('')+'</tr>').join('')+'</table>'
  if(variation)all('#batch tr').slice(1).forEach((tr,i)=>{
    if(rows[i]?.z)tr.lastElementChild.className=inside(rows[i].z)?'within':'outside'
  })
}
function modal(title,html){
  $('dialog h2').textContent=title
  $('#body').innerHTML=html
  $('#notice').textContent=''
  if(!dialog.open)dialog.showModal()
}
function report(error){
  if(dialog.open)$('#notice').textContent=error.message
  else message(error.message,'bad')
}
function numeric(id,label,value,suffix=''){
  return `<label>${label}<span class="field"><input inputmode="decimal" id="${id}" value="${value}"><small>${suffix}</small></span></label>`
}
function settings(kind){
  if(kind==='compare')return casesDialog()
  if(kind==='tolerances'){
    draft=structuredClone(c.tolerances)
    if(!draft.variables.length)appendVariable('width')
    return toleranceDialog()
  }
  const o=c.sweep,k=o.parameter
  const items=Object.fromEntries(Object.entries(parameters(c)).filter(([v])=>!dkKey(v)))
  modal('Parameter sweep',
    '<label>Parameter<select id="variable">'+options(items,k)+'</select></label>'+
    numeric('minimum','Minimum',display(o.minimumM,c),unit())+numeric('maximum','Maximum',display(o.maximumM,c),unit())+
    numeric('samples','Samples',o.count)+'<p>The current value is included as an extra point when needed.</p>'+
    '<div class="actions">'+btn('startSweep','Run sweep',true)+'</div>')
}
function appendVariable(k){
  const v=parameter(c,k),d=Math.abs(v)*.1||factor()
  draft.variables.push({parameter:k,minimum:Math.min(v-d,v*.9),maximum:v+d})
}
function toleranceDialog(){
  const params=parameters(c)
  const available=Object.fromEntries(Object.entries(params).filter(([k])=>!draft.variables.some(v=>v.parameter===k)))
  modal('Tolerance sampling','<label>Method<select id="method">'+options({'one-at-a-time':'One at a time',corners:'Corners'},draft.method)+'</select></label>'+
    draft.variables.map(({parameter:k,minimum,maximum},i)=>`<div class="var"><div class="row"><span>${params[k]} · ${measurement(k)}</span>${icon('drop:'+i,'close','Remove variable')}</div>
    <div class="row">${numeric('min'+i,'Min',display(minimum,c,k))}${numeric('max'+i,'Max',display(maximum,c,k))}</div></div>`).join('')+
    (Object.keys(available).length?'<div class="row"><select id="addVar" aria-label="New tolerance variable">'+options(available)+'</select>'+mini('addVar','+ Add variable')+'</div>':'')+
    '<p>Includes nominal. Corners allow up to eight variables. A sampled range cannot guarantee extrema or yield.</p><div class="actions">'+btn('startTol','Run sampling',true)+'</div>')
}
function readDraft(){
  draft.method=$('#method').value
  draft.variables.forEach((v,i)=>{
    v.minimum=parseNumber($('#min'+i).value)*inputFactor(v.parameter)
    v.maximum=parseNumber($('#max'+i).value)*inputFactor(v.parameter)
    check(v.minimum<=v.maximum,'Minimum must be at or below maximum')
  })
}
function casesDialog(){
  modal('Saved cases',saved.map((item,i)=>'<div class="row"><button class="link" data-action="load:'+i+'">'+esc(item.name)+'</button><small>'+item.recipeId+'</small>'+icon('delete:'+i,'close','Delete saved case')+'</div>').join('')+
    '<p>Saved cases stay in this browser or desktop profile. Export JSON to move them between devices.</p><div class="actions">'+btn('new','New case')+btn('open','Import JSON')+btn('save','Save copy',true)+'</div>')
}
function download(name,data,type){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type}));a.download='fieldline-'+name
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  dialog.close()
}
function csv(data){
  return data.map(row=>row.map(value=>{
    let s=String(value)
    if(/^[=+@-]/.test(s)&&!Number.isFinite(+s))s="'"+s
    return '"'+s.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')
}
function summaryRows(){
  check(result,'Wait for an impedance result')
  const out=[['Quantity','Value'],['Case',c.name],['Recipe',c.recipeId],['Target (Ω)',c.targetOhm],['Allowed deviation (%)',c.allowedPercent],['Routing grid ('+unit()+')',display(c.routingGridM,c)],[$('#quantity').textContent+' (Ω)',result.z]]
  for(const el of all('#editor [data-num]')){
    const key=el.dataset.num
    out.push([key.replace(/M$/,'')+(dkKey(key)?'':' ('+unit()+')'),read(c,key)/inputFactor(key)])
  }
  c.traces.forEach((t,i)=>{
    out.push(['Trace '+(i+1)+' opposite width ('+unit()+')',(t.widthBaseM-delta(t))/factor()])
  })
  for(const el of all('#metrics .metric'))out.push([el.firstChild.textContent,el.lastChild.textContent])
  for(const [k,label] of Object.entries({C:'C (F/m)',L:'L (H/m)',V:'Cvac (F/m)',Z:'Z (Ω)'}))
    result[k].forEach((row,i)=>row.forEach((x,j)=>out.push([label+' '+(i+1)+','+(j+1),x])))
  return out
}
function switchTab(next,run=false){
  stop();tab=next;rows=[];tableMode=false;drawBatch()
  if(!result)return refresh()
  if(run||next==='sweep'&&c.sweep.count<=16||next==='compare'&&saved.length)launch(next)
  else message('Ready')
}
function cancel(){
  stop()
  if(!result)renderResult('Calculation stopped')
  message('Stopped');drawBatch()
}
async function action(command){
  const [key,arg,num]=command.split(':')
  if(key==='single'||key==='pair')return switchType(key)
  if(key==='undo'||key==='redo'){
    const from=key==='undo'?undo:redo,to=key==='undo'?redo:undo
    if(from.length){to.push(c);c=from.pop();render()}
  }else if(['add','remove','up'].includes(key)){
    change(()=>{
      const stack=arg==='between'?c.between:c.dielectrics[arg]
      const i=+num
      if(key==='add')stack.push(sheet(newId()))
      if(key==='remove')stack.splice(i,1)
      if(key==='up')[stack[i-1],stack[i]]=[stack[i],stack[i-1]]
      matchLayers(c)
      if(!Object.hasOwn(parameters(c),c.sweep.parameter))c.sweep=configuration(c.recipeId).sweep
      c.tolerances.variables=c.tolerances.variables.filter(v=>Object.hasOwn(parameters(c),v.parameter))
    })
  }else if(['potential','dimensions'].includes(key)){
    view[key]=!view[key];$('[data-action='+key+']').setAttribute('aria-pressed',view[key]);draw()
  }else if(key==='cancel')cancel()
  else if(key==='settings')settings(tab)
  else if(key==='run'){
    if(job===tab)return cancel()
    if(tab==='tolerances'&&!c.tolerances.variables.length||tab==='compare'&&!saved.length)return settings(tab)
    check(g,'Correct the geometry before running analysis')
    if(!result)return refresh()
    launch(tab);drawBatch()
  }else if(key==='table'){tableMode=!tableMode;drawBatch()}
  else if(key==='close')dialog.close()
  else if(key==='startSweep'){
    check(result,'Wait for a valid nominal result')
    const o={parameter:$('#variable').value,minimumM:parseNumber($('#minimum').value)*factor(),maximumM:parseNumber($('#maximum').value)*factor()}
    o.count=parseNumber($('#samples').value)
    range(o)
    checkpoint();c.sweep=o;syncHistory();dialog.close();switchTab('sweep',true)
    persist()
  }else if(key==='addVar'||key==='drop'||key==='startTol'){
    readDraft()
    if(key==='addVar')appendVariable($('#addVar').value)
    else if(key==='drop')draft.variables.splice(+arg,1)
    else{
      check(result,'Wait for a valid nominal result')
      check(draft.variables.length,'Add a variable')
      check(draft.method!=='corners'||draft.variables.length<=8,'Select up to eight variables')
      checkpoint();c.tolerances=draft;syncHistory();persist();dialog.close();return switchTab('tolerances',true)
    }
    toleranceDialog()
  }else if(key==='new'||key==='load'){
    dialog.close();change(()=>{c=key==='new'?configuration():structuredClone(saved[+arg])})
  }else if(key==='cases')casesDialog()
  else if(key==='delete'){
    modal('Delete saved case?', '<p>'+esc(saved[+arg].name)+'</p><div class="actions">'+btn('cases','Cancel')+btn('confirmDelete:'+arg,'Delete',true)+'</div>')
  }else if(key==='confirmDelete'){
    saved.splice(+arg,1);persist();casesDialog();if(tab==='compare')switchTab(tab)
  }else if(key==='save'){
    check(!targetPanel.querySelector('[aria-invalid=true]'),'Complete the highlighted input')
    prepare(c)
    modal('Save case','<input id="name" aria-label="Case name" maxlength="100" value="'+esc(c.name)+'"><p>Save a snapshot in this profile. Use Export for a portable file.</p><div class="actions">'+btn('store','Save copy',true)+'</div>')
    $('#name').select()
  }else if(key==='store'){
    const name=$('#name').value.trim()
    check(name,'Enter a case name')
    c.name=name
    saved.push({...prepare(c),id:newId()})
    $('#case').textContent=name;dialog.close()
    if(!persist())message('Storage unavailable. Export JSON to keep this case.','bad')
    else if(tab==='compare')switchTab(tab)
    else message('Saved '+name)
  }else if(key==='open'){dialog.close();$('#file').click()}
  else if(key==='export'){
    modal('Export',btn('json','Current case · JSON')+(saved.length?btn('library','All saved cases · JSON'):'')+
      (result?btn('csv','Results · CSV')+btn('report','Inputs and results · JSON'):'')+
      (rows.length&&job!==tab?btn('batch','Analysis · CSV'):'')+(g?btn('svg','Cross-section · SVG'):''))
  }else if(key==='json'||key==='library'||key==='report'){
    const data=key==='report'?{requestedInputs:prepare(c),solver:'Two-grid linear FEM estimate',quantities:{...result,plot:undefined}}:{formatVersion:2,configurations:key==='library'?saved:[prepare(c)]}
    download(key+'.json',JSON.stringify(data,null,2),'application/json')
  }else if(key==='csv'||key==='batch'){
    download((key==='csv'?'results':tab)+'.csv',csv(key==='csv'?summaryRows():batchData()),'text/csv;charset=utf-8')
  }else if(key==='svg'){
    const xml=section.innerHTML.replace('<defs>','<rect width="100%" height="100%" fill="#191919"/><style>text{font:12px monospace}</style><defs>')
    download('section.svg',xml,'image/svg+xml')
  }else if(key==='copy'){
    const text=summaryRows().map(row=>row.join('\t')).join('\n')
    try{await navigator.clipboard.writeText(text);message('Results copied')}
    catch{modal('Copy results','<textarea readonly rows="12" style="width:100%">'+esc(text)+'</textarea>');$('textarea').select()}
  }else if(key==='help'){
    modal('Fieldline','<p>Choose a structure and edit the stack from the trace outward. Dimensions use the selected unit. W is the base width and W₁ = W − ΔW. Estimated taper uses foil thicknesses from 9 to 140 µm.</p><p>Potential shows equal-voltage lines for a 1 V trace or a +1 V and −1 V pair. Click a dimension to edit it.</p><p>New cases use a ±10% target band and a 5 µm routing grid. Set your own limits. Find width or gap checks nearby grid points. Compare them with the current design before applying a change. The band checks nominal impedance only. Process variation tests specified input changes. Select a sweep point to apply it. Use the sliders above the chart for analysis settings.</p><h3>Model limits</h3><p>Lossless quasi-TEM, scalar Dk, ideal finite-thickness copper and external inductance. No roughness, dispersion, losses or via fences. Unbacked CPW uses zero normal flux on the exterior. Other outer boundaries are grounded.</p><p>This browser solver uses linear triangular elements, sampled conformal mask and two-grid extrapolation. Grid change compares raw port impedances before extrapolation. It is not an error bound. Confirm critical designs with your fabricator.</p><p>Ctrl O opens JSON. Ctrl S saves a snapshot. Ctrl Z and Ctrl Y undo and redo changes. Cases stay local to this profile.</p>'+mini('licenses','Licenses'))
  }else if(key==='licenses'){
    modal('Licenses','<pre style="white-space:pre-wrap;font-size:11px"></pre>');$('#body pre').textContent=$('#notices').content.textContent
  }
}
function dispatch(command){action(command).catch(report)}
document.addEventListener('click',e=>{
  const button=e.target.closest('button')
  if(button?.dataset.action)dispatch(button.dataset.action)
  if(button?.dataset.tab)switchTab(button.dataset.tab)
  if(e.target.dataset.point!=null){
    const point=rows[+e.target.dataset.point]
    if(point?.z)change(()=>{c=vary(c,c.sweep.parameter,point.value)})
  }
})
document.addEventListener('keydown',e=>{
  if(dialog.open){if(e.key==='Enter'&&$('#name'))dispatch('store');return}
  const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase()
  if(mod&&['s','o'].includes(key)){e.preventDefault();dispatch(key==='s'?'save':'open');return}
  if(e.target.matches('input,select,textarea')){if(e.key==='Enter')e.target.blur();return}
  if(mod&&(key==='z'||key==='y')){e.preventDefault();dispatch(key==='z'&&!e.shiftKey?'undo':'redo')}
  if(key==='escape'){
    if(trialWorker||candidate){clearTrial();drawBatch()}
    else if(job)cancel()
  }
})
$('#file').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
    const items=importCases(JSON.parse(await file.text()))
    saved.push(...items.map(item=>({...item,id:newId()})))
    change(()=>{c=items[0]})
    if(items.length>1)casesDialog()
  }catch(err){modal('Cannot open file','<p>'+esc(err.message)+'</p>')}
}
$('#unit').onchange=e=>change(()=>{c.displayLengthUnit=e.target.value})
editor.onchange=e=>{
  const key=e.target.dataset.choice,val=e.target.value
  if(!key)return
  if(key==='structure')return switchType(null,val)
  if(key==='ref')return switchType(null,null,val)
  change(()=>{
    if(key==='tracesLinked'||key==='clearancesLinked'){
      c[key]=e.target.checked
      if(c.tracesLinked&&key==='tracesLinked')edit(c,'traces.0.widthBaseM',c.traces[0].widthBaseM)
      if(c.clearancesLinked&&key==='clearancesLinked')c.clearanceRightM=c.clearanceLeftM
    }else if(key.endsWith('.taper')){
      const t=read(c,key.slice(0,-6)),a=t.taper
      if(val==='custom'){
        try{a.customDeltaWidthM=delta(t)}catch{a.customDeltaWidthM??=0}
        a.mode='custom'
      }else{
        a.mode='estimated';a.basis=val==='foil'?'explicit-starting-foil':'assume-finished-thickness-as-starting'
        if(val==='foil')a.startingCopperThicknessM??=t.thicknessM
      }
      edit(c,key,a)
    }else edit(c,key,val)
  })
}
document.addEventListener('focusin',e=>{if(e.target.matches('[data-num],.target input'))e.target.dataset.edited=''})
document.addEventListener('input',e=>{
  const el=e.target
  if(!el.matches('[data-num]'))return
  const path=el.dataset.num
  if(!el.dataset.edited){checkpoint();el.dataset.edited='yes';syncHistory()}
  try{
    const x=parseNumber(el.value)*inputFactor(path)
    edit(c,path,x)
    el.removeAttribute('aria-invalid')
  }catch{
    el.setAttribute('aria-invalid','true')
    edit(c,path,NaN)
  }
  refresh()
})
section.onpointerdown=e=>{
  if(e.button!==0)return
  const tag=e.target.closest('[data-focus]')
  if(tag){
    e.preventDefault()
    const input=editor.querySelector('[data-num="'+tag.dataset.focus+'"]')
    input?.focus();input?.select()
    return
  }
}
all('[data-icon]').forEach(el=>el.innerHTML=svg(el.dataset.icon))
all('button[title]').forEach(el=>el.setAttribute('aria-label',el.title))

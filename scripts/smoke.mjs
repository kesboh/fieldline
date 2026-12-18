import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,readFile,copyFile,readdir} from 'node:fs/promises';
import {createServer} from 'node:net';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

async function until(read, message) {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await delay(125);
  }
  throw Error(message);
}

const server = createServer();
await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
const {port} = server.address();
await new Promise(done => server.close(done));
await mkdir(resolve('desktop/.build'),{recursive:true})
const profile=await mkdtemp(resolve('desktop/.build/smoke-'))
const appPath=process.env.TRACE_TEST_APP||'desktop/dist/Fieldline.exe'
const desktop=process.argv.includes('--desktop')
process.env.TRACE_PORT='0'
const hosted=process.argv.includes('--hosted')?(await import('./serve.mjs')).server:null
if(hosted&&!hosted.listening)await new Promise(done=>hosted.once('listening',done))
const url=desktop?'https://traceimpedance.example/index.html':hosted?'http://127.0.0.1:'+hosted.address().port+'/':pathToFileURL(resolve('dist/index.html')).href
if(desktop)assert.ok((await readFile(appPath)).includes(await readFile('dist/index.html')),'Embedded HTML differs from the web build')
const standalone=desktop?await mkdtemp(resolve('desktop/.build/standalone-')):null
if(desktop){
  await copyFile(appPath,resolve(standalone,'Fieldline.exe'))
  assert.deepEqual(await readdir(standalone),['Fieldline.exe'])
}
const child=desktop?spawn(resolve(standalone,'Fieldline.exe'),[],{
  cwd:standalone,windowsHide:true,env:{...process.env,WEBVIEW2_USER_DATA_FOLDER:profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`}
}):spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless','--disable-background-networking','--disable-extensions','--no-first-run',
  '--user-data-dir='+profile,'--remote-debugging-port='+port,'--window-size=1330,820',url
],{windowsHide:true})
let ws;
try {
  const target = await until(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, {signal:AbortSignal.timeout(500)}).catch(()=>null);
    if (response?.ok) return (await response.json()).find(page=>page.url===url);
  }, 'The extracted app did not serve its embedded HTML');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail)=> {
    ws.addEventListener('open', done, {once:true});
    ws.addEventListener('error', fail, {once:true});
  });
  const requests = new Map();
  let counter = 0;
  const errors = [];
  ws.addEventListener('message', ({data}) => {
    const response = JSON.parse(data);
    if (response.method === 'Runtime.exceptionThrown') errors.push(response.params.exceptionDetails.exception?.description??response.params.exceptionDetails.text);
    const reply = requests.get(response.id);
    if (!reply) return;
    requests.delete(response.id);
    if (response.error) reply.reject(Error(response.error.message));
    else reply.resolve(response.result);
  });
  const send = (method, params={}) => new Promise((resolve, reject) => {
    const id = ++counter;
    const timeout=setTimeout(()=>{requests.delete(id);reject(Error('Timed out waiting for '+method))},15000)
    requests.set(id, {
      resolve(value){clearTimeout(timeout);resolve(value)},
      reject(error){clearTimeout(timeout);reject(error)}
    });
    ws.send(JSON.stringify({id, method, params}));
  });
  const evaluate = async expression => {
    const reply = await send('Runtime.evaluate', {expression,returnByValue:true});
    if (reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description??reply.exceptionDetails.text);
    return reply.result.value;
  };
  await send('Runtime.enable');
  const wait=expr=>until(()=>evaluate(expr),expr)
  const click=selector=>evaluate(`document.querySelector('${selector}').click()`)
  const shot=async name=>{
    if(hosted||desktop){
      if(name!=='browser'||(desktop&&!process.argv.includes('--screenshot')))return
      name=desktop?'desktop':'hosted'
    }
    const image=await send('Page.captureScreenshot',{format:'png'})
    await writeFile(resolve('dist/'+name+'.png'),Buffer.from(image.data,'base64'))
  }
  const size=async(width,height)=>{if(desktop)return;await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await delay(300)}
  await size(1440,900)
  await delay(2000)
  console.log(await evaluate("document.querySelector('#batch').innerText"))
  assert.deepEqual(errors,[])
  await wait("document.querySelectorAll('.properties tbody tr').length===7")
  const measure=async()=>console.log(await evaluate(`(()=>{
    const {width,height}=document.querySelector('.view').getBoundingClientRect()
    return {width,height,percent:100*width*height/(innerWidth*innerHeight),viewport:[innerWidth,innerHeight],sweepVisible:!!document.querySelector('#chart')}
  })()`))
  await measure()
  await shot('browser')
  // WebView2 may acknowledge CDP mouse commands without delivering pointer events.
  // Hit-test the actual coordinates in its document and dispatch the pointer sequence there.
  const pointer=async(type,x,y)=>{
    const buttons=type==='mouseReleased'?0:1
    if(!desktop)return send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons,clickCount:1})
    const event={mousePressed:'pointerdown',mouseMoved:'pointermove',mouseReleased:'pointerup'}[type]
    const init={clientX:x,clientY:y,button:0,buttons,bubbles:true,cancelable:true,pointerType:'mouse',isPrimary:true}
    await evaluate(`document.elementFromPoint(${x},${y}).dispatchEvent(new PointerEvent('${event}',${JSON.stringify(init)}))`)
  }
  const center=selector=>evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`)
  const fixedTrace=async()=>{
    const trace='#section polygon[fill="url(#cu)"]'
    const [x,y]=await center(trace)
    await pointer('mousePressed',x,y)
    await pointer('mouseMoved',x+80,y+45)
    await pointer('mouseReleased',x+80,y+45)
    assert.deepEqual(await center(trace),[x,y])
    assert.equal(await evaluate("getComputedStyle(document.querySelector('#section')).cursor"),'default')
  }
  await fixedTrace()
  const label=await center('[data-focus="traces.0.widthBaseM"]')
  await pointer('mousePressed',...label)
  await pointer('mouseReleased',...label)
  assert.equal(await evaluate('document.activeElement.dataset.num'),'traces.0.widthBaseM')
  assert.ok(await evaluate("!document.querySelector('.zoom,#expand,[data-action=fit],[data-action=in],[data-action=out]')"))
  assert.ok(await evaluate("document.querySelector('#section').dispatchEvent(new WheelEvent('wheel',{deltaY:-100,cancelable:true,bubbles:true}))"))
  const checkPotential=async enabled=>{
    assert.equal(await evaluate("document.querySelector('[data-action=potential]').ariaPressed"),String(enabled))
    assert.equal(await evaluate("!!document.querySelector('#section g[mask] path')"),enabled)
  }
  await checkPotential(false)
  await click('[data-action=potential]')
  await checkPotential(true)
  await click('[data-action=potential]')
  await checkPotential(false)
  const heightUnit=async suffix=>{
    const rows=await evaluate(`[...document.querySelectorAll('.sheet')].map(row=>{
      const input=row.querySelector('[data-num$="thicknessM"]'),unit=input.nextElementSibling
      const dk=row.querySelector('[data-num$="relativePermittivity"]')
      return {
        header:row.closest('.stack').querySelector('.colLabels span:nth-child(2)').innerText,
        suffix:unit?.innerText,visible:unit?.offsetWidth>0&&unit.getBoundingClientRect().right<=input.parentElement.getBoundingClientRect().right,
        editable:!input.disabled&&!dk.disabled,aligned:getComputedStyle(input).textAlign===getComputedStyle(document.querySelector('.pairInputs input')).textAlign,
        dkUnit:!!dk.nextElementSibling
      }
    })`)
    assert.ok(rows.length)
    for(const row of rows)assert.deepEqual(row,{header:'Height',suffix,visible:true,editable:true,aligned:true,dkUnit:false})
  }
  assert.ok(await evaluate("!document.querySelector('#lock,.lockBar,#editor :disabled,.layer-panel [data-action=new],.stack select')&&!!document.querySelector('.top-actions [data-action=new] + [data-action=open] + [data-action=save]')"))
  await heightUnit('µm')
  const checkStack=async count=>{
    const {chips,fills}=await evaluate(`({
      chips:[...document.querySelectorAll('.sheet .swatch')].map(el=>el.style.getPropertyValue('--color')),
      fills:[...document.querySelectorAll('#section rect[opacity=".25"]')].map(el=>el.getAttribute('fill'))
    })`)
    assert.equal(chips.length,count)
    assert.equal(new Set(chips).size,count)
    assert.deepEqual(fills,chips)
  }
  await checkStack(2)
  if(!desktop&&!hosted){
    await size(1024,768)
    await heightUnit('µm')
    assert.ok(await evaluate("['.topbar','.layer-panel .panel-heading','#editor'].every(s=>{const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth})"))
    await shot('compact')
  }
  await size(1920,1080)
  await measure()
  await shot('wide')
  await size(1440,900)
  await click('#find')
  await wait("!!document.querySelector('#accept')")
  await delay(250)
  console.log(await evaluate("document.querySelector('#trial').innerText"))
  await shot('options')
  await size(1280,720)
  await measure()
  await shot('laptop')
  await click('[data-tab=sweep]')
  await wait("document.querySelectorAll('#chart [data-point]').length===10")
  await shot('sweep')
  await click('[data-tab=properties]')
  await wait("document.querySelector('.properties').innerText.includes('50.14')")
  await click('#accept')
  await wait("document.querySelector('.properties')?.innerText.includes('50.14')")
  assert.ok(await evaluate("document.querySelector('#ohms').textContent.includes('50.14')"))
  await shot('applied')
  await click('[data-tab=tolerances]')
  await click('[data-action=settings]')
  await click('[data-action=startTol]')
  await wait("document.querySelectorAll('#batch tr').length===4&&!document.querySelector('#cancel:not([hidden])')")
  await delay(250)
  console.log(await evaluate("document.querySelector('.analysis').innerText"))
  await shot('variation')
  await click('[data-tab=sweep]')
  await click('[data-action=undo]')
  await click('[data-action=undo]')
  await click('[data-action=pair]')
  await wait("document.querySelector('#recipe').textContent==='G020' && !document.querySelector('#find').disabled")
  await shot('pair')
  await click('#byGap')
  await click('#find')
  await wait("!!document.querySelector('#accept')")
  await wait("document.querySelectorAll('#chart [data-point]').length===9&&document.querySelector('.sweepLabel')?.textContent.includes('Pair gap')")
  await delay(300)
  await shot('gap')
  console.log(await evaluate("document.querySelector('#trial').innerText"))
  await click('#accept')
  await wait("document.querySelector('#ohms').textContent.includes('100.57')")
  await click('[data-action=save]');await click('[data-action=store]')
  await click('[data-tab=compare]')
  await wait("document.querySelectorAll('#batch tr').length===3")
  await click('[data-tab=properties]')
  await evaluate("for(const [id,val] of [['percent','7.5'],['step','12.7']]){const el=document.getElementById(id);el.value=val;el.dispatchEvent(new Event('input',{bubbles:true}))}")
  await evaluate("let unit=document.querySelector('#unit');unit.value='mil';unit.dispatchEvent(new Event('change'))")
  await wait("document.querySelector('#ohms').textContent.includes('100.57')")
  assert.equal(await evaluate("document.querySelector('#percent').value"),'7.5')
  assert.equal(await evaluate("document.querySelector('#step').value"),'0.5')
  await heightUnit('mil')
  await shot('mil')
  if(!desktop&&!hosted){
    await size(390,844)
    await shot('mobile')
    assert.ok(await evaluate('document.documentElement.scrollWidth<=390'))
    await size(1280,720)
  }
  await send('Page.reload')
  await delay(500)
  await wait("document.querySelector('#ohms')?.textContent.includes('100.57')")
  assert.equal(await evaluate("document.querySelector('#percent').value"),'7.5')
  assert.equal(await evaluate("document.querySelector('#step').value"),'0.5')
  await checkPotential(false)
  for(const suffix of ['mm','cm','mil']){
    await evaluate(`(()=>{const el=document.querySelector('#unit');el.value='${suffix}';el.dispatchEvent(new Event('change'))})()`)
    await heightUnit(suffix)
  }
  const {root}=await send('DOM.getDocument')
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#file'})
  await send('DOM.setFileInputFiles',{nodeId,files:[resolve('tests/edited.json')]})
  await wait("document.querySelector('dialog').open&&document.querySelector('#recipe').textContent==='G001'&&document.querySelector('#ohms').textContent.includes('75.77')")
  await click('[data-action=close]')
  await evaluate("const input=document.querySelector('[data-num]');input.value='';input.dispatchEvent(new Event('input',{bubbles:true}))")
  assert.equal(await evaluate("document.querySelector('#ohms').textContent"),'—')
  await evaluate("input.value='95,0';input.dispatchEvent(new Event('input',{bubbles:true}))")
  await wait("document.querySelector('#ohms').textContent.includes('75.77')")
  if(hosted){
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile})
    await click('[data-action=export]')
    await click('[data-action=json]')
    const json=await until(()=>readFile(resolve(profile,'fieldline-json.json'),'utf8').catch(()=>null),'JSON download did not complete')
    assert.equal(JSON.parse(json).configurations[0].recipeId,'G001')
    await writeFile('dist/smoke-export.json',json)
  }
  await click('.top-actions [data-action=new]')
  await wait("document.querySelector('#recipe').textContent==='G004'&&document.querySelector('#ohms').textContent.includes('70.09')")
  await heightUnit('µm')
  for(let i=3;i<=5;i++){
    await click('[data-action="add:below"]')
    await checkStack(i)
  }
  await click('[data-action="up:below:1"]')
  await checkStack(5)
  await click('[data-action="remove:below:1"]')
  await checkStack(4)
  assert.deepEqual(errors,[])
  if(desktop)assert.deepEqual(await readdir(standalone),['Fieldline.exe'])
  console.log('Passed',url)
} finally {
  ws?.close()
  hosted?.close()
  child.kill()
}

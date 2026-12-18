import {units} from './model.js'

export function esc(value){
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}
export const fmt=(x,n=6)=>String(+x.toPrecision(n))
export const unitName=c=>c.displayLengthUnit==='um'?'µm':c.displayLengthUnit
export const display=(x,c,k='')=>Number.isFinite(x)?fmt(k.endsWith('relativePermittivity')?x:x/units[c.displayLengthUnit],8):''
const copper='#efa861',maskColor='#62c491',colors=['#6faabf','#9986c2','#5cb2ac','#9883a0']
// Color by stack position so equal materials remain distinguishable.
function layerColor(n){
  return colors[n]??'hsl('+Math.round((n*137.508)%360)+',36%,62%)'
}
const swatch=(color,label)=>`<i class="swatch" style="--color:${color}"></i>${label}`
export function legend(g){
  return swatch(copper,'Copper')+(g.mask?swatch(maskColor,'Mask'):'')+swatch(colors[0],'Dielectric')
}
const textAt=(x,y,str,color='#d9d7d2',anchor='middle')=>`<text x="${x}" y="${y}" fill="${color}" text-anchor="${anchor}">${esc(str)}</text>`
const line=(x,y,a,b,stroke='#c5c1b9',extra='')=>`<path d="M${x} ${y}L${a} ${b}" stroke="${stroke}" fill="none" ${extra}/>`
const rect=(x,y,w,h,fill,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`
function contours(plot,X,Y){
  const {X:xs,Y:ys,tri,potential:v}=plot
  const paths=['','']
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    const first=Math.ceil(16*Math.min(v[a],v[b],v[c])),last=Math.floor(16*Math.max(v[a],v[b],v[c]))
    for(let j=first;j<=last;j++){
      if(j===0||Math.abs(j)>=16)continue
      let d='M'
      function cut(u,w){
        const t=j/16
        if((v[u]<t)===(v[w]<t))return
        const p=(t-v[u])/(v[w]-v[u])
        d+=X(xs[u]+p*(xs[w]-xs[u])).toFixed(2)+' '+Y(ys[u]+p*(ys[w]-ys[u])).toFixed(2)+' '
      }
      cut(a,b);cut(b,c);cut(c,a)
      if(d.length>1)paths[+(j<0)]+=d
    }
  }
  return paths.map((d,i)=>`<path d="${d}" stroke="${i?'#79c7df':'#edb576'}" stroke-width="1.05" stroke-opacity=".45" fill="none" stroke-linecap="round"/>`).join('')
}
export function drawing(c,g,plot,W,H,view){
  const low=g.bottom,high=g.upper+g.mask
  const mid=(g.min+g.max)/2
  const s=Math.min((W-82)/(g.max-g.min+2*g.mask),Math.max(30,H-(c.between.length?176:156))/(high-low))
  const X=x=>W/2+(x-mid)*s,Y=y=>H/2+((high+low)/2-y)*s
  const x0=21,x1=W-21,width=x1-x0
  const value=x=>fmt(x*1e-6/units[c.displayLengthUnit],5)+' '+unitName(c)
  let bg='',fg='',dims=''
  const tag=(x,y,str,key)=>{
    const w=str.length*7+12
    return '<g data-focus="'+key+'"><title>Edit '+esc(str)+'</title>'+
      rect(x-w/2,y-10,w,19,'#1b1c1d','rx="4" opacity=".94"')+textAt(x,y+4,str)+'</g>'
  }
  const dim=(a,b,y,origin,str,key)=>{
    const stroke='#dfdcd3'
    dims+=line(a,origin,a,y-5,stroke,'opacity=".68"')+line(b,origin,b,y-5,stroke,'opacity=".68"')+line(a,y,b,y,stroke)
    for(const x of [a,b])dims+=line(x-3,y+4,x+3,y-4,stroke)
    dims+=tag((a+b)/2,y,str,key)
  }
  let k=0
  for(const layer of g.layers){
    const y=Y(layer.hi),h=(layer.hi-layer.lo)*s,clr=layerColor(k)
    if(layer.name)k++
    bg+=rect(x0,y,width,h,clr,'opacity=".25"')+rect(x0,y,width,h,'url(#weave)')+line(x0,y,x1,y,clr,'opacity=".62"')
    if(layer.name&&h>18){
      const label=layer.name+' · Dk '+fmt(layer.er,4)
      if(!layer.name.startsWith('I')||W>520)dims+=textAt(x0+12,y+h/2+4,label,'#e1ecf0','start')
      const a=x1-15
      const path=({A:'dielectrics.above',B:'dielectrics.below',I:'between'})[layer.name[0]]+'.'+(Number(layer.name.slice(1))-1)
      dims+=line(a,y,a,y+h)+line(a-4,y,a+4,y)+line(a-4,y+h,a+4,y+h)+tag(a-49,y+h/2,value(layer.hi-layer.lo),path+'.thicknessM')
    }
  }
  for(const [on,y] of [[g.ref.lowerPlane,Y(low)],[g.ref.upperPlane,Y(g.upper)-13]]){
    if(on)fg+=rect(x0,y,width,13,'url(#cu)')+rect(x0,y,width,13,'url(#hash)')+textAt(W/2,y+10,'GND','#432711')
  }
  const poly=m=>[[m.x-m.w0/2,m.lo],[m.x+m.w0/2,m.lo],[m.x+m.w1/2,m.hi],[m.x-m.w1/2,m.hi]].map(([x,y])=>X(x)+','+Y(y)).join(' ')
  if(g.mask){
    bg+=`<g clip-path="url(#above)" opacity=".84">`+rect(x0,Y(g.mask),width,g.mask*s,maskColor)
    for(const m of g.metals)bg+=`<polygon points="${poly(m)}" fill="${maskColor}" stroke="${maskColor}" stroke-width="${2*g.mask*s}" stroke-linejoin="round"/>`
    bg+='</g>'
  }
  for(const m of g.metals){
    const y=Y(m.hi),h=(m.hi-m.lo)*s,l=X(m.x-m.w/2),r=X(m.x+m.w/2)
    fg+=`<polygon points="${poly(m)}" fill="url(#cu)" stroke="#ffd193" stroke-width="1"/>`
    if(h>15&&Math.min(m.w0,m.w1)*s>m.net.length*8+6)fg+=textAt(X(m.x),y+h/2+4,m.net,'#452712')
    if(!m.pin)continue
    const upper=!c.between.length||m.pin===2,yy=upper?Y(high)-27:Y(low)+32
    if(m.pin===1||!c.tracesLinked||c.between.length)dim(l,r,yy,m.w0===m.w?y+h:y,'W '+value(m.w),'traces.'+(c.tracesLinked?0:m.pin-1)+'.widthBaseM')
    if(m.pin===1&&r+86<x1&&h>8&&g.n===1){
      const a=r+18
      dims+=line(r+2,y,a+4,y)+line(r+2,y+h,a+4,y+h)+line(a,y,a,y+h)+tag(a+42,y+h/2,'T '+value(m.hi-m.lo),'traces.0.thicknessM')
    }
  }
  if(g.n===2&&!c.between.length)dim(X(-c.pairGapAtBaseM*5e5),X(c.pairGapAtBaseM*5e5),Y(high)-12,Y(g.top),'S '+value(c.pairGapAtBaseM*1e6),'pairGapAtBaseM')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="cu" x2="0" y2="1"><stop stop-color="#ffc381"/><stop offset="1" stop-color="#d88b48"/></linearGradient>
    <pattern id="hash" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="#6e401f" opacity=".33"/></pattern>
    <pattern id="weave" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 9L9 0M0 0L9 9" stroke="#fff" opacity=".045" stroke-width=".8"/></pattern>
    <linearGradient id="fade" x2="0" y2="1"><stop stop-color="black"/><stop offset=".14" stop-color="white"/><stop offset=".90" stop-color="white"/><stop offset="1" stop-color="black"/></linearGradient>
    <mask id="fieldFade">${rect(x0,39,width,Math.max(1,H-78),'url(#fade)')}</mask>
    <clipPath id="above">${rect(0,-H*10,W,Math.max(0,H*10+Y(0)),'white')}</clipPath>
    <clipPath id="area">${rect(x0,39,width,Math.max(1,H-78),'white')}</clipPath>
  </defs><g clip-path="url(#area)">${bg}<g mask="url(#fieldFade)">${plot&&view.potential?contours(plot,X,Y):''}</g>${fg}${view.dimensions?dims:''}</g></svg>`
}
export function chart(rows,c,W,H,proposed){
  const margin=c.targetOhm*c.allowedPercent/100
  const valid=rows.filter(r=>r.z),target=c.targetOhm
  if(!valid.length)return '<div class="empty">'+esc(rows[0]?.error??'Calculating…')+'</div>'
  const xs=rows.map(r=>r.value),zs=valid.map(r=>r.z)
  const min=Math.min(...xs,c.sweep.minimumM),max=Math.max(...xs,c.sweep.maximumM)
  const low=Math.min(...zs,target-margin),high=Math.max(...zs,target+margin),pad=Math.max((high-low)*.18,.1)
  const a=54,b=W-35,d=H-28,h=d-15
  const X=x=>a+(b-a)*(x-min)/(max-min),Y=z=>d-h*(z-low+pad)/(high-low+2*pad)
  let out=rect(a,Y(target+margin),b-a,Y(target-margin)-Y(target+margin),'#65c4ae','opacity=".115"'),curve='',pen='M'
  for(let i=0;i<=4;i++){
    const x=min+(max-min)*i/4,z=low+(high-low)*i/4
    if(W>360||i%2===0)out+=line(X(x),15,X(x),d,'#343331')+textAt(X(x),d+17,fmt(x/units[c.displayLengthUnit],5),'#b6b4af')
    if(h>110||i%2===0)out+=line(a,Y(z),b,Y(z),'#3b3a37')+textAt(a-9,Y(z)+4,fmt(z,4),'#b6b4af','end')
  }
  out+=line(a,Y(target),b,Y(target),'#72bfb3','stroke-dasharray="5 4"')
  for(const r of rows){
    if(!r.z){pen='M';continue}
    curve+=pen+X(r.value)+' '+Y(r.z)+' ';pen='L'
  }
  out+=`<path d="${curve}" stroke="#e2a467" fill="none" stroke-width="2"/>`
  for(const [i,r] of rows.entries())if(r.z){
    const x=X(r.value),y=Y(r.z)
    if(r.current)out+=line(x,y,x,d,'#e2a467','stroke-dasharray="3 4"')+`<circle cx="${x}" cy="${y}" r="9" fill="#e2a46744"/>`
    out+=`<circle cx="${x}" cy="${y}" r="${r.current?5:3.5}" fill="${r.current?'#ffe0b9':'#e2a467'}" stroke="#201f1e" data-point="${i}"><title>${display(r.value,c,c.sweep.parameter)} → ${r.z.toFixed(3)} Ω · Click to apply</title></circle>`
  }
  out+=pointLabels(rows,X,Y,a,b,d,c,proposed)
  return `<svg id="chart" viewBox="0 0 ${W} ${H}" aria-label="Impedance in ohms against sweep parameter">${out}</svg>`
}

function pointLabels(data,X,Y,a,b,d,c,point){
  const now=data.find(r=>r.current&&r.z)
  if(!now||b-a<260)return ''
  function callout(p,color,above){
    const x=X(p.value),y=Y(p.z)
    if(x<a||x>b||y<0||y>d)return ''
    const str=fmt(p.value/units[c.displayLengthUnit])+' '+unitName(c)+' · '+p.z.toFixed(2)+' Ω',w=str.length*6.3+18
    const cx=Math.max(a+w/2,Math.min(b-w/2,x))
    const cy=y+(above&&y>28||y>d-25?-22:22)
    return '<g pointer-events="none">'+line(x,y,x,cy,color,'stroke-dasharray="2 3"')+
      '<circle cx="'+x+'" cy="'+y+'" r="4.5" fill="'+color+'" stroke="#222"/>'+
      rect(cx-w/2,cy-10,w,20,'#272623','rx="4" stroke="'+color+'" stroke-opacity=".5"')+textAt(cx,cy+4,str,color)+'</g>'
  }
  let out=callout(now,'#ffcc95',true)
  if(point){
    if(Math.abs(X(now.value)-X(point.value))>125||Math.abs(Y(now.z)-Y(point.z))>12)out+=callout(point,'#94d9cb',false)
  }
  return out
}

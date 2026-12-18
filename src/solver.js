// Linear triangular finite elements. Grounded box except for unbacked CPW,
// whose outer boundary has zero normal electric flux. Units cancel in 2D.
import {check,geometry,edges} from './model.js'
const eps0=8.8541878188e-12,light=299792458
const zeros=n=>new Float64Array(n)

function axis(knots,step){
  const out=[knots[0]]
  for(let i=1;i<knots.length;i++){
    const a=out.at(-1),b=knots[i]
    if(b-a<1e-10)continue
    // Grow outwards from both ends so both corners receive the same refinement.
    let l=a,r=b
    const right=[]
    while(r-l>1.5*Math.max(step(l),step(r))){
      const dl=step(l),dr=step(r)
      if(dl<=dr){l+=dl;out.push(l)}
      else {r-=dr;right.push(r)}
      check(out.length+right.length<4000,'Mesh too large. Check aspect ratios.')
    }
    out.push(...right.reverse(),b)
  }
  return out
}
function inMask(g,x,y){
  if(y<=g.mask)return true
  for(const m of g.metals){
    const dx=Math.abs(x-m.x)-m.w0/2,dy=y-m.lo,h=m.hi-m.lo,w=(m.w1-m.w0)/2
    if(dx<=w&&dy<=h+g.mask)return true
    const t=Math.max(0,Math.min(1,(dx*w+dy*h)/(w*w+h*h)))
    if((dx-t*w)**2+(dy-t*h)**2<=g.mask**2)return true
  }
  return false
}
function mesh(g,quality,box){
  const {min,max,span,metals,layers,ref,top,mask}=g
  const left=min-span*box,right=max+span*box
  const bottom=g.bottom-(ref.lowerPlane?0:span*box),upper=g.upper+(ref.upperPlane?0:span*box)
  const scale=Math.min(-g.bottom,...metals.map(m=>Math.min(m.w0,m.w1)))
  const tiny=Math.min(scale*.016,...metals.map(m=>(m.hi-m.lo)*.055),mask?mask*.1:Infinity)
  const faces=metals.flatMap(m=>[m.lo,m.hi])
  const yKnots=[bottom,upper,...faces,...layers.flatMap(l=>[l.lo,l.hi])]
  if(mask)yKnots.push(mask,...metals.map(m=>m.hi+mask))
  const distance=y=>Math.min(...faces.map(f=>Math.abs(y-f)))
  const ys=axis(yKnots.sort((a,b)=>a-b),y=>(tiny+distance(y)*.32)/quality)
  const X=[],Y=[],pin=[],tri=[],mat=[]
  function row(y){
    const knots=[left,right],corners=[]
    for(const m of metals){
      const [a,b]=edges(m,Math.min(m.hi,Math.max(m.lo,y)))
      knots.push(a,b)
      corners.push(a,b)
      if(mask&&y>=0&&y<=m.hi+mask)knots.push(a-mask,b+mask)
    }
    const d=distance(y)
    const xs=axis(knots.sort((a,b)=>a-b),x=>{
      let dx=Infinity
      for(const c of corners)dx=Math.min(dx,Math.abs(c-x))
      return (tiny+.32*Math.max(d,dx))/quality
    })
    const start=X.length
    for(const x of xs){
      let fixed=!g.natural&&(x===left||x===right||y===bottom||y===upper)?0:-1
      for(const m of metals)if(y>=m.lo-1e-10&&y<=m.hi+1e-10){
        const [a,b]=edges(m,y)
        if(x>=a-1e-10&&x<=b+1e-10)fixed=m.pin
      }
      X.push(x);Y.push(y);pin.push(fixed)
    }
    check(X.length<120000,'Mesh exceeds 120,000 nodes. Check dimensions.')
    return {start,xs,y}
  }
  function triangle(a,b,c,er){
    tri.push(a,b,c)
    if(mask&&Math.min(Y[a],Y[b],Y[c])>=0&&Math.min(Y[a],Y[b],Y[c])<top+mask){
      let count=0
      for(const [u,v] of [[1,1],[4,1],[1,4],[2,2],[3,3],[3,0],[0,3]]){
        const w=6-u-v
        if(inMask(g,(u*X[a]+v*X[b]+w*X[c])/6,(u*Y[a]+v*Y[b]+w*Y[c])/6))count++
      }
      er+=(g.maskEr-er)*count/7
    }
    mat.push(er)
  }
  // Triangulate the dielectric intervals between metal walls in adjacent rows.
  // Each step chooses the shorter diagonal by comparing horizontal midpoints.
  let prev=row(ys[0])
  for(const y of ys.slice(1)){
    const next=row(y),ym=(prev.y+y)/2
    const er=layers.find(l=>ym>l.lo&&ym<l.hi)?.er??1
    const cuts=metals.filter(m=>ym>m.lo&&ym<m.hi).sort((a,b)=>a.x-b.x)
    const ranges=r=>[0,...cuts.flatMap(m=>edges(m,r.y).map(x=>r.xs.findIndex(v=>Math.abs(x-v)<1e-9))),r.xs.length-1]
    const A=ranges(prev),B=ranges(next),a=prev.xs,b=next.xs
    for(let k=0;k<A.length;k+=2){
      let i=A[k],j=B[k]
      const end=A[k+1],last=B[k+1]
      check(i>=0&&j>=0&&i<end&&j<last,'Unable to resolve the copper gap')
      while(i<end||j<last){
        const p=prev.start+i,q=next.start+j
        if(j===last||i<end&&a[i]+a[i+1]<=b[j]+b[j+1]){
          triangle(p,p+1,q,er);i++
        }else {triangle(p,q+1,q,er);j++}
      }
    }
    prev=next
  }
  return {X,Y,pin,tri,mat}
}

// Store the lower triangle of the symmetric stiffness matrix in row order.
// Each element edge contributes w*(Va - Vb)^2 to twice the field energy.
function assemble(mesh,vacuum){
  const {X,Y,tri,mat,pin}=mesh,n=X.length
  const diag=zeros(n),rows=Array.from({length:n},()=>new Map())
  function edge(i,j,k,coef){
    const w=coef*((X[i]-X[k])*(X[j]-X[k])+(Y[i]-Y[k])*(Y[j]-Y[k]))
    if(!w)return
    if(i<j){const t=i;i=j;j=t}
    diag[i]+=w;diag[j]+=w
    rows[i].set(j,(rows[i].get(j)??0)-w)
  }
  for(let k=0;k<tri.length;k+=3){
    const a=tri[k],b=tri[k+1],c=tri[k+2]
    const det=Math.abs((X[b]-X[a])*(Y[c]-Y[a])-(X[c]-X[a])*(Y[b]-Y[a]))
    const coef=(vacuum?1:mat[k/3])/(2*det)
    edge(a,b,c,coef);edge(b,c,a,coef);edge(c,a,b,coef)
  }
  const start=new Int32Array(n+1),col=[],val=[],free=[]
  for(let i=0;i<n;i++){
    if(pin[i]===-1)free.push(i)
    for(const [j,w] of rows[i]){col.push(j);val.push(w)}
    start[i+1]=col.length
  }
  return {diag,start,col:Int32Array.from(col),val:Float64Array.from(val),free:Int32Array.from(free),pin}
}
function solveField(A,signal){
  const {diag,start,col,val,free,pin}=A,n=pin.length
  const x=zeros(n),r=zeros(n),z=zeros(n),p=zeros(n),q=zeros(n)
  function mul(x,y){
    for(let i=0;i<n;i++){
      let sum=diag[i]*x[i]
      for(let k=start[i];k<start[i+1];k++){
        sum+=val[k]*x[col[k]]
        y[col[k]]+=val[k]*x[i]
      }
      y[i]=sum
    }
  }
  function dot(a,b){
    let s=0
    for(let j=0;j<free.length;j++){const i=free[j];s+=a[i]*b[i]}
    return s
  }
  for(let i=0;i<n;i++)if(pin[i]===signal)x[i]=1
  mul(x,r)
  for(const i of free)r[i]=-r[i]
  let old=1
  const tol=1e-17*dot(r,r)
  // Symmetric successive over-relaxation preconditioned conjugate gradients.
  for(let iter=0;iter<1400;iter++){
    for(let j=0;j<free.length;j++){
      const i=free[j]
      let s=r[i]
      for(let k=start[i];k<start[i+1];k++)s-=val[k]*z[col[k]]
      z[i]=1.55*s/diag[i]
    }
    for(let j=free.length-1;j>=0;j--){
      const i=free[j]
      for(let k=start[i];k<start[i+1];k++){
        const m=col[k]
        if(pin[m]<0)z[m]-=1.55*val[k]*z[i]/diag[m]
      }
    }
    const rho=dot(z,r),beta=rho/old
    for(let j=0;j<free.length;j++){const i=free[j];p[i]=z[i]+beta*p[i]}
    mul(p,q)
    const alpha=rho/dot(p,q)
    for(let j=0;j<free.length;j++){const i=free[j];x[i]+=alpha*p[i];r[i]-=alpha*q[i]}
    if(dot(r,r)<tol){mul(x,q);return {x,q}}
    old=rho
  }
  throw Error('Field iteration did not converge. Check geometry and layer aspect ratios.')
}
function extract(mesh,g,vacuum){
  const A=assemble(mesh,vacuum)
  const fields=Array.from({length:g.n},(_,i)=>solveField(A,i+1))
  const C=fields.map(({x})=>fields.map(({q})=>{
    let sum=0
    for(let i=0;i<x.length;i++)sum+=x[i]*q[i]
    return sum*eps0
  }))
  if(g.n===2){
    C[0][1]=C[1][0]=(C[0][1]+C[1][0])/2
    const [a,b,...guards]=g.metals
    const mirrored=!guards.length||guards[0].x===-guards[1].x&&guards[0].w0===guards[1].w0&&guards[0].w1===guards[1].w1
    if(a.lo===b.lo&&a.hi===b.hi&&a.w0===b.w0&&a.w1===b.w1&&mirrored){
      C[0][0]=C[1][1]=(C[0][0]+C[1][1])/2
    }
  }
  return {C,fields}
}
const det2=m=>m[0][0]*m[1][1]-m[0][1]**2
const inverse=m=>[[m[1][1],-m[0][1]],[-m[0][1],m[0][0]]].map(row=>row.map(x=>x/det2(m)))
export function quantities(C,V){
  for(const m of [C,V])check(m[0][0]>0&&(m.length===1||det2(m)>0&&m[0][1]<1e-6*m[0][0]),'Capacitance matrix failed the energy check')
  const L=(C.length===1?[[1/V[0][0]]]:inverse(V)).map(row=>row.map(v=>v/light**2))
  if(C.length===1){
    const z=Math.sqrt(L[0][0]/C[0][0])
    return {C,V,L,Z:[[z]],z,delay:Math.sqrt(L[0][0]*C[0][0]),effective:C[0][0]/V[0][0]}
  }
  // Positive solution of Z C Z = L using the closed 2x2 square root.
  const s=Math.sqrt(det2(L)*det2(C)),ci=inverse(C)
  const tr=L[0][0]*C[0][0]+L[1][1]*C[1][1]+2*L[0][1]*C[0][1]
  const Z=L.map((row,i)=>row.map((v,j)=>(v+s*ci[i][j])/Math.sqrt(tr+2*s)))
  const sum=Z[0][0]+Z[1][1],z=sum-2*Z[0][1],common=(sum+2*Z[0][1])/4,cross=(Z[0][0]-Z[1][1])/2
  const fast=Math.sqrt(2*s*s/(tr+Math.sqrt(Math.max(0,tr*tr-4*s*s))))
  const out={C,V,L,Z,z,common,cross,fast,slow:s/fast}
  if([C,V].every(m=>Math.abs(m[0][0]-m[1][1])<1e-7*m[0][0])){
    const odd=z/2,even=2*common
    Object.assign(out,{odd,even,coupling:(even-odd)/(even+odd),oddDelay:odd*(C[0][0]-C[0][1]),evenDelay:even*(C[0][0]+C[0][1])})
  }
  return out
}
export function solve(c,quality=1,box=32,plot=false){
  const g=geometry(c),m=mesh(g,quality,box)
  const {C,fields}=extract(m,g,false),V=extract(m,g,true).C
  const out={...quantities(C,V),nodes:m.X.length}
  if(plot)out.plot={X:m.X,Y:m.Y,tri:m.tri,potential:fields[0].x.map((v,i)=>v-(fields[1]?.x[i]??0))}
  return out
}


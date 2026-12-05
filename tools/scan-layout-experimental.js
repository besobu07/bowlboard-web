/* Experimental offline row reader. Developer-only; never auto-saves a game. */
'use strict';
const G=require(process.env.BB_GLYPHS || '../js/glyphs.js');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function detectGrid(rgb,w,h){
  if(w<100||h<12||rgb.length!==w*h*4)return null;
  // Color-edge persistence is measured across the crop, before removing grid lines.
  const e=new Float64Array(w), p=new Float64Array(w);
  for(let x=2;x<w-2;x++){
    let n=0,s=0;
    for(let y=1;y<h-1;y++){
      let j=(y*w+x)*4,d=0;
      for(let k=0;k<3;k++)d=Math.max(d,Math.abs(rgb[j+k-4]-rgb[j+k+4]));
      if(d>24)n++;s+=Math.min(d,100);
    }
    e[x]=n/(h-2)*.75+s/(100*(h-2))*.25;
  }
  for(let x=2;x<w-2;x++)p[x]=Math.max(e[x-1],e[x],e[x+1]);
  const base=Array.from(p).sort((a,b)=>a-b)[Math.floor(w*.5)];
  const threshold=Math.max(.14,base+.11);let best=null;
  // Search ten columns with an optional wider tenth; require evidence for interior edges.
  for(let start=0;start<=w*.13;start+=Math.max(1,Math.round(w/180)))for(let end=Math.round(w*.80);end<=w;end+=Math.max(1,Math.round(w/180)))for(const last of [1,1.25,1.5,1.75]){
    const step=(end-start)/(9+last);if(step<w*.066||step>w*.12)continue;
    let hits=0,score=0;const edges=[start];
    for(let i=1;i<=9;i++){
      const center=Math.round(start+i*step),tol=Math.max(2,Math.round(step*.10));let x=center,v=0;
      for(let j=Math.max(2,center-tol);j<=Math.min(w-3,center+tol);j++)if(p[j]>v){v=p[j];x=j;}
      if(v>=threshold)hits++;score+=Math.max(0,v-base)-Math.abs(x-center)/step*.15;edges.push(x);
    }
    if(hits<7)continue;
    score+=.12*(end-start)/w;edges.push(end);
    if(!best||score>best.score)best={edges,hits,score};
  }
  return best;
}
function otsu(v){let hist=new Uint32Array(256),sum=0;for(const x of v){hist[x]++;sum+=x;}let n=0,s=0,best=-1,t=0;for(let k=0;k<256;k++){n+=hist[k];s+=k*hist[k];if(!n||n===v.length)continue;const d=s/n-(sum-s)/(v.length-n),z=n*(v.length-n)*d*d;if(z>best){best=z;t=k;}}return best>0?t:null;}
function masks(rgb,w,h){
  const N=w*h,out=[];
  // Try luminance and RGB channels independently; polarity is local to each cell.
  for(let k=-1;k<3;k++){
    const a=new Uint8Array(N);for(let i=0;i<N;i++){const j=i*4;a[i]=k<0?Math.round(.299*rgb[j]+.587*rgb[j+1]+.114*rgb[j+2]):rgb[j+k];}
    const t=otsu(a);if(t==null)continue;
    for(const dark of [true,false]){
      const m=Uint8Array.from(a,v=>+(dark?v<=t:v>t));const n=m.reduce((x,y)=>x+y,0);if(n<N*.015||n>N*.60)continue;
      // Remove only long border-like runs, never all tall glyphs.
      const kill=new Uint8Array(N);
      for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++)n+=m[y*w+x];if(n>w*.82)for(let x=0;x<w;x++)kill[y*w+x]=1;}
      for(let x=0;x<w;x++){let n=0;for(let y=0;y<h;y++)n+=m[y*w+x];if(n>h*.90&&(x<w*.12||x>w*.88))for(let y=0;y<h;y++)kill[y*w+x]=1;}
      for(let i=0;i<N;i++)if(kill[i])m[i]=0;
      out.push(m);
    }
  }return out;
}
function graphical(bits,w,h){
  if(w<5||h<5||w/h<.45||w/h>1.65)return null;
  // Template overlap, not neural confidence. Test bow-tie and lower-right triangle.
  let ink=0;for(const b of bits)ink+=b;if(ink/(w*h)<.30||ink/(w*h)>.77)return null;
  const iou=fn=>{let inter=0,union=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=!!bits[y*w+x],b=fn((x+.5)/w,(y+.5)/h);inter+=a&&b;union+=a||b;}return inter/union;};
  const bow=iou((x,y)=>Math.abs(y-.5)<=Math.abs(x-.5));
  const spare=iou((x,y)=>y>=1-x);
  if(Math.max(bow,spare)<.80||Math.abs(bow-spare)<.12)return null;
  return {ch:bow>spare?'X':'/',p:Math.max(bow,spare),shape:true};
}
function recognize(mask,w,h){
  const lab=G.label(mask,w,h),boxes=lab.boxes.slice(1).filter(b=>b.area>=Math.max(4,w*h*.003)&&b.h>=h*.055&&b.w>=2&&b.w<w*.97&&b.h<h*.98).sort((a,b)=>a.x0-b.x0);
  // Join separated triangular halves only if their combined raster matches the bow-tie.
  const bitsOf=bs=>{const x=Math.min(...bs.map(b=>b.x0)),y=Math.min(...bs.map(b=>b.y0)),r=Math.max(...bs.map(b=>b.x1)),d=Math.max(...bs.map(b=>b.y1)),ww=r-x,hh=d-y,bits=new Uint8Array(ww*hh),ids=new Set(bs.map(b=>b.id));for(let yy=0;yy<hh;yy++)for(let xx=0;xx<ww;xx++)bits[yy*ww+xx]=+ids.has(lab.lab[(yy+y)*w+xx+x]);return {bits,w:ww,h:hh};};
  const result=[];for(let i=0;i<boxes.length;i++){
    let b=boxes[i],q=bitsOf([b]);if(i+1<boxes.length&&boxes[i+1].x0-b.x1<=b.h*.20&&Math.abs(boxes[i+1].h-b.h)<b.h*.25){const z=bitsOf([b,boxes[i+1]]),r=graphical(z.bits,z.w,z.h);if(r&&r.ch==='X'){result.push(r);i++;continue;}}
    if(b.h<h*.24&&b.w>b.h*1.4&&b.w<h*.60&&b.h>=h*.055){result.push({ch:'-',p:.65});continue;}
    if(b.h<h*.28||b.w/b.h>2.0){result.push({ch:'?',p:0});continue;}
    const shape=graphical(q.bits,q.w,q.h);const r=shape||G.classify(q.bits,q.w,q.h,Math.min(1,b.h/(h*.65)));result.push(r.p>=.76&&r.ch!=='?'?r:{ch:'?',p:0});
  }return result;
}
function legal(m,last){
  if(!m||!/^[0-9X/F-]+$/.test(m))return false;
  let rack=10,balls=[];for(let i=0;i<m.length;i++){const c=m[i],n=c==='X'?10:c==='/'?rack:c==='-'||c==='F'?0:Number(c);if(n>rack||c==='/'&&(i===0||rack===10&&m[i-1]!=='-'&&m[i-1]!=='0'&&m[i-1]!=='F')||c==='X'&&rack!==10)return false;balls.push(n);rack-=n;if(last&&(i===0&&n===10||i===1&&(balls[0]+n===10||balls[0]===10&&n===10)))rack=10;}
  if(!last)return m==='X'||m.length===2&&balls[0]<10&&(balls[0]+balls[1]<10||m[1]==='/');
  return m.length===(balls[0]===10||balls[0]+balls[1]===10?3:2);
}
function readCell(rgb,w,h,limit){let best=null;const candidates=new Map();for(const m of masks(rgb,w,h)){const gs=recognize(m,w,h);if(!gs.length||gs.length>limit)continue;const known=gs.filter(g=>g.ch!=='?').length;const marks=gs.map(g=>g.ch).join('');const score=gs.reduce((s,g)=>s+(g.ch==='?'?-.85:g.p),0)/gs.length+.25*Number(legal(marks,limit===3));if(!known)continue;const c=candidates.get(marks)||{marks,score:0,shapes:0,n:0};c.n++;c.score=Math.max(c.score,score);c.shapes=Math.max(c.shapes,gs.filter(g=>g.shape).length);candidates.set(marks,c);}for(const c of candidates.values()){c.rank=c.score+Math.min(c.n,3)*.08;if(!best||c.rank>best.rank)best=c;}return best||{marks:'',score:0,shapes:0,rank:0,n:0};}
function slice(rgb,w,x,y,ww,hh){const a=new Uint8Array(ww*hh*4);for(let j=0;j<hh;j++)a.set(rgb.subarray(((y+j)*w+x)*4,((y+j)*w+x+ww)*4),j*ww*4);return a;}
function readRow(rgb,w,h){const grid=detectGrid(rgb,w,h);if(!grid)return {grid:null,marks:Array(10).fill(''),shapes:0};let best=null;
  // Candidate mark-band heights accommodate some blank padding, but never select the lower totals row by itself.
  for(const [a,b] of [[.015,.42],[.015,.55],[.07,.48],[.10,.60],[.17,.60]]){
    const read=[];for(let i=0;i<10;i++){const margin=Math.max(1,Math.round((grid.edges[i+1]-grid.edges[i])*.025));let x=grid.edges[i]+margin,r=grid.edges[i+1]-margin;const top=Math.round(h*a),bottom=Math.round(h*b);if(r-x<3||bottom-top<5){read.push({marks:'',shapes:0,rank:0});continue;}read.push(readCell(slice(rgb,w,x,top,r-x,bottom-top),r-x,bottom-top,i===9?3:2));}
    const count=read.filter((r,i)=>legal(r.marks,i===9)).length;
    const rank=count*1.3+read.reduce((s,r)=>s+(r.rank||0),0);
    if(!best||rank>best.rank)best={read,rank,band:[a,b],count};
  }
  return {grid,band:best.band,legalFrames:best.count,marks:best.read.map(r=>r.marks),shapes:best.read.reduce((s,r)=>s+r.shapes,0)};}
module.exports={detectGrid,masks,graphical,recognize,readCell,readRow,legal};

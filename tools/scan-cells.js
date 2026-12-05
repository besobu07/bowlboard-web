/* Developer-only cell reader prototype. The caller supplies frame boundaries and mark-band height.
 * Local Otsu threshold and polarity per cell. Uncertain glyphs remain '?' (not guessed rolls). */
(function(global){
'use strict';
const G=typeof module!=='undefined'&&module.exports?require('../js/glyphs.js'):global.BBGlyphs;
function maskCell(rgba,W,H){
  if(!Number.isInteger(W)||!Number.isInteger(H)||W<2||H<2||W*H>3000000||rgba.length!==W*H*4)throw Error('Invalid cell dimensions');
  const hist=new Uint32Array(256),grey=new Uint8Array(W*H);let sum=0;
  for(let i=0;i<grey.length;i++){const j=i*4,v=Math.round(.299*rgba[j]+.587*rgba[j+1]+.114*rgba[j+2]);grey[i]=v;hist[v]++;sum+=v;}
  let n=0,s=0,best=-1,t=0;
  for(let k=0;k<256;k++){n+=hist[k];s+=k*hist[k];if(!n||n===grey.length)continue;const d=s/n-(sum-s)/(grey.length-n),v=n*(grey.length-n)*d*d;if(v>best){best=v;t=k;}}
  if(best<=0)return new Uint8Array(W*H);
  let below=0;for(let i=0;i<grey.length;i++)if(grey[i]<=t)below++;
  const dark=below>grey.length/2,mask=new Uint8Array(grey.length);
  for(let i=0;i<grey.length;i++)mask[i]=dark?+(grey[i]>t):+(grey[i]<=t);
  return mask;
}
function recognizeCell(rgba,W,H){
  const mask=maskCell(rgba,W,H),lab=G.label(mask,W,H);
  const candidates=lab.boxes.slice(1).filter(b=>b.area>=Math.max(5,W*H*.002)&&b.h>=H*.06&&b.w>=W*.015&&!(b.w>W*.9||b.h>H*.96&&b.w<W*.07));
  const tall=candidates.filter(b=>b.h>=H*.38&&b.w/b.h<=2.2);
  const heights=tall.map(b=>b.h).sort((a,b)=>a-b),mh=heights.length?heights[heights.length>>1]:H*.75;
  return candidates.sort((a,b)=>a.x0-b.x0).map(b=>{
    const bits=new Uint8Array(b.w*b.h);for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++)bits[y*b.w+x]=+(lab.lab[(b.y0+y)*W+b.x0+x]===b.id);
    if(b.h<mh*.32&&b.w>b.h*1.15&&b.w<mh*.8&&b.h>=H*.06)return {ch:'-',p:.65};
    if(b.h<mh*.45||b.w/b.h>2.2)return {ch:'?',p:0};
    const r=G.classify(bits,b.w,b.h,b.h/mh);return {ch:r.p>=.75&&r.ch!=='?'?r.ch:'?',p:r.p};
  });
}
const api={maskCell,recognizeCell};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.BBCells=api;
})(typeof window!=='undefined'?window:globalThis);

/* Experimental, developer-only perspective normalization. Four manually selected corners,
 * clockwise TL, TR, BR, BL in normalized original-image coordinates. No automatic detection. */
(function(global){
'use strict';
function homography(q){
  if(!Array.isArray(q)||q.length!==4||q.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1))) throw Error('Expected four normalized corners');
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
  if(q.some((p,i)=>cross(p,q[(i+1)%4],q[(i+2)%4])<=1e-6))throw Error('Corners must form a clockwise convex quadrilateral');
  const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q;
  const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
  const det=dx1*dy2-dx2*dy1;
  if(Math.abs(det)<1e-8)throw Error('Degenerate quadrilateral');
  const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
  if(Math.min(1,1+g,1+h,1+g+h)<.05)throw Error('Excessive perspective');
  const a=x1-x0+g*x1,b=x3-x0+h*x3,c=x0,d=y1-y0+g*y1,e=y3-y0+h*y3,f=y0;
  return (u,v)=>{const z=1+g*u+h*v;return [(a*u+b*v+c)/z,(d*u+e*v+f)/z];};
}
function rectify(src,W,H,q,w,h){
  if(!Number.isInteger(W)||!Number.isInteger(H)||W<2||H<2||src.length!==W*H*4||!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w*h>3000000)throw Error('Invalid image dimensions');
  const map=homography(q),out=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const [u,v]=map(x/(w-1),y/(h-1)),sx=Math.max(0,Math.min(W-1,u*(W-1))),sy=Math.max(0,Math.min(H-1,v*(H-1)));
    const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(x0+1,W-1),y1=Math.min(y0+1,H-1),fx=sx-x0,fy=sy-y0;
    for(let k=0;k<4;k++)out[(y*w+x)*4+k]=(1-fy)*((1-fx)*src[(y0*W+x0)*4+k]+fx*src[(y0*W+x1)*4+k])+fy*((1-fx)*src[(y1*W+x0)*4+k]+fx*src[(y1*W+x1)*4+k]);
  }
  return out;
}
const api={homography,rectify};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.BBRectify=api;
})(typeof window!=='undefined'?window:globalThis);

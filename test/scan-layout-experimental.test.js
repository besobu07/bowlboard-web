'use strict';
const assert=require('node:assert/strict'),L=require('../tools/scan-layout-experimental.js');let n=0;const check=(b,m)=>{assert.ok(b,m);n++;};
const w=620,h=84,rgba=new Uint8Array(w*h*4).fill(255);for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(Array.from({length:11},(_,i)=>10+60*i).some(z=>Math.abs(x-z)<=1)){let k=(y*w+x)*4;rgba[k]=rgba[k+1]=rgba[k+2]=0;}}
let g=L.detectGrid(rgba,w,h);console.log(g);check(g&&g.hits===9,'nine persistent internal edges');check(g.edges.slice(1,10).every((v,i)=>Math.abs(v-(70+60*i))<=4),'known grid positions');check(L.detectGrid(new Uint8Array(w*h*4),w,h)===null,'blank row rejected');
function shape(fn,w=32,h=32){return Uint8Array.from({length:w*h},(_,i)=>+fn((i%w+.5)/w,(Math.floor(i/w)+.5)/h));}
check(L.graphical(shape((x,y)=>Math.abs(y-.5)<=Math.abs(x-.5)),32,32)?.ch==='X','bow-tie');check(L.graphical(shape((x,y)=>y>=1-x),32,32)?.ch==='/','triangle');check(!L.graphical(shape(()=>true),32,32),'solid square rejected');check(!L.graphical(shape((x,y)=>Math.abs(x-y)<.08),32,32),'thin slash not graphical');check(!L.graphical(shape((x,y)=>Math.hypot(x-.5,y-.5)<.48&&Math.hypot(x-.5,y-.5)>.30),32,32),'ring rejected');
for(const [m,last,v] of [['X',false,true],['9/',false,true],['--',false,true],['X9/',true,true],['XX9',true,true],['9//',true,false],['9X',false,false],['X/',true,false],['?',false,false],['9',false,false]])check(L.legal(m,last)===v,'legality '+m);
console.log(n+' checks passed');

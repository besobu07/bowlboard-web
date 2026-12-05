/* Developer-only model comparison; no app integration. */
'use strict';
const S=require(process.env.BB_SCAN||'../js/scan.js'),Q=require(process.env.BB_SCORE||'../js/score.js');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const full=(a,b)=>Array.isArray(a)&&a.length===10&&eq(a,b);
function cumulative(m){if(!Array.isArray(m)||m.length!==10)return null;const d=S.emptyDraft();for(let i=0;i<10;i++){if(!/^[1-9XF/-]{1,3}$/.test(m[i]))return null;for(let j=0;j<m[i].length;j++)if(!S.enter(d,i,j,m[i][j]).ok)return null;if(S.marks(d,i).join('')!==m[i])return null;}const c=S.check(d);return c.ok&&c.complete?Q.computeScore(c.game).cumulative:null;}
function select(original,candidate,ocr=[]){
 const empty=reason=>({marks:Array(10).fill(''),flags:Array(10).fill('low'),corroborated:false,source:'none',reason});
 if(original.competing||candidate.competing||ocr.some(r=>r.competing))return empty('competing-rows');
 const rows=[{...original,source:'original'},{...candidate,source:'candidate'}];
 for(const r of rows){r.cum=r.complete?cumulative(r.marks):null;r.nativeExact=r.cum?ocr.filter(o=>full(o.totals,r.cum)).length:0;}
 const [a,b]=rows;
 // Two neural models on the same pixels are correlated, not independent proof.
 // A full ten-total match is required. Newly selected candidate games need a separate OCR match.
 const eligible=rows.filter(r=>r.cum&&(r.source==='original'?full(r.totals,r.cum):r.nativeExact>=1));
 const conflicts=eligible.length>1&&!eq(eligible[0].marks,eligible[1].marks);
 const accepted=!conflicts?eligible[0]:null;
 if(accepted)return {marks:accepted.marks.slice(),flags:accepted.marks.map((m,i)=>accepted.source==='original'&&a.flags[i]==='good'&&b.marks[i]===m&&b.flags[i]==='good'?'good':'low'),corroborated:true,source:accepted.source,reason:accepted.source==='original'?'original-full-totals':'candidate-native-full-totals'};
 // Retain a useful partial reading. Never make an unsupported complete draft saveable.
 const partial=rows.filter(r=>!r.complete);
 const r=partial[0]||a;
 return {marks:r.marks.slice(),flags:r.marks.map(()=> 'low'),corroborated:false,source:r.source,reason:conflicts?'conflicting-games':r.complete?'unverified-complete-preview':'partial-review'};
}
module.exports={select,cumulative};

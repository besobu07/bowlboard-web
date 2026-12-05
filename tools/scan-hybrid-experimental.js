/* Experimental developer-only hybrid. A legal game is not proof of a correct read. */
'use strict';
const S=require(process.env.BB_SCAN||'../js/scan.js');
const clone=d=>JSON.parse(JSON.stringify(d));
const marks=d=>d.balls.map((_,i)=>S.marks(d,i).join(''));
const exactTotals=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===10&&b.length===10&&a.every((v,i)=>v===b[i]);
function cell(m,i){
 if(typeof m!=='string'||!/^[1-9XF/-]{1,3}$/.test(m))return null;
 const d=S.emptyDraft();
 for(let j=0;j<m.length;j++)if(!S.enter(d,i,j,m[j]).ok)return null;
 if(!S.frameDone(d.balls[i],i)||marks(d)[i]!==m)return null;
 return {balls:d.balls[i],fouls:d.fouls[i]};
}
function hybrid(glyphLines,ocrLines,spatial){
 const g=S.read(glyphLines),ocr=ocrLines.map(ls=>S.read(ls)),combined=S.read(S.combinePasses([glyphLines,...ocrLines]).lines);
 const empty=why=>({draft:S.emptyDraft(),totals:[],status:why,reviewRequired:true,used:[]});
 if(g.competingRows)return empty('competing-rows');
 const finish=(d,totals,status,used=[])=>({draft:d,totals,status,reviewRequired:true,used});
 const checked=r=>{const c=S.check(r.draft);return c.ok&&c.complete;};
 if(g.confirmed&&checked(g))return finish(clone(g.draft),g.totals,'glyph-totals-agree');
 if(combined.competingRows||ocr.some(r=>r.competingRows))return empty('competing-rows');
 const full=ocr.filter(r=>r.confirmed&&checked(r)&&exactTotals(r.totals,g.totals));
 if(full.length&&full.every(r=>marks(r.draft).join(' ')===marks(full[0].draft).join(' ')))return finish(clone(full[0].draft),g.totals,'ocr-cross-engine-totals');
 // Use the sequence reader's candidate ranking, but retain the original partial draft unless full totals support a change.
 let base=g,why='glyph-partial';
 const c=S.check(g.draft),mismatch=c.ok&&c.complete&&g.totals.length===10&&c.total!==g.totals[9];
 const repeated=ocr.filter(r=>exactTotals(r.totals,combined.totals)).length>=2;
 const supported=exactTotals(combined.totals,g.totals)||(g.totals.length!==10&&repeated);
 if(supported&&!checked(combined)&&(mismatch||combined.detail.chosen!==g.detail.chosen)){base=combined;why=mismatch?'score-conflict-partial':'corroborated-totals-partial';}
 // A spatial read may fill an empty/partial frame only with a separately read sequence anchor.
 const d=clone(base.draft),used=[];const bm=marks(d);
 if(spatial&&spatial.grid&&spatial.grid.hits>=8&&Array.isArray(spatial.marks)&&spatial.marks.length===10){
  const sm=spatial.marks,anchors=bm.map((m,i)=>cell(m,i)&&m===sm[i]?i:-1).filter(i=>i>=0);
  if(anchors.length>=3&&anchors[anchors.length-1]-anchors[0]>=5&&new Set(anchors.map(i=>bm[i])).size>=2){
   for(let i=0;i<10;i++){
    if(cell(bm[i],i))continue;
    const f=cell(sm[i],i);if(!f)continue;
    // Corroboration from at least one separate OCR pass; spatial output is never enough alone.
    if(!ocr.some(r=>!r.fitted&&marks(r.draft)[i]===sm[i]))continue;
    d.balls[i]=f.balls;d.fouls[i]=f.fouls;d.flags[i]='low';used.push(i);
   }
  }
 }
 // No uncorroborated hybrid game may be presented as complete. Keep the partial original if mixing fills all boxes without exact totals.
 const final=S.check(d);
 if(used.length&&final.ok&&final.complete){const sc=require(process.env.BB_SCORE||'../js/score.js').computeScore(final.game).cumulative;if(!exactTotals(sc,g.totals)||!ocr.some(r=>exactTotals(r.totals,g.totals))){used.forEach(i=>{d.balls[i]=base.draft.balls[i].slice();d.fouls[i]=base.draft.fouls[i].slice();d.flags[i]=base.draft.flags[i];});used.length=0;}}
 // Unverified or contradictory marks never appear green. Existing UI verification is still required.
 d.flags=d.flags.map((f,i)=>d.balls[i].length?(f==='bad'?'bad':'low'):f);
 return finish(d,g.totals,used.length?'spatial-corroborated':why,used);
}
module.exports={hybrid,cell,exactTotals};

// Node tests for the lane-screen scan draft and the tap-a-frame keypad. Run: node test_scan.js
const S = require('../js/score.js');
const T = require('../js/scan.js');

let pass = 0, fail = 0;
function eq(actual, expected, name) {
  const ok = typeof expected === 'object' ? JSON.stringify(actual) === JSON.stringify(expected) : actual === expected;
  if (ok) pass++; else { fail++; console.log('FAIL', name, '- expected', JSON.stringify(expected), 'got', JSON.stringify(actual)); }
}
const draft = text => T.draftFromSyms(T.parseText(text).syms);
// fake Tesseract output: words of symbols with confidences
const ocr = words => ({ lines: [{ words: words.map(w => ({ text: w.map(s => s[0]).join(''), symbols: w.map(s => ({ text: s[0], confidence: s[1] })) })) }] });

// ---------- a clean read ----------
{
  const d = draft('9 / X 9 / X 9 / X 9 / X 9 / X 9 /');
  eq(d.balls, [[9, 1], [10], [9, 1], [10], [9, 1], [10], [9, 1], [10], [9, 1], [10, 9, 1]], 'Dutch 200 read box by box');
  const r = T.check(d);
  eq([r.ok, r.complete, r.total], [true, true, 200], 'Dutch 200 checks out at 200');
  eq(d.flags.every(f => f === 'low'), true, 'text-only reads (no confidence) are all marked to check');
  const p = T.parseText('X 9/ X 9/ X 9/ X 9/ X 9/X\n20 40 60 80 100 120 140 160 180 200');
  eq(p.totals, [20, 40, 60, 80, 100, 120, 140, 160, 180, 200], 'running-total row recognised, not read as pins');
  eq(T.check(T.draftFromSyms(p.syms)).total, 200, 'marks row still reads to 200');
}

// ---------- 10th frame shapes ----------
{
  const pre = '- - - - - - - - - - - - - - - - - - ';
  eq(draft(pre + 'X 8 /').balls[9], [10, 8, 2], '10th X 8 /');
  eq(draft(pre + '8 / X').balls[9], [8, 2, 10], '10th 8 / X');
  eq(draft(pre + 'X X X').balls[9], [10, 10, 10], '10th X X X');
  eq(draft(pre + '7 2 9').balls[9], [7, 2], 'open 10th stops at two balls');
  eq(T.marks(draft(pre + 'X 8 /'), 9), ['X', '8', '/'], 'marks shown as the sheet shows them');
}

// ---------- fouls stay fouls ----------
{
  const d = draft('F / X X X X X X X X X 8 /');
  eq([d.balls[0], d.fouls[0]], [[0, 10], [true, false]], 'F/ is a foul then a spare');
  const r = T.check(d);
  eq(S.computeScore(r.game).marks[0].join(''), 'F/', 'F/ not promoted to a strike');
  eq(S.pinStats([r.game]).strikes, 9, 'the foul frame adds no strike (nine strikes: frames 2 to 9 and the first ball of the tenth)');
  eq(T.marks(d, 0), ['F', '/'], 'editor shows F and /');
}

// ---------- impossible and unclear marks ----------
{
  const d = draft('7 5 X 9 / X');
  eq(d.balls.slice(0, 4), [[7, ''], [10], [9, 1], [10]], 'a 5 after a 7 is blanked, and later frames stay in place');
  eq(d.flags[0], 'bad', 'the frame with the impossible ball is flagged');
  const r = T.check(d);
  eq([r.ok, r.frame, r.error], [false, 0, 'Frame 1: fill in ball 2.'], 'the draft cannot be saved until it is fixed');
  eq(draft('/ X X X').flags[0], 'bad', 'a spare mark on a fresh rack is flagged');
  eq(draft('- - - - - - - - - - - - - - - - - - 7 2 3').balls[9], [7, 2], 'extra marks after an open 10th are ignored');

  const lines = T.linesFromOCR(ocr([[['9', 96], ['/', 95]], [['X', 70]], [['8', 40], ['1', 97]]]));
  const d2 = T.draftFromSyms(T.parseLines(lines).syms);
  eq(d2.balls.slice(0, 3), [[9, 1], [10], ['', 1]], 'very low confidence box left blank (the next mark keeps its box)');
  eq(d2.flags.slice(0, 3), ['good', 'low', 'low'], 'clear = green, unsure = amber');
  eq(T.check(d2).ok, false, 'blank box blocks saving');
}

// ---------- keypad ----------
{
  const d = T.emptyDraft();
  eq(T.keysFor(d, 0, 0).X, true, 'fresh rack: strike allowed');
  eq(T.keysFor(d, 0, 0).spare, false, 'fresh rack: no spare');
  let r = T.enter(d, 0, 0, '7');
  eq(r.next, { i: 0, j: 1 }, 'after a 7, still in frame 1');
  const k = T.keysFor(d, 0, 1);
  eq([k.X, k.spare, k.digits], [false, true, [1, 2]], 'after a 7 only 1, 2, a miss, a foul or a spare');
  eq(T.enter(d, 0, 1, '5').ok, false, 'a 5 after a 7 is refused');
  r = T.enter(d, 0, 1, '/');
  eq([d.balls[0], r.next], [[7, 3], { i: 1, j: 0 }], 'spare fills in 3 and moves on');
  r = T.enter(d, 1, 0, 'X');
  eq(r.next, { i: 2, j: 0 }, 'a strike moves straight to the next frame');
  // retype a finished frame: later balls in that frame are cleared
  T.enter(d, 0, 0, '9');
  eq(d.balls[0], [9], 'retyping ball 1 clears ball 2');
  // 10th frame
  const t = T.fromFrames(Array(9).fill({ balls: [0, 0] }).concat([{ balls: [] }]));
  T.enter(t, 9, 0, 'X');
  eq(T.keysFor(t, 9, 1).X, true, '10th after a strike: fresh rack');
  T.enter(t, 9, 1, '8');
  eq([T.keysFor(t, 9, 2).digits, T.keysFor(t, 9, 2).spare], [[1], true], '10th X 8: only 1, a miss or a spare');
  r = T.enter(t, 9, 2, '/');
  eq([t.balls[9], r.next, T.check(t).total], [[10, 8, 2], null, 20], '10th X 8 / finishes the game');
  const o = T.fromFrames(Array(9).fill({ balls: [0, 0] }).concat([{ balls: [7, 2] }]));
  eq(T.keysFor(o, 9, 2), null, 'no fill ball after an open 10th');
  eq(T.enter(o, 9, 2, '5').ok, false, 'fill ball refused after an open 10th');
  // blanks are found first
  const b = T.fromFrames(Array(10).fill({ balls: [0, 0] }));
  b.balls[4] = ['', 3];
  eq(T.nextBox(b, 0), { i: 4, j: 0 }, 'the keypad goes to the first blank box');
  // foul key
  const f = T.emptyDraft();
  T.enter(f, 0, 0, 'F');
  eq([f.balls[0], f.fouls[0], T.keysFor(f, 0, 1).spare], [[0], [true], true], 'foul counts 0; a spare is still possible');
}

// ---------- marks that explain most of the totals are kept ----------
{
  const marks = 'X 9 / 7 2 X X 5 3 X 7 2 X 8 1';
  let r = T.read([{ text: marks, confs: null }, { text: '20 37 46 71 89 97 6 125 144 153', confs: null }]);
  eq([r.mostly, r.confirmed, r.fitted, r.agree, T.check(r.draft).total], [true, false, false, 9, 153], 'one total misread: the marks are kept (9 of 10 match)');
  eq(r.draft.flags.filter(f => f === 'low').length, 10, 'mostly: unknown mark confidence stays amber even when totals match');
  r = T.read([{ text: marks, confs: null }, { text: '20 37 46 71 89 97 125 144 153 153', confs: null }]);
  eq([r.mostly, r.fitted, r.agree, T.check(r.draft).total], [true, false, 9, 153], 'one total dropped and the last repeated: still kept');
  r = T.read([{ text: marks + ' 258', confs: null }, { text: '20 37 46 71 89 97 116 125 144 153', confs: null }]);
  eq([r.confirmed, T.check(r.draft).total], [true, 153], 'exact agreement is still the best case');
  r = T.read([{ text: marks, confs: null }, { text: '20 37 46 99 89 97 120 130 144 163', confs: null }]);
  eq(r.mostly, false, 'fewer than 8 totals matching: marks are not trusted on that alone');
}

// Phase 1: mathematical agreement is not proof of actual marks.
{
  const totals = '9 18 27 36 45 54 63 72 81 90';
  let r = T.readText(Array(10).fill('1 8').join(' ') + '\n' + totals);
  eq(r.confirmed, true, 'matching totals remain an independent agreement signal');
  eq(r.draft.flags.every(f => f === 'low'), true, 'unknown recognition stays amber');
  r = T.readText('10 20 30 40 50 60 70 80 90 100');
  eq([r.fitted, r.detail.fitRejected, T.check(r.draft).complete], [false, true, false], 'ambiguous totals alone cannot invent rolls');
  r = T.readText('X X X X X X X X X X X\n30 60 90 120 150 180 210 240 270 300');
  eq([r.fitted, r.detail.unique, T.check(r.draft).total], [true,true,300], 'unique low-cost perfect-game recovery retained');
  eq(r.draft.flags[9], 'low', 'inferred strike requires review');
  r = T.readText('30 60 90 120 150 180 210 240 270 300');
  eq([r.fitted,r.detail.fitRejected], [false,true], 'totals alone cannot invent marks even when unique');
  r = T.readText(Array(10).fill('1 8').join(' ') + '\n30 60 90 120 150 180 210 240 270 300');
  eq([r.fitted,r.detail.fitRejected,r.detail.cost > T.FIT_MAX], [false,true,true], 'high-cost unique reconstruction rejected');
}
{
 const row = 'X X X X X X X X X X X X';
 const totals = '30 60 90 120 150 180 210 240 270 300';
 const other = Array(10).fill('8 1').join(' ');
 const otherTotals = '9 18 27 36 45 54 63 72 81 90';
 eq(T.readText(row+'\n'+totals+'\n'+other+'\n'+otherTotals).competingRows,true,'two complete rows require recrop');
 eq(T.readText(row+'\n'+totals+'\n'+Array(8).fill('8 1').join(' ')).competingRows,true,'nearly complete competing row requires recrop');
 eq(T.read(T.combinePasses([[row,totals],[row,totals]]).lines).competingRows,false,'independent passes are not competing players');
 eq(T.read(T.combinePasses([[row],[totals]]).lines).totals,[],'totals cannot be borrowed across OCR passes');
}
// Beta candidate: physical frame positioning, without replacing complete games.
{
 const row=[];
 const put=(ch,x,y,w=16,h=40)=>row.push({ch,p:.99,x0:x,y0:y,x1:x+w,y1:y+h});
 for(let i=0;i<10;i++){
  const center=50+i*100+(i===9?20:0),txt=String((i+1)*30);
  [...txt].forEach((ch,j)=>put(ch,center-txt.length*10+j*20,110));
  if(i!==3)for(let j=0;j<(i===9?3:1);j++)put('X',i===9?center-10+(j-1)*21:center-8,45);
 }
 const sp=T.anchorPositioned(row,1050,180);
 eq(!!sp,true,'score anchor layout found');
 eq(sp.totals,[30,60,90,120,150,180,210,240,270,300],'score groups positioned');
 eq(sp.draft.balls[3],[],'missing mark stays missing');
 eq(sp.draft.balls[4],[10],'later strike remains positioned');
 eq(sp.draft.balls[9],[10,10,10],'wider tenth frame');
 const d=T.emptyDraft();[0,1,2].forEach(i=>{d.balls[i]=[10];d.fouls[i]=[false];d.flags[i]='good';});
 const seq={draft:d,totals:sp.totals,confirmed:false,mostly:false,competingRows:false,detail:{}};
 const chosen=T.chooseAnchor(seq,sp);
 eq(chosen.detail.spatialPreview,true,'well anchored partial preview selected');
 eq(chosen.draft.flags.includes('good'),false,'spatial preview not marked green');
 eq(!!(T.check(chosen.draft).ok&&T.check(chosen.draft).complete),false,'preview remains incomplete');
 eq(T.chooseAnchor({...seq,competingRows:true},sp).detail.spatialPreview,undefined,'competing player wins over preview');
 eq(T.chooseAnchor({...seq,totals:[]},sp).detail.spatialPreview,undefined,'requires cumulative corroboration');
 eq(T.chooseAnchor({...seq,confirmed:true},sp).detail.spatialPreview,undefined,'confirmed sequence unchanged');
 const full=T.readText('X X X X X X X X X X X X');
 eq(T.chooseAnchor(full,sp).draft.balls,full.draft.balls,'complete sequence unchanged');
 const all=T.emptyDraft();for(let i=0;i<10;i++){all.balls[i]=i===9?[10,10,10]:[10];all.fouls[i]=all.balls[i].map(()=>false);}
 eq(T.chooseAnchor(seq,{draft:all,totals:sp.totals}).detail.spatialPreview,undefined,'spatial alone cannot complete a game');
 eq(T.anchorPositioned([],1050,180),null,'blank input has no layout');
}
// Known contradictory 103-point draft; detected score 133.
{
 const row='X X 065 X 1 045 X 2 - X 6 2';
 const totals='30 56 74 82 94 96 103 115 117 133';
 const r=T.read([{text:row,confs:[100,null,100,null,75,99,87,null,95,null,100,null,85,100,94,null,96,null,100,null,60,null,97,null,99,null,100]},{text:totals}]);
 eq(T.check(r.draft).total,103,'contradictory draft reproduced');
 eq(r.detail.scoreConflict,true,'detected score contradiction flagged');
 eq(r.draft.flags.includes('good'),false,'contradictory draft cannot show green');
 eq([r.confirmed,r.mostly],[false,false],'contradiction cannot short circuit OCR fallback');
 eq(r.totals[9],133,'detected score retained for review');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

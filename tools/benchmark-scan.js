// Developer-only benchmark: actual file upload, preprocessing, glyph engine, parser and review UI.
// No mocks, no external network, no account, no production changes. Run from repository root.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = path.resolve(__dirname,'..');
const cli = process.argv.slice(2);
function arg(name) { const i=cli.indexOf(name); if(i<0)return null; if(!cli[i+1])throw Error('Missing value for '+name); return cli[i+1]; }
const manifestPath=arg('--manifest'), outPath=arg('--out');
const synthetic=!manifestPath;
const browserOCR=cli.includes('--browser-ocr');
const modelPath=arg('--model');
const candidate=modelPath?JSON.parse(fs.readFileSync(modelPath,'utf8')):null;
if(candidate){
  assert.deepEqual([candidate.gw,candidate.gh,candidate.nin,candidate.nh,candidate.classes],[12,18,218,96,'0123456789X/-F?']);
  for(const [k,n] of [['w1',218*96],['b1',96],['w2',96*15],['b2',15]])assert.ok(Array.isArray(candidate[k])&&candidate[k].length===n&&candidate[k].every(Number.isFinite),'Invalid candidate '+k);
}
if(browserOCR&&manifestPath)throw Error('Browser network mode is restricted to synthetic fixtures; private photos stay offline.');
const manifest=JSON.parse(fs.readFileSync(manifestPath || path.join(root,'test/fixtures/scan-benchmark.json'),'utf8'));
const fixtureRoot=manifestPath ? path.dirname(path.resolve(manifestPath)) : root;
const fixtures=manifest.fixtures;
assert.equal(manifest.version,1);
assert.ok(Array.isArray(fixtures)&&fixtures.length,'Nonempty fixture array required');
assert.equal(new Set(fixtures.map(f=>f.id)).size,fixtures.length,'Fixture ids must be unique');
// Independent reference scoring; the app's scoring output is NOT the answer key.
function truth(marks) {
  assert.ok(Array.isArray(marks)&&marks.length===10);
  const frames=marks.map((row,i)=>{
    assert.match(row,/^[0-9XF/-]{1,3}$/);
    let rack=10; const balls=[], fouls=[];
    for(let j=0;j<row.length;j++){
      const ch=row[j], n=ch==='X'?10:ch==='/'?rack:ch==='-'||ch==='F'?0:Number(ch);
      assert.ok(n>=0&&n<=rack && (ch!=='X'||rack===10) && (ch!=='/'||j>0&&rack<10 || ch==='/'&&j>0&&row[j-1]!=='X'),'Illegal mark '+row);
      balls.push(n);fouls.push(ch==='F');rack-=n;
      if(i===9 && (j===0&&n===10 || j===1&&(balls[0]+n===10||balls[0]===10&&n===10))) rack=10;
    }
    const [a,b]=balls;
    assert.equal(balls.length,i<9?(a===10?1:2):(a===10||a+b===10?3:2),'Incomplete frame '+row);
    return {balls,fouls};
  });
  const rolls=frames.flatMap(f=>f.balls);let offset=0,total=0;
  const totals=frames.map((f,i)=>{
    const [a,b]=f.balls;
    total+=i===9?f.balls.reduce((x,y)=>x+y,0):a===10?10+rolls[offset+1]+rolls[offset+2]:a+b===10?10+rolls[offset+2]:a+b;
    offset+=f.balls.length;return total;
  });
  return {frames,totals,total};
}
for(const f of fixtures){
 assert.ok(typeof f.id==='string'&&f.id.length&&typeof f.condition==='string');
 if(!synthetic)assert.ok(typeof f.image==='string','Real fixture requires image path');
 if(!f.unreadable||f.marks){const t=truth(f.marks);if(f.total!=null)assert.equal(f.total,t.total,f.id);}
 if(f.crop){const {x,y,w,h}=f.crop;assert.ok([x,y,w,h].every(Number.isFinite)&&x>=0&&y>=0&&w>0&&h>0&&x+w<=1.000001&&y+h<=1.000001,'Invalid crop '+f.id);}
}
function svgFor(f) {
 const W=1600,H=f.condition==='multi-player'?600:300;
 const dark=f.condition==='dark',bg=dark?'#17364e':'#fafafa',fg=dark?'#fff':'#161616',line=dark?'#c4d0da':'#414141';
 const font=f.condition==='font'?'DejaVu Sans Mono':'DejaVu Sans';
 if(!f.marks)return '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="300"><rect width="1600" height="300" fill="white"/></svg>';
 function row(marks,y){
   const totals=truth(marks).totals;
   let s='<g transform="translate(0 '+y+')"><rect width="1600" height="300" fill="'+bg+'"/>';
   for(let i=0;i<=10;i++)s+='<path d="M'+(45+i*150)+' 0v300" stroke="'+line+'" stroke-width="5"/>';
   s+='<path d="M0 3H1600M0 145H1600M0 297H1600" stroke="'+line+'" stroke-width="5"/>';
   for(let i=0;i<10;i++){
     const x=120+i*150;
     const v=marks[i].split('').join(' ');
     const size=v.length>3?52:70;
     s+='<text x="'+x+'" y="108" text-anchor="middle" font-family="'+font+'" font-size="'+size+'" font-weight="bold" fill="'+fg+'" textLength="'+Math.min(125,v.length*33)+'" lengthAdjust="spacingAndGlyphs">'+v+'</text>';
     s+='<text x="'+x+'" y="255" text-anchor="middle" font-family="'+font+'" font-size="78" font-weight="bold" fill="'+fg+'" textLength="'+(String(totals[i]).length*38)+'" lengthAdjust="spacingAndGlyphs">'+totals[i]+'</text>';
   }return s+'</g>';
 }
 let inner=row(f.marks,0);
 if(H===600)inner+=row(Array(9).fill('X').concat('XXX'),300);
 if(f.condition==='rotation')inner='<g transform="rotate(3 800 150)">'+inner+'</g>';
 if(f.condition==='glare')inner+='<defs><radialGradient id="g"><stop stop-color="white" stop-opacity=".85"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient></defs><ellipse cx="1050" cy="130" rx="340" ry="190" fill="url(#g)"/>';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'">'+inner+'</svg>';
}
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.webmanifest':'application/manifest+json','.woff':'font/woff','.txt':'text/plain'};
const server=http.createServer((req,res)=>{
 try{
   let p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(p.endsWith('/'))p+='index.html';
   const f=path.resolve(root,'.'+p);
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}
   res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
 }catch(e){res.writeHead(400);res.end();}
});
function summarize(rows){
 const eligible=rows.filter(x=>!x.unreadable), n=eligible.length;
 const sum=(a,k)=>a.reduce((v,r)=>v+(r[k]||0),0), ratio=(a,b)=>b?+(100*a/b).toFixed(2):null;
 const latency=rows.map(x=>x.ms).sort((a,b)=>a-b);
 const percentile=p=>latency.length?latency[Math.ceil(p*latency.length)-1]:null;
 return {cases:rows.length,readable:n,exactScorePct:ratio(sum(eligible,'scoreCorrect'),n),exactFramePct:ratio(sum(eligible,'correctFrames'),n*10),exactGamePct:ratio(sum(eligible,'gameCorrect'),n),greenPrecisionPct:ratio(sum(eligible,'greenCorrect'),sum(eligible,'green')),greenFrames:sum(eligible,'green'),rejectedReadable:eligible.filter(r=>!r.complete).length,unsafeCompleteUnreadable:rows.filter(r=>r.unreadable&&r.complete).length,meanFramesToCorrect:n?+(10-sum(eligible,'correctFrames')/n).toFixed(2):null,medianMs:percentile(.5),p95Ms:percentile(.95)};
}
const sumPasses=rows=>rows.reduce((n,r)=>n+(r.ocrPasses||0),0);
async function run(){
 let browser; const rows=[];
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch();
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
    const req=route.request(),url=req.url();
    if(req.method()!=='GET')return route.abort();
    if(url.startsWith(base)){
      if(candidate&&new URL(url).pathname.endsWith('/js/glyph-model.js'))return route.fulfill({contentType:'application/javascript',body:'window.BBGlyphModel='+JSON.stringify(candidate)+';'});
      return route.continue();
    }
    const u=new URL(url);
    if(browserOCR&&u.protocol==='https:'&&((u.hostname==='cdn.jsdelivr.net'&&/^\/npm\/(?:tesseract\.js(?:-core)?@|@tesseract\.js-data\/)/.test(u.pathname))||(u.hostname==='tessdata.projectnaptha.com'&&/\/eng\.traineddata(?:\.gz)?$/.test(u.pathname))))return route.continue();
    return route.abort();
  });
  const page=await ctx.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const f of fixtures){
   await page.goto(base);await page.waitForSelector('.tabbar');
   if(browserOCR)await page.waitForFunction(()=>typeof Tesseract!=='undefined'&&!!Tesseract.createWorker,{},{timeout:20000});
   await page.click('#homeNew');await page.click('.mode-card[data-mode="photo"]');await page.click('#ngStart');
   let bytes,name,mime;
   if(f.image){
     const file=path.resolve(fixtureRoot,f.image);bytes=fs.readFileSync(file);name=path.basename(file);
     mime=/\.png$/i.test(name)?'image/png':/\.webp$/i.test(name)?'image/webp':'image/jpeg';
   } else{
     const svg=svgFor(f);
     const data=await page.evaluate(async svg=>{
       const im=new Image();im.src='data:image/svg+xml;base64,'+btoa(svg);await im.decode();
       const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);return c.toDataURL('image/png').split(',')[1];
     },svg);
     bytes=Buffer.from(data,'base64');name=f.id+'.png';mime='image/png';
   }
   await page.setInputFiles('#photoPick',{name,mimeType:mime,buffer:bytes});
   await page.waitForFunction(()=>!!window.BBPhoto.img && !!document.querySelector('#cropWrap'));
   assert.ok(await page.isDisabled('#scanBtn'),'Unselected image must not scan: '+f.id);
   if(f.crop){ // supply a known crop as fixture input, not a prediction or automatic row selection
     await page.evaluate(c=>{BBPhoto.crop=c;BBPhoto.cropping=false;BB.RENDER.photo();},f.crop);
   }else await page.click('#confirmWhole');
   const started=Date.now();await page.click('#scanBtn');
   await page.waitForFunction(()=>!BBPhoto.scanning && !!BBPhoto.scan,{},{timeout:browserOCR?120000:30000});
   const result=await page.evaluate(()=>{
    const p=BBPhoto,d=p.draft,c=d?BBScan.check(d):null;
    return {balls:d?d.balls:null,fouls:d?d.fouls:null,flags:d?d.flags:[],complete:!!(c&&c.ok&&c.complete),total:c&&c.ok&&c.complete?c.total:null,proc:!!p.proc,frameAware:p.scan&&p.scan.detail&&p.scan.detail.frameAware||null,ocrPasses:(p.scan&&p.scan.passes||[]).filter(x=>x.label&&x.label!=='glyph reader').length,scanError:p.scan&&p.scan.error||null,saveDisabled:!document.querySelector('#savePhotoBtn')||document.querySelector('#savePhotoBtn').disabled};
   });
   const ms=Date.now()-started;
   assert.ok(result.proc,'Preprocessing must produce a mask: '+f.id);
   assert.equal(result.scanError,null,'Unexpected scan error: '+f.id);
   assert.ok(result.saveDisabled,'Unverified draft must not save: '+f.id);
   if(f.id==='blank')assert.ok(!result.complete,'Blank image must not produce a complete game');
   const t=f.marks?truth(f.marks):null;
   const correct=Array.from({length:10},(_,i)=>!!(t&&result.balls&&JSON.stringify(result.balls[i])===JSON.stringify(t.frames[i].balls)&&JSON.stringify(result.fouls[i])===JSON.stringify(t.frames[i].fouls)));
   const row={id:f.id,condition:f.condition,frameAware:result.frameAware,ocrPasses:result.ocrPasses,unreadable:!!f.unreadable,complete:result.complete,expectedScore:t?t.total:null,actualScore:result.total,scoreCorrect:!!(t&&result.complete&&result.total===t.total),correctFrames:correct.filter(Boolean).length,gameCorrect:result.complete&&correct.every(Boolean),green:result.flags.filter(x=>x==='good').length,greenCorrect:result.flags.filter((x,i)=>x==='good'&&correct[i]).length,ms};
   rows.push(row);console.log('CASE '+JSON.stringify(row));
  }
  assert.deepEqual(errors,[],'Browser page errors');
  if(browserOCR)assert.ok(rows.some(r=>r.ocrPasses>0),'No Tesseract.js recognition pass executed');
  const groups=Object.fromEntries([...new Set(rows.map(r=>r.condition))].map(k=>[k,summarize(rows.filter(r=>r.condition===k))]));
  const report={version:1,dataset:synthetic?'synthetic':'real-local',engine:browserOCR?'browser Tesseract.js + glyph reader; actual upload to review':'offline glyph-only; actual upload to review',model:candidate?'experimental override':'repository model',ocrPasses:sumPasses(rows),browser:browser.version(),summary:summarize(rows),groups,rows};
  console.log('BENCHMARK '+JSON.stringify(report));
  if(outPath){fs.mkdirSync(path.dirname(path.resolve(outPath)),{recursive:true});fs.writeFileSync(outPath,JSON.stringify(report,null,2)+'\n');}
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

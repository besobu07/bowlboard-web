'use strict';
// Requires a disposable, freshly initialized local Supabase instance. Never points at hosted projects.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const API=String(process.env.API_URL||''),anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY;
assert.match(API,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);assert.ok(anon&&service,'Local keys required');
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++;};const ok=x=>{assert.ok(x);n++;};
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.webmanifest':'application/manifest+json','.woff':'font/woff'};
const server=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.resolve(root,'.'+p);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);});
async function admin(method,p,body){const r=await fetch(API+'/auth/v1/admin/'+p,{method,headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(!r.ok)throw Error('Local admin request failed: '+r.status);return r.json();}
const emails=['bb-a-'+crypto.randomUUID()+'@example.invalid','bb-b-'+crypto.randomUUID()+'@example.invalid'];const pass=crypto.randomUUID()+'Aa9!';
async function main(){
 const a=await admin('POST','users',{email:emails[0],password:pass,email_confirm:true});
 const b=await admin('POST','users',{email:emails[1],password:pass,email_confirm:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';const browser=await chromium.launch();
 try{
  async function page(usage=false){const ctx=await browser.newContext({serviceWorkers:'block'});await ctx.route('**/*',route=>{const u=route.request().url();if(u===base+'js/config.js')return route.fulfill({contentType:'application/javascript',body:'window.BB_SUPABASE='+JSON.stringify({url:API,anonKey:anon})+';window.BB_USAGE='+JSON.stringify({enabled:usage,version:'1.3.1'})+';'});if(u.startsWith(base)||u.startsWith(API+'/'))return route.continue();return route.abort();});const p=await ctx.newPage();await p.goto(base+(usage?'?utm_source=reddit':''));await p.waitForFunction(()=>window.BBAccount&&window.BBStore);await p.evaluate(async()=>{await BBAccount.client.auth.getSession();});return p;}
  async function login(p,i){return p.evaluate(async ({email,pw})=>{await BBAccount.signIn(email,pw);return BBAccount.reconcileAfterLogin();},{email:emails[i],pw:pass});}
  async function settle(p){await p.waitForFunction(()=>!BBAccount.status().syncing&&BBAccount.status().phase==='ready'&&!BBAccount.status().dirty,{},{timeout:20000});}
  const p=await page();await p.evaluate(()=>{BBStore.state.games=[];BBStore.state.leagues=[];BBStore.state.centers=[];BBStore.state.balls=[];BBStore.state.profile={name:''};BBStore.save();});
  const initial=await login(p,0);ok(['uploaded-local','same','downloaded-cloud'].includes(initial.action));await settle(p);
  await p.evaluate(()=>{BBStore.state.profile.name='Disposable bowler A';BBStore.save();});await settle(p);
  const row=await p.evaluate(async()=>await BBAccount.fetchCloud());eq(row.data.profile.name,'Disposable bowler A');
  const q=await page();const result=await login(q,0);if(result.action==='conflict'){const r=await q.evaluate(cloud=>BBAccount.pullCloud(cloud),result.cloud);ok(r.found);}else ok(['downloaded-cloud','same'].includes(result.action));await settle(q);
  eq(await q.evaluate(()=>BBStore.state.profile.name),'Disposable bowler A');
  // Divergent revisions across two real sessions; old device cannot overwrite newer device.
  await p.evaluate(()=>{BBStore.state.profile.name='Latest A';BBStore.save();});await settle(p);
  await q.evaluate(()=>{BBStore.state.profile.name='Stale A';BBStore.save();});
  await q.waitForFunction(()=>BBAccount.status().phase==='conflict',{},{timeout:15000});
  eq((await p.evaluate(()=>BBAccount.fetchCloud())).data.profile.name,'Latest A');
  const stale=await q.evaluate(()=>BBAccount.pushCloud());eq(stale,false);
  const r=await page();await login(r,1);await settle(r);
  const foreign=await r.evaluate(async id=>{const result=await BBAccount.client.from('bowlboard_sync_v2').select('user_id').eq('user_id',id);return{data:result.data,error:!!result.error};},a.id);eq(foreign.error,false);eq(foreign.data,[]);
  const foreignWrite=await r.evaluate(async id=>{const result=await BBAccount.client.from('bowlboard_sync_v2').update({revision:99}).eq('user_id',id).select('user_id');return{data:result.data,error:!!result.error};},a.id);eq(foreignWrite.data,[]);
  await p.evaluate(()=>BBAccount.signOut());eq(await p.evaluate(()=>BBAccount.status().signedIn),false);
  const switched=await login(p,1);eq(switched.action,'foreign-owner');eq(await p.evaluate(()=>BBAccount.pushCloud()),false);
  // Delete only the disposable B account. Check old session cannot read or create a row.
  const old=await r.evaluate(async()=>{const s=await BBAccount.client.auth.getSession();return s.data.session.access_token;});
  eq(await r.evaluate(()=>BBAccount.deleteAccount()),true);eq(await r.evaluate(()=>BBAccount.status().signedIn),false);
  const own=await fetch(API+'/rest/v1/bowlboard_sync_v2?select=user_id&user_id=eq.'+b.id,{headers:{apikey:anon,Authorization:'Bearer '+old}});if(own.ok)eq(await own.json(),[]);else ok([401,403].includes(own.status));
  const reinsertion=await fetch(API+'/rest/v1/bowlboard_sync_v2',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+old,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({user_id:b.id,data:{games:[]},revision:1})});ok(!reinsertion.ok);
  // Consent UI and real anonymous PostgREST ingestion.
  const guest=await page(true);const usageStatuses=[];guest.on('response',async r=>{if(r.url().includes('/rest/v1/bowlboard_usage_daily')){usageStatuses.push(r.status());if(!r.ok()){try{const e=await r.json();usageStatuses.push(String(e.code||'unknown'));}catch{}}}});
  await guest.waitForSelector('#usageDecline');
  const readUsage=async()=>{const res=await fetch(API+'/rest/v1/bowlboard_usage_daily?select=*',{headers:{apikey:service,Authorization:'Bearer '+service}});ok(res.ok);return res.json();};
  eq((await readUsage()).length,0);
  await guest.click('#usageDecline');eq(await guest.evaluate(()=>BBUsage.allowed()),false);eq((await readUsage()).length,0);
  await guest.reload();await guest.waitForSelector('.tabbar');eq(await guest.locator('#usageAccept').count(),0);
  await guest.click('[data-nav="more"]');await guest.check('#usageConsent');await guest.waitForFunction(()=>BBUsage.allowed());
  // Wait for the real network write and daily deduplication.
  let rows=[];for(let i=0;i<30;i++){rows=await readUsage();if(rows.length)break;await new Promise(r=>setTimeout(r,200));}
  assert.equal(rows.length,1,'Expected one guest signal; HTTP statuses '+usageStatuses.join(','));n++;eq(rows[0].event_kind,'app_open');eq(rows[0].account_mode,'guest');eq(rows[0].campaign,'reddit');
  const receipt=await guest.evaluate(()=>BBUsage.receipts()[0]);eq(rows[0].deletion_hash,crypto.createHash('sha256').update(receipt).digest('hex'));
  eq(await guest.evaluate(()=>BBUsage.record('app_open')),false);
  eq(await guest.evaluate(()=>BBUsage.record('game_logged')),true);eq((await readUsage()).length,2);
  const publicRead=await fetch(API+'/rest/v1/bowlboard_usage_daily?select=*',{headers:{apikey:anon,Authorization:'Bearer '+anon}});ok(!publicRead.ok);
  await guest.uncheck('#usageConsent');eq(await guest.evaluate(()=>BBUsage.allowed()),false);eq(await guest.evaluate(()=>BBUsage.record('scan_attempt')),false);eq(await guest.evaluate(()=>BBUsage.receipts().length),1);eq((await readUsage()).length,2);
  console.log(n+' real local Supabase/browser assertions passed, including guest consent and ingestion');
 }finally{await browser.close();server.close();await admin('DELETE','users/'+a.id).catch(()=>{});await admin('DELETE','users/'+b.id).catch(()=>{});}
}
main().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;server.close();});

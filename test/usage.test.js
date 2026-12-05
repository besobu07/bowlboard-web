'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../js/usage.js'),'utf8');
function harness(enabled=true){
 const storage=new Map(),calls=[];let ids=0;
 const w={URL,BB_USAGE:{enabled,version:'1.3.1'},BB_SUPABASE:{url:'https://example.invalid',anonKey:'public-test'},BBAccount:{status:()=>({signedIn:false,email:'do-not-send@example.invalid'})},location:{href:'https://example.invalid/?utm_source=reddit&private=secret'},TextEncoder,crypto:{randomUUID:()=> (++ids===1?'12345678-1234-4234-9234-123456789abc':'87654321-4321-4321-8321-abcdef123456'),subtle:{digest:async(alg,bytes)=>{assert.equal(alg,'SHA-256');assert.equal(new TextDecoder().decode(bytes),'87654321-4321-4321-8321-abcdef123456');return new Uint8Array(32).fill(171).buffer;}}},navigator:{onLine:true},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},fetch:async(url,o)=>{calls.push({url,...o});return{ok:true,status:201};}};
 new Function('window',src)(w);return {w,calls,api:w.BBUsage,storage};
}
(async()=>{
 let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
 let h=harness(false);eq(h.api.enabled(),false);eq(h.api.setAllowed(true),false);eq(await h.api.record('app_open'),false);eq(h.calls.length,0);
 h=harness();eq(h.api.allowed(),false);eq(await h.api.record('app_open'),false);eq(h.storage.size,0);eq(h.api.setAllowed(true),true);eq(await h.api.record('app_open'),true);eq(await h.api.record('app_open'),false);
 const body=JSON.parse(h.calls[0].body);eq(Object.keys(body).sort(),['account_mode','app_version','browser_id','campaign','consent_version','deletion_hash','event_kind']);eq(body.deletion_hash,'ab'.repeat(32));eq(JSON.stringify(body).includes('87654321'),false);eq(h.api.receipts(),['87654321-4321-4321-8321-abcdef123456']);eq(body.campaign,'reddit');eq(body.account_mode,'guest');eq(h.calls[0].credentials,'omit');eq(h.calls[0].referrerPolicy,'no-referrer');eq(Object.keys(h.calls[0].headers).includes('Authorization'),false);eq(await h.api.record('secret'),false);
 eq(await h.api.record('game_logged'),true);eq(await h.api.record('game_logged'),false);
 h.w.navigator.onLine=false;eq(await h.api.record('scan_attempt'),false);h.w.navigator.onLine=true;eq(await h.api.record('scan_attempt'),true);
 eq(h.api.setAllowed(false),true);eq(h.api.allowed(),false);eq(await h.api.record('scan_review'),false);eq(h.storage.size,2);eq(h.api.shouldPrompt(),false);eq(h.api.receipts().length,1);eq(h.calls.length,3);
 h=harness();h.w.location.href='https://example.invalid/?utm_source=private-name';h.api.setAllowed(true);await h.api.record('app_open');eq(JSON.parse(h.calls[0].body).campaign,'other');
 h=harness();h.api.setAllowed(true);h.w.fetch=async()=>({ok:false,status:403});eq(await h.api.record('app_open'),false);h.w.fetch=async()=>({ok:false,status:409});eq(await h.api.record('app_open'),true);eq(await h.api.record('app_open'),false);
 h=harness();h.w.BB_SUPABASE.anonKey='eyJpublic.payload.signature';h.api.setAllowed(true);eq(await h.api.record('app_open'),true);eq(h.calls[0].headers.Authorization,'Bearer eyJpublic.payload.signature');
 console.log(n+' usage privacy assertions passed');
})().catch(e=>{console.error(e);process.exitCode=1;});

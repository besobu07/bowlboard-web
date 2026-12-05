/* Consent-gated daily activity indicators; no game or account details. */
(function(global){
'use strict';
const CHOICE='bowlboard.usage.choice.v1',RECEIPTS='bowlboard.usage.receipts.v1',KEY='bowlboard.usage.v1',cfg=global.BB_USAGE||{},events=new Set(['app_open','game_logged','scan_attempt','scan_review','feedback_prepared']),sources=new Set(['direct','reddit','x','facebook','league','other']);
const validId=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
const pending=new Set();
function receipts(){try{const a=JSON.parse(global.localStorage.getItem(RECEIPTS)||'[]');return Array.isArray(a)?a.filter(validId):[];}catch(e){return [];}}
function remember(code){try{const a=Array.from(new Set(receipts().concat(code)));global.localStorage.setItem(RECEIPTS,JSON.stringify(a));return receipts().includes(code);}catch(e){return false;}}
async function digest(code){const data=await global.crypto.subtle.digest('SHA-256',new global.TextEncoder().encode(code));return Array.from(new Uint8Array(data),v=>v.toString(16).padStart(2,'0')).join('');}
function read(){try{const x=JSON.parse(global.localStorage.getItem(KEY)||'null');return x&&x.allowed===true&&validId(x.id)&&validId(x.receipt)&&sources.has(x.source)?x:null;}catch(e){return null;}}
function write(x){try{global.localStorage.setItem(KEY,JSON.stringify(x));return true;}catch(e){return false;}}
function campaign(){try{const v=new global.URL(global.location.href).searchParams.get('utm_source');return !v?'direct':sources.has(v.toLowerCase())?v.toLowerCase():'other';}catch(e){return 'direct';}}
function enabled(){return cfg.enabled===true;}
function allowed(){return !!read();}
function shouldPrompt(){if(!enabled()||allowed())return false;try{return global.localStorage.getItem(CHOICE)!=='declined';}catch(e){return false;}}
function setAllowed(yes){if(!yes){try{global.localStorage.removeItem(KEY);global.localStorage.setItem(CHOICE,'declined');return !read();}catch(e){return false;}}if(!enabled())return false;if(read())return true;try{const id=global.crypto.randomUUID(),receipt=global.crypto.randomUUID();return id!==receipt&&validId(id)&&validId(receipt)&&remember(receipt)&&write({allowed:true,id,receipt,source:campaign(),day:'',sent:[]})&&!!read();}catch(e){return false;}}
function mode(){try{const a=global.BBAccount;return a?a.status().signedIn?'signed_in':'guest':'unknown';}catch(e){return 'unknown';}}
async function record(kind){
 if(!enabled()||!events.has(kind))return false;
 const x=read(),api=global.BB_SUPABASE||{},version=String(cfg.version||'1.3.1');if(!x||!api.url||!api.anonKey||!/^\d+\.\d+\.\d+$/.test(version))return false;
 if(global.navigator&&global.navigator.onLine===false)return false;
 const d=new Date().toISOString().slice(0,10),account=mode(),k=kind+':'+account,token=x.id+':'+d+':'+k;
 if((x.day===d&&Array.isArray(x.sent)&&x.sent.includes(k))||pending.has(token))return false;
 pending.add(token);
 try{
  const hash=await digest(x.receipt);const current=read();if(!current||current.id!==x.id||current.receipt!==x.receipt)return false;
  const headers={apikey:api.anonKey,'Content-Type':'application/json',Prefer:'return=minimal'};
  // Legacy local anon keys are JWTs; supply only that public anon JWT, never the user's session.
  if(/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(api.anonKey))headers.Authorization='Bearer '+api.anonKey;
  const r=await global.fetch(api.url.replace(/\/$/,'')+'/rest/v1/bowlboard_usage_daily',{method:'POST',headers,credentials:'omit',referrerPolicy:'no-referrer',body:JSON.stringify({browser_id:x.id,event_kind:kind,account_mode:account,campaign:x.source,app_version:version,consent_version:1,deletion_hash:hash})});
  if(!r.ok&&r.status!==409)return false;
  const latest=read();if(latest&&latest.id===x.id){if(latest.day!==d){latest.day=d;latest.sent=[];}latest.sent=Array.from(new Set([...(Array.isArray(latest.sent)?latest.sent:[]),k]));write(latest);}
  return true;
 }catch(e){return false;}finally{pending.delete(token);}
}
global.BBUsage={enabled,allowed,setAllowed,record,receipts,shouldPrompt};
})(typeof window!=='undefined'?window:globalThis);

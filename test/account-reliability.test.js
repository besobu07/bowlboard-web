'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../js/account.js'),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x)),blank=id=>({games:id?[{id}]:[],leagues:[],centers:[],balls:[],profile:{name:''}});
function harness({rows={},local=blank(),snapshot={id:'safe'},save=true,owner=null}={}){
 let current=null,cb,n=0,timers=new Map(),delay=null,writes=[],storage=new Map(owner?[['bowlboard.sync.owner.v1',owner]]:[]);
 const st={state:clone(local),storageOK:true,flush(){},save(){if(save&&this.onSave)this.onSave();return save;},migrate:x=>x&&Array.isArray(x.games)?x:null,replaceState(x){this.state=clone(x)},snapshots:{take:async()=>snapshot}};
 const client={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange(fn){cb=fn},signInWithPassword:async({email})=>{current={id:email,email};return {data:{user:current,session:{user:current}}}},signUp:async({email})=>({data:{user:{id:email,email},session:null}}),signOut:async()=>{current=null;cb?.('SIGNED_OUT',null);return{};}},from(table){if(table!=='bowlboard_sync_v2')throw Error('Legacy table');let op='select',obj,eqs={};const q={select(){return q},eq(k,v){eqs[k]=v;return q},insert(x){op='insert';obj=x;return q},update(x){op='update';obj=x;return q},single:async()=>q.maybeSingle(),maybeSingle:async()=>{if(op==='select')return {data:rows[eqs.user_id]?clone(rows[eqs.user_id]):null};if(delay){const d=delay;delay=null;await d}const id=op==='insert'?obj.user_id:eqs.user_id;if(op==='insert'&&rows[id])return{error:{code:'23505'}};if(op==='update'&&rows[id]?.revision!==eqs.revision)return {data:null};rows[id]=clone(obj);writes.push({id,op});return {data:{revision:obj.revision,updated_at:obj.updated_at}}}};return q;}};
 const win={BB_SUPABASE:{url:'https://test.invalid',anonKey:'test'},supabase:{createClient:()=>client},BBStore:st,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},location:{origin:'https://test.invalid',pathname:'/'},BB:{toast(){},accountConflictSheet(){}}};
 new Function('window','setTimeout','clearTimeout',src)(win,fn=>{timers.set(++n,fn);return n},id=>timers.delete(id));win.BBAccount.init();
 return {api:win.BBAccount,st,rows,writes,delay:p=>{delay=p},fire:async()=>{const pending=[...timers.values()];timers.clear();for(const fn of pending)await fn();},ready:async()=>{await Promise.resolve();await Promise.resolve()}};
}
async function login(h,id='A'){await h.ready();await h.api.signIn(id,'x');return h.api.reconcileAfterLogin();}
(async()=>{
 let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
 let h=harness({rows:{A:{data:blank('cloud'),revision:1}},local:blank('device')});let r=await login(h);eq(r.action,'conflict');h.st.state.games.push({id:'new'});h.st.save();await h.fire();eq(h.rows.A.data.games,[{id:'cloud'}]);eq(await h.api.pushCloud(),false);eq(await h.api.keepDevice(r.cloud),true);eq(h.rows.A.data.games,[{id:'device'},{id:'new'}]);
 await h.api.signOut();r=await login(h,'B');eq(r.action,'foreign-owner');eq(await h.api.pushCloud(),false);eq(h.rows.B,undefined);await assert.rejects(()=>h.api.keepDevice(null),/LOCAL_OWNER_CONFLICT/);n++;
 h=harness({rows:{A:{data:blank('cloud'),revision:1}},local:blank('local'),snapshot:null});r=await login(h);await assert.rejects(()=>h.api.pullCloud(r.cloud),/Safety copy failed/);n++;eq(h.st.state.games,[{id:'local'}]);
 h=harness({rows:{A:{data:blank('cloud'),revision:1}},local:blank('local'),save:false});r=await login(h);await assert.rejects(()=>h.api.pullCloud(r.cloud),/storage write failed/);n++;eq(h.st.state.games,[{id:'local'}]);eq(h.api.status().phase,'conflict');
 h=harness({local:blank('guest')});await h.ready();await h.api.signUp('B','x','b');eq(h.api.status().signedIn,false);eq(h.writes.length,0);
 h=harness({rows:{A:{data:blank('local'),revision:1}},local:blank('local')});r=await login(h);eq(r.action,'same');let release;const gate=new Promise(r=>release=r);h.delay(gate);const pushing=h.api.pushCloud();await Promise.resolve();h.st.state.games.push({id:'during'});h.st.save();release();await pushing;eq(h.api.status().dirty,true);await h.fire();eq(h.rows.A.data.games,[{id:'local'},{id:'during'}]);eq(h.api.status().dirty,false);
 h=harness({rows:{A:{data:blank('cloud'),revision:1}},local:blank('local')});r=await login(h);h.rows.A={data:blank('newer'),revision:2};await assert.rejects(()=>h.api.keepDevice(r.cloud),/CLOUD_CONFLICT/);n++;eq(h.rows.A.data.games,[{id:'newer'}]);eq(h.api.status().phase,'conflict');
 h=harness({local:blank('guest')});r=await login(h);eq(r.action,'conflict');eq(h.rows.A,undefined);eq(await h.api.keepDevice(null),true);eq(h.rows.A.data.games,[{id:'guest'}]);
 console.log(n+' account reliability assertions passed');
})().catch(e=>{console.error(e);process.exitCode=1});

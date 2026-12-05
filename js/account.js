/* BowlBoard local-first accounts: fail-closed reconciliation and optimistic sync.
 * One browser history is retained on sign-out. A different account cannot upload it.
 * This is not a private multi-user browser: use separate browser profiles.
 */
(function(global){
'use strict';
const CFG=global.BB_SUPABASE||{},configured=!!(CFG.url&&CFG.anonKey&&!String(CFG.url).includes('YOUR_PROJECT')&&!String(CFG.anonKey).includes('YOUR_'));
const client=configured&&global.supabase?global.supabase.createClient(CFG.url,CFG.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const ownerKey='bowlboard.sync.owner.v1';
let user=null,epoch=0,phase='signed-out',syncing=false,suspended=false,timer=null,lastCloudAt=null,knownRevision=null,dirty=false,generation=0,reconcileTask=null,conflict=null,lastError='';
const listeners=[];
const store=()=>global.BBStore;
const copy=x=>JSON.parse(JSON.stringify(x));
const signature=x=>JSON.stringify(x);
function emit(){listeners.forEach(fn=>{try{fn(api)}catch(e){}});}
function onChange(fn){if(typeof fn==='function')listeners.push(fn);return()=>{const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};}
function email(){return user&&user.email||'';}
function displayName(){return user&&user.user_metadata&&(user.user_metadata.display_name||user.user_metadata.full_name)||'';}
function cancelTimer(){clearTimeout(timer);timer=null;}
function owner(){try{return {ok:true,id:global.localStorage.getItem(ownerKey)}}catch(e){return {ok:false,id:null}}}
function bindOwner(id){const prior=owner();if(!prior.ok||prior.id&&prior.id!==id)throw Error('LOCAL_OWNER_CONFLICT');global.localStorage.setItem(ownerKey,id);if(owner().id!==id)throw Error('LOCAL_OWNER_CONFLICT');}
function assertCurrent(id,e){if(!user||user.id!==id||epoch!==e)throw Error('SESSION_CHANGED');}
function setUser(next){
 if((user&&user.id)!==(next&&next.id)){cancelTimer();epoch++;knownRevision=null;lastCloudAt=null;dirty=false;conflict=null;lastError='';phase=next?'reconcile':'signed-out';reconcileTask=null;}
 user=next||null;emit();
}
function status(){const o=owner(),foreign=!!(user&&o.id&&o.id!==user.id);return {configured,signedIn:!!user,syncing,dirty,email:email(),name:displayName(),cloudAt:lastCloudAt,revision:knownRevision,phase,foreignOwner:foreign,error:lastError,label:!configured?'Accounts beta needs setup':!user?'Not signed in':foreign?'Different device history — sync paused':phase==='conflict'?'Sync conflict — action required':syncing?'Syncing…':phase!=='ready'?'Cloud sync paused — action required':dirty?'Changes waiting to sync':lastCloudAt?'All changes synced':'Ready to sync'};}
function ensureClient(){if(!client)throw Error('Accounts beta is not connected yet.');}
function ensureIdle(){if(syncing||suspended||reconcileTask)throw Error('Wait for the current sync to finish.');}
async function signUp(address,password,name){ensureClient();ensureIdle();const r=await client.auth.signUp({email:address.trim(),password,options:{data:{display_name:name.trim()}}});if(r.error)throw r.error;setUser(r.data.session?r.data.session.user:null);return r.data;}
async function signIn(address,password){ensureClient();ensureIdle();const r=await client.auth.signInWithPassword({email:address.trim(),password});if(r.error)throw r.error;setUser(r.data.session?r.data.session.user:null);if(!user)throw Error('No active session. Confirm your email first.');return r.data;}
async function signOut(){if(!client)return;ensureIdle();cancelTimer();const prior=phase;phase='paused';try{const r=await client.auth.signOut();if(r.error)throw r.error;setUser(null);}catch(e){phase=prior;emit();throw e;}}
async function resetPassword(address){ensureClient();const r=await client.auth.resetPasswordForEmail(address.trim(),{redirectTo:global.location.origin+global.location.pathname});if(r.error)throw r.error;}
async function updatePassword(password){if(!client||!user)throw Error('Password reset session is no longer active.');if(!password||password.length<6)throw Error('Password must be at least 6 characters.');const r=await client.auth.updateUser({password});if(r.error)throw r.error;return r.data;}
function payload(){const st=store();st.flush();if(st.storageOK===false||st.recovery)throw Error('LOCAL_SAVE_UNSAFE');return copy(st.state);}
function hasLocal(d){return ['games','leagues','centers','balls'].some(k=>Array.isArray(d[k])&&d[k].length)||!!(d.profile&&Object.values(d.profile).some(Boolean));}
async function fetchCloud(){
 if(!client||!user)return null;const id=user.id,e=epoch;
 const r=await client.from('bowlboard_sync_v2').select('data,updated_at,revision').eq('user_id',id).maybeSingle();assertCurrent(id,e);if(r.error)throw r.error;
 if(!r.data)return null;const revision=Number(r.data.revision);if(!Number.isSafeInteger(revision)||revision<1||!store().migrate(copy(r.data.data)))throw Error('Invalid cloud record');
 return {data:r.data.data,updatedAt:r.data.updated_at,revision};
}
function markConflict(row){cancelTimer();phase='conflict';conflict=row;dirty=true;emit();}
function assertOwner(id){const o=owner();if(!o.ok||o.id!==id)throw Error('LOCAL_OWNER_CONFLICT');}
function schedulePush(){
 if(!user||phase!=='ready'||suspended||syncing)return;cancelTimer();
 timer=setTimeout(()=>{timer=null;return pushCloud().catch(err=>{if(err.message==='CLOUD_CONFLICT'&&global.BB&&global.BB.accountConflictSheet)global.BB.accountConflictSheet();else if(global.BB&&global.BB.toast)global.BB.toast('Cloud sync failed — keep a local backup.',4000);});},1400);
}
async function pushCloud(){
 if(!client||!user||syncing||suspended||phase!=='ready')return false;
 const id=user.id,e=epoch;assertOwner(id);cancelTimer();syncing=true;emit();let success=false;
 try{
  const data=payload(),g=generation,revision=knownRevision,now=new Date().toISOString();assertCurrent(id,e);assertOwner(id);
  let r;
  if(revision==null)r=await client.from('bowlboard_sync_v2').insert({user_id:id,data,updated_at:now,revision:1}).select('revision,updated_at').single();
  else r=await client.from('bowlboard_sync_v2').update({data,updated_at:now,revision:revision+1}).eq('user_id',id).eq('revision',revision).select('revision,updated_at').maybeSingle();
  assertCurrent(id,e);
  if((r.error&&r.error.code==='23505')||(!r.error&&!r.data)){markConflict(null);throw Error('CLOUD_CONFLICT');}
  if(r.error)throw r.error;
  knownRevision=Number(r.data.revision);lastCloudAt=r.data.updated_at||now;lastError='';
  dirty=generation!==g||signature(store().state)!==signature(data);success=true;return true;
 }catch(err){if(epoch===e){dirty=true;lastError=String(err.message||err);if(err.message==='LOCAL_OWNER_CONFLICT')phase='paused';}throw err;}
 finally{syncing=false;emit();if(success&&dirty&&phase==='ready')schedulePush();}
}
async function replaceLocal(data,id,e){
 const st=store(),m=st.migrate(copy(data));if(!m)throw Error('The cloud copy is not valid BowlBoard data.');
 assertCurrent(id,e);const prior=payload(),sig=signature(prior),g=generation;
 suspended=true;
 try{
  if(hasLocal(prior)&&!(await st.snapshots.take('before-cloud-restore',{force:true})))throw Error('Safety copy failed — nothing replaced.');
  assertCurrent(id,e);
  if(generation!==g||signature(st.state)!==sig)throw Error('Local history changed — nothing replaced.');
  bindOwner(id);st.replaceState(m);
  if(!st.save()){st.replaceState(prior);throw Error('Local storage write failed — previous history retained.');}
  dirty=false;
 }finally{suspended=false;}
}
async function reconcileAfterLogin(){
 if(!user)return {action:'none'};if(reconcileTask)return reconcileTask;
 if(syncing)return {action:'busy'};
 const id=user.id,e=epoch;cancelTimer();phase='reconcile';emit();
 const task=(async()=>{
  try{
   const o=owner();if(!o.ok||o.id&&o.id!==id){markConflict(null);return {action:'foreign-owner'};}
   const cloud=await fetchCloud();assertCurrent(id,e);const local=payload();
   if(cloud&&signature(cloud.data)===signature(local)){bindOwner(id);knownRevision=cloud.revision;lastCloudAt=cloud.updatedAt;phase='ready';dirty=false;return {action:'same'};}
   if(hasLocal(local)){markConflict(cloud);return {action:'conflict',cloud};}
   if(cloud){await replaceLocal(cloud.data,id,e);assertCurrent(id,e);knownRevision=cloud.revision;lastCloudAt=cloud.updatedAt;phase='ready';return {action:'downloaded-cloud'};}
   bindOwner(id);knownRevision=null;phase='ready';dirty=true;const ok=await pushCloud();return {action:ok?'uploaded-local':'paused'};
  }catch(err){if(epoch===e&&phase!=='conflict'){phase='paused';lastError=String(err.message||err);}throw err;}
  finally{emit();}
 })();
 reconcileTask=task;try{return await task;}finally{if(reconcileTask===task)reconcileTask=null;}
}
// Resolve only the revision the user saw; never fetch a newer revision and overwrite silently.
async function keepDevice(shown){
 if(!user||phase!=='conflict'||syncing||suspended)return false;
 const id=user.id,e=epoch,o=owner();if(!o.ok||o.id&&o.id!==id)throw Error('LOCAL_OWNER_CONFLICT');
 const latest=await fetchCloud();assertCurrent(id,e);
 if((latest&&latest.revision)!==(shown&&shown.revision)){markConflict(latest);throw Error('CLOUD_CONFLICT');}
 bindOwner(id);knownRevision=latest?latest.revision:null;lastCloudAt=latest?latest.updatedAt:null;phase='ready';dirty=true;
 try{return await pushCloud();}catch(err){if(epoch===e&&phase==='ready')markConflict(latest);throw err;}
}
async function pullCloud(shown){
 if(!user||syncing||suspended||phase!=='conflict')return {found:false};
 const id=user.id,e=epoch,o=owner();if(!o.ok||o.id&&o.id!==id)throw Error('LOCAL_OWNER_CONFLICT');
 const latest=await fetchCloud();assertCurrent(id,e);if(!latest)return {found:false};
 if(!shown||latest.revision!==shown.revision){markConflict(latest);throw Error('CLOUD_CONFLICT');}
 await replaceLocal(latest.data,id,e);assertCurrent(id,e);knownRevision=latest.revision;lastCloudAt=latest.updatedAt;phase='ready';conflict=null;emit();return {found:true,revision:knownRevision,updatedAt:lastCloudAt};
}
async function deleteAccount(){
 if(!client||!user)throw Error('No signed-in account.');ensureIdle();cancelTimer();const prior=phase;phase='paused';syncing=true;emit();
 try{const r=await client.rpc('delete_my_bowlboard_account');if(r.error)throw r.error;try{await client.auth.signOut({scope:'local'});}catch(e){}setUser(null);return true;}catch(e){phase=prior;throw e;}finally{syncing=false;emit();}
}
function handleReconcile(r){if(r.action==='conflict'&&global.BB&&global.BB.accountConflictSheet)global.BB.accountConflictSheet(r.cloud);else if(global.BB&&global.BB.rerender)global.BB.rerender();}
function init(){
 if(!client){emit();return;}
 const initialEpoch=epoch;client.auth.getSession().then(({data})=>{if(epoch!==initialEpoch)return;setUser(data&&data.session?data.session.user:null);if(user)reconcileAfterLogin().then(handleReconcile).catch(()=>emit());}).catch(()=>emit());
 client.auth.onAuthStateChange((event,session)=>{const before=user&&user.id;setUser(session?session.user:null);
  if(event==='PASSWORD_RECOVERY'&&user){phase='paused';cancelTimer();if(global.BB&&global.BB.accountPasswordResetSheet)setTimeout(()=>global.BB.accountPasswordResetSheet(),0);}
  else if(user&&before!==user.id&&event!=='INITIAL_SESSION')setTimeout(()=>{if(phase==='reconcile')reconcileAfterLogin().then(handleReconcile).catch(()=>emit());},0);
 });
 const st=store();if(st)st.onSave=()=>{generation++;if(!suspended&&user){dirty=true;emit();schedulePush();}};
 if(global.addEventListener){global.addEventListener('online',()=>{if(dirty)schedulePush();});global.addEventListener('storage',ev=>{if(ev.key===ownerKey||ev.key==='bowlboard.v2'||ev.key===null){cancelTimer();if(user){phase='paused';dirty=true;emit();}}});}
}
const api={configured,client,onChange,status,signUp,signIn,signOut,resetPassword,updatePassword,deleteAccount,pushCloud,pullCloud,keepDevice,fetchCloud,reconcileAfterLogin,init,get user(){return user},get email(){return email()},get displayName(){return displayName()},get syncing(){return syncing}};
global.BBAccount=api;
})(typeof window!=='undefined'?window:globalThis);

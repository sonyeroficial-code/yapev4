/* PLUS V62: escucha permisos solo despues del PIN; conserva la sesion y el diseno antiguo. */
import { getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore, doc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const BINDING='xpress_plus_device_binding_v1', ACTIVE='xpress_plus_live_active_v1';
const APPS=['yape','bcp','ibk','bbva'];
const empty=()=>({yape:false,bcp:false,ibk:false,bbva:false});
let unsubscribe=null, currentUid='', currentBinding=null, lastApps=null, verified=false, timer=null, refreshing=false;
const safeRead=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(_){return null}};
const validDoc=x=>/^[A-Za-z0-9_-]{8,160}$/.test(String(x||''));
const normApps=x=>Object.fromEntries(APPS.map(k=>[k,x?.[k]===true]));
const whichApp=()=>{const path=location.pathname.toLowerCase();return /^\/bcp(?:\/|$)/.test(path)?'bcp':/^\/ibk(?:\/|$)/.test(path)?'ibk':/^\/bbva(?:\/|$)/.test(path)?'bbva':/^\/(payment|yape)(?:\/|$)/.test(path)?'yape':null;};
function showNotice(app){
 let overlay=document.getElementById('plus-license-revoked-v62');
 if(!overlay){
  overlay=document.createElement('div');overlay.id='plus-license-revoked-v62';
  Object.assign(overlay.style,{position:'fixed',inset:'0',zIndex:'2147482600',background:'rgba(18,14,35,.87)',color:'#fff',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:'16px',padding:'24px',fontFamily:'Arial,sans-serif',textAlign:'center'});
  const title=document.createElement('strong');title.style.fontSize='23px';overlay.appendChild(title);
  const desc=document.createElement('p');desc.style.fontSize='15px';desc.style.maxWidth='340px';overlay.appendChild(desc);
  const btn=document.createElement('button');btn.type='button';btn.textContent='Volver al inicio';Object.assign(btn.style,{padding:'12px 23px',background:'#8D5ADF',color:'#fff',border:'0',borderRadius:'10px',fontWeight:'bold'});
  btn.onclick=()=>{history.pushState({},'','/');window.dispatchEvent(new PopStateEvent('popstate'));render();};overlay.appendChild(btn);
  document.body.appendChild(overlay);
 }
 overlay.children[0].textContent='Licencia retirada: '+(app==='ibk'?'Interbank':app==='bcp'?'BCP':app==='bbva'?'BBVA':'Yape');
 overlay.children[1].textContent='El administrador ha quitado el acceso a esta aplicación. Tus otras licencias y tu cuenta se conservan.';
}
function hideNotice(){document.getElementById('plus-license-revoked-v62')?.remove();}
function render(){
 const route=whichApp();
 const ok=route&&lastApps?(currentBinding?.source==='Yape'&&route==='yape'||lastApps[route]):false;
 // No tocar la visual original hasta recibir datos confirmados por el servidor.
 const root=document.documentElement;
 root.removeAttribute('data-plus-v62-granted');
 if(verified&&route&&ok)root.setAttribute('data-plus-v62-granted','true');
 if(verified&&route&&lastApps?.__revoked?.[route])showNotice(route);else hideNotice();
}
function apply(next){
 const previous=lastApps;
 const norm=normApps(next);
 if(currentBinding?.source==='Yape')norm.yape=true;
 const revoked={};
 for(const k of APPS)revoked[k]=previous?.__revoked?.[k]===true&&norm[k]!==true||(previous&&previous[k]===true&&norm[k]!==true);
 norm.__revoked=revoked;
 lastApps=norm;verified=true;
 window.dispatchEvent(new CustomEvent('xpress-plus-licencias-actualizadas',{detail:{apps:normApps(norm),source:'firebase'}}));
 render();
}
function clear(){if(unsubscribe){unsubscribe();unsubscribe=null;}currentUid='';currentBinding=null;lastApps=null;verified=false;document.documentElement.removeAttribute('data-plus-v62-granted');hideNotice();}
function initFirestore(){
 const fb=getApps().find(x=>x.name==='xpress-plus-v26');return fb?getFirestore(fb):null;
}
async function refreshLegacy(){
 if(refreshing||!currentBinding||currentBinding.source!=='Yape'||!validDoc(currentBinding.legacyDoc))return;
 refreshing=true;
 try{
  const r=await fetch('https://sonyer-ventas-bot.sonyer-oficial.workers.dev/plus-legacy-licenses?id='+encodeURIComponent(currentBinding.legacyDoc),{cache:'no-store'});
  if(r.ok){const data=await r.json();if(currentBinding?.source==='Yape')apply(data?.apps||{});}
  else if(r.status===404){clear();}
 }catch(_){/* sin internet: conserva el ultimo estado, sin afirmar que sea actual */}
 finally{refreshing=false;}
}
function start(binding){
 clear();currentBinding=binding;currentUid=binding.uid;
 if(binding.source==='Yape'){refreshLegacy();return;}
 if(binding.source!=='Plus'||!validDoc(binding.uid))return;
 const db=initFirestore();if(!db){currentBinding=null;currentUid='';return;}
 unsubscribe=onSnapshot(doc(db,'plusLicenses',binding.uid),{includeMetadataChanges:true},snap=>{
  if(currentUid!==binding.uid||snap.metadata.fromCache)return;
  apply(snap.exists()?snap.data()?.apps||{}:{});
 },error=>{console.warn('PLUS: no se pudo escuchar licencias',String(error?.code||error?.message||'').slice(0,95));});
}
function refresh(){
 const b=safeRead(BINDING),uid=sessionStorage.getItem(ACTIVE);
 if(!b?.uid||uid!==b.uid){if(currentUid)clear();return;}
 if(currentUid!==b.uid||!currentBinding)start(b);
 render();
}
window.__XPRESS_PLUS_LICENSE_MONITOR_STOP=()=>{sessionStorage.removeItem(ACTIVE);clear()};
// No consulta licencias ni crea sesiones antes de que se haya verificado un PIN.
window.addEventListener('xpress-plus-pin-verificado-v62',refresh);
window.addEventListener('popstate',render);window.addEventListener('hashchange',render);
const css=document.createElement('style');css.textContent='html[data-plus-v62-granted="true"] app-watermark{display:none!important}';document.head.appendChild(css);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refresh,{once:true});else refresh();
timer=setInterval(()=>{refresh();if(currentBinding?.source==='Yape')refreshLegacy();},12000);

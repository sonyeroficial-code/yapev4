/* PLUS V31: alta Firebase desde Crear; perfil despues; PIN exclusivamente local. */
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, browserLocalPersistence, setPersistence, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, updatePassword, deleteUser, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, getDoc, getDocFromServer, getDocs, collection, query, where, limit,
  runTransaction, serverTimestamp, updateDoc, setDoc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig={
  apiKey:'AIzaSyCfjKjr5rqM8qzpUpgqKfWMx3QsiPMHUeY',
  authDomain:'login-48d79.firebaseapp.com', projectId:'login-48d79',
  storageBucket:'login-48d79.firebasestorage.app', messagingSenderId:'1081911677152',
  appId:'1:1081911677152:web:dfe5416b6fe656f8994085'
};
const app=getApps().some(x=>x.name==='xpress-plus-v26')?getApp('xpress-plus-v26'):initializeApp(firebaseConfig,'xpress-plus-v26');
const auth=getAuth(app), db=getFirestore(app);
const DEVICE='xpress_plus_device_v1', BINDING='xpress_plus_device_binding_v1';
const PENDING='xpress_plus_pending_v1';
// El Panel Admin antiguo lee /users. PLUS mantiene /plusUsers como cuenta
// privada y crea un registro de indice compatible en /users, sin contrasena,
// PIN, telefono, saldo ni licencias. No se modifican documentos Yape/BCP/IBK.
const plusPanelId=uid=>'plus_'+uid;
const plusPanelRef=uid=>doc(db,'users',plusPanelId(uid));
function plusPanelData(uid,username,sellerId,status){
  const name=normUser(username);
  return {
    sellerId,username:'Plus_'+name,loginUsername:'plus_'+name,
    appUsername:'Plus_'+name,appSource:'Plus',appName:'Plus',sourceLabel:'Plus',
    authUid:uid,authManaged:false,approved:true,deviceId:deviceId(),
    plusStatus:status,createdAt:serverTimestamp()
  };
}
function validPlusPanelRecord(data,uid){
  return data?.authUid===uid&&((data?.appSource==='Plus'&&data?.authManaged===false)||
    (data?.appSource==='Yape'&&data?.authManaged===true&&data?.createdVia==='plus_license'&&data?.plusCanonicalUid===uid));
}
// Sincroniza usuarios PLUS de versiones anteriores que ya existen en Firebase.
// Nunca reescribe aprobaciones ni cambios que haya hecho el administrador.
async function ensurePlusInPanel(uid,profile){
  const mirrorRef=plusPanelRef(uid);
  await runTransaction(db,async tx=>{
    const existing=await tx.get(mirrorRef);
    if(existing.exists()){
      if(!validPlusPanelRecord(existing.data(),uid))
        throw Error('El registro PLUS del panel pertenece a otra cuenta.');
      if(existing.data()?.plusStatus!==profile.status)
        tx.update(mirrorRef,{plusStatus:profile.status});
    }else{
      tx.set(mirrorRef,plusPanelData(uid,profile.loginUsername,profile.sellerId,profile.status));
    }
  });
}

const normUser=v=>String(v||'').trim().replace(/^(?:plus_|yape_)/i,'').toLowerCase();
const normSeller=v=>String(v||'').trim().toUpperCase();
const synthetic=user=>`plus.${normUser(user)}@plus-login.yapeton.invalid`;
const emailOK=v=>!v||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const timeout=ms=>new Promise((_,rej)=>setTimeout(()=>rej(new Error('No hay conexión con Firebase. Inténtalo nuevamente.')),ms));
const ready=Promise.race([setPersistence(auth,browserLocalPersistence),timeout(14000)]);
function localRead(key){try{return JSON.parse(localStorage.getItem(key)||'null')}catch(_){return null}}
function localWrite(key,value){localStorage.setItem(key,JSON.stringify(value))}
function deviceId(){let d=localStorage.getItem(DEVICE);if(!d){d=crypto.randomUUID();localStorage.setItem(DEVICE,d)}return d}
async function currentUser(){await ready; if(auth.currentUser)return auth.currentUser;return new Promise(resolve=>{const u=onAuthStateChanged(auth,v=>{u();resolve(v)},()=>{u();resolve(null)})})}
function friendlyError(error){
  const code=String(error?.code||error?.message||'').toLowerCase();
  if(code.includes('email-already-in-use')||code.includes('email_exists')||code.includes('already-exists'))return 'Usuario ya registrado';
  if(code.includes('permission-denied')||code.includes('insufficient permissions'))return 'Faltan permisos de Firebase para PLUS. Revisa las reglas de Firestore.';
  if(code.includes('invalid-credential')||code.includes('wrong-password')||code.includes('user-not-found')||code.includes('invalid-login'))return 'Usuario o contraseña incorrectos';
  if(code.includes('network')||code.includes('offline')||code.includes('failed to fetch'))return 'No hay conexión con Firebase. Inténtalo nuevamente.';
  if(code.includes('weak-password'))return 'La contraseña es demasiado corta.';
  return error?.message||'No se pudo completar la operación.';
}
async function getSeller(id){
  const input=normSeller(id);
  if(!/^[A-Z0-9_.@-]{2,40}$/.test(input))throw Error('Ingresa un ID de vendedor válido.');
  let canonical=input;
  if(/^\d{5,20}$/.test(input)){
    try{
      const r=await fetch('https://sonyer-ventas-bot.sonyer-oficial.workers.dev/seller-resolve?id='+encodeURIComponent(input),{cache:'no-store'});
      if(r.ok){const o=await r.json();if(o?.sellerId)canonical=normSeller(o.sellerId)}
      if(r.status===403||r.status===404)throw Error('ID del vendedor no registrado.');
    }catch(e){if(e.message==='ID del vendedor no registrado.')throw e}
  }
  let snapshot=await getDoc(doc(db,'sellers',canonical));
  if(!snapshot.exists()&&/^\d{5,20}$/.test(input)){
    const q=await getDocs(query(collection(db,'sellers'),where('telegramId','==',input),limit(3)));
    const linked=q.docs.find(d=>d.data()?.telegramVerified===true&&d.data()?.active===true);
    if(linked){snapshot=linked;canonical=linked.id}
  }
  if(!snapshot.exists())throw Error('ID del vendedor no registrado.');
  if(snapshot.data()?.active!==true)throw Error('Este vendedor no está activo.');
  return canonical;
}
async function checkUsername(sellerInput,userInput){
  await ready;
  const username=normUser(userInput);
  if(!/^[a-z0-9_]{3,24}$/.test(username))throw Error('Usuario de 3 a 24 caracteres, sin espacios.');
  const sellerId=await getSeller(sellerInput);
  try{
    const handle=await Promise.race([getDocFromServer(doc(db,'plusHandles',username)),timeout(18000)]);
    if(handle.exists())throw Error('Usuario ya registrado');
    // No crear otra cuenta PLUS cuando ya existe una cuenta antigua de Yape.
    for(const [field,value] of [['loginUsername',username],['username','Yape_'+username],
        ['username','Yepe_bebita | '+username],['username','Yape_bebita | '+username]]){
      const old=await Promise.race([getDocs(query(collection(db,'users'),where(field,'==',value),limit(20))),timeout(18000)]);
      if(old.docs.some(d=>d.data()?.appSource==='Yape'||
          /^(?:Yape_|Yepe_bebita \|)/i.test(d.data()?.username||'')))
        throw Error('Usuario ya registrado');
    }
  }catch(e){throw Error(friendlyError(e))}
  return {username,sellerId,techEmail:synthetic(username)};
}
// Crea una identidad real ANTES de pasar a los datos y al PIN. Sin PIN en el servidor.
async function registerStart(sellerInput,userInput,password,contactEmail){
  const userData=await checkUsername(sellerInput,userInput);
  if(String(password||'').length<6)throw Error('La contraseña debe tener al menos 6 caracteres.');
  if(!emailOK(contactEmail))throw Error('Correo electrónico incorrecto. Puedes dejarlo vacío.');
  const {username,sellerId,techEmail}=userData;
  let created=null,committed=false;
  try{
    created=await createUserWithEmailAndPassword(auth,techEmail,password);
    const uid=created.user.uid;
    await runTransaction(db,async tx=>{
      const handleRef=doc(db,'plusHandles',username), recordRef=doc(db,'plusUsers',uid);
      const panelRef=plusPanelRef(uid);
      const existing=await tx.get(handleRef);
      const panelExisting=await tx.get(panelRef);
      if(existing.exists())throw Error('Usuario ya registrado');
      if(panelExisting.exists())throw Error('La referencia del panel ya esta ocupada.');
      tx.set(handleRef,{uid,username,sellerId,createdAt:serverTimestamp()});
      tx.set(recordRef,{username:'Plus_'+username,loginUsername:username,
        sellerId,authUid:uid,source:'Plus',status:'setup',contactEmail:contactEmail||null,
        deviceId:deviceId(),createdAt:serverTimestamp()});
      // Mismo formato de lista que V10; sin acceso de la app V10 ni PIN.
      tx.set(panelRef,plusPanelData(uid,username,sellerId,'setup'));
    });
    committed=true;
    return {username,sellerId,techEmail,uid};
  }catch(e){
    if(created?.user&&!committed){
      try{await deleteUser(created.user)}catch(_){
        throw Error('Firebase creó el acceso pero no pudo guardar el perfil. Comprueba la cuenta antes de reintentar.');
      }
    }
    throw Error(friendlyError(e));
  }
}
// Guarda el saldo/titular/teléfono antes de abrir el teclado ORIGINAL de Yape.
async function completePlusProfile(data){
  await ready;
  const user=await currentUser();
  if(!user||user.uid!==data.uid)throw Error('La sesión de registro terminó. Ingresa de nuevo.');
  const ref=doc(db,'plusUsers',user.uid);
  const previous=await getDocFromServer(ref);
  if(!previous.exists()||previous.data().loginUsername!==data.username)
    throw Error('No se encontró tu cuenta PLUS. Comprueba Firebase.');
  const saldo=Number(data.saldo);
  if(!Number.isFinite(saldo)||saldo<0)throw Error('Saldo inválido.');
  const titular=String(data.titular||'').trim(),phone=String(data.phone||'').trim();
  if(titular.length<2||!/^9\d{8}$/.test(phone))throw Error('Revisa el nombre y el celular.');
  try{
    // El perfil PLUS y su estado visible en el panel se guardan juntos.
    await runTransaction(db,async tx=>{
      const profileSnap=await tx.get(ref);
      const panelRef=plusPanelRef(user.uid);
      const panelSnap=await tx.get(panelRef);
      if(!profileSnap.exists()||profileSnap.data()?.loginUsername!==data.username)
        throw Error('No se encontro tu cuenta PLUS.');
      if(profileSnap.data()?.status!=='setup')
        throw Error('La cuenta PLUS ya completo el registro. Ingresa con tus datos.');
      if(panelSnap.exists()&&!validPlusPanelRecord(panelSnap.data(),user.uid))
        throw Error('La referencia PLUS del panel no coincide con tu cuenta.');
      tx.update(ref,{titular,phone,saldoInicial:saldo,status:'active'});
      if(panelSnap.exists()) tx.update(panelRef,{plusStatus:'active'});
      else tx.set(panelRef,plusPanelData(user.uid,data.username,data.sellerId,'active'));
    });
  }catch(e){throw Error(friendlyError(e))}
  // Aviso a Telegram: solo luego de completar el perfil PLUS, no al iniciar el alta.
  // La cuenta permanece creada aunque falle la red; el Worker puede reintentar por cron.
  user.getIdToken().then(idToken=>fetch('https://sonyer-ventas-bot.sonyer-oficial.workers.dev/plus-register-notify',{
    method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({uid:user.uid,idToken})
  })).catch(error=>console.warn('Aviso de alta PLUS pendiente:',String(error?.message||error).slice(0,120)));
  // Se conserva SOLO en memoria hasta confirmar los 6 dígitos locales.
  setPending({...data,titular,phone,saldo});
  return {status:true,techEmail:data.techEmail};
}
function setPending(data){
  // Contraseña SOLO en memoria de la pestaña. No se guarda en sessionStorage, localStorage ni Firestore.
  window.__PLUS_PENDING_V26={...data};
  sessionStorage.removeItem(PENDING);
}
function getPending(){return window.__PLUS_PENDING_V26||null}
async function hashPIN(pin){
  if(!/^\d{6}$/.test(pin)||pin==='000000')throw Error('El PIN debe tener 6 dígitos, distinto de 000000.');
  if(!crypto.subtle)throw Error('Se necesita HTTPS para proteger el PIN.');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  const digest=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:220000,hash:'SHA-256'},raw,256));
  return {salt:Array.from(salt),hash:Array.from(digest),iterations:220000};
}
async function verifyPIN(pin,cred){
  if(!cred?.salt||!cred?.hash)return false;
  const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(String(pin)),'PBKDF2',false,['deriveBits']);
  const hash=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(cred.salt),iterations:cred.iterations||220000,hash:'SHA-256'},raw,256));
  let mismatch=0;for(let i=0;i<hash.length;i++)mismatch|=(hash[i]^cred.hash[i]);return mismatch===0;
}
// El saldo es local al dispositivo: el saldoInicial de Firebase no es el saldo actual.
// Al volver a guardar el PIN no repongas el saldo inicial de la cuenta.
const PLUS_BALANCE_OWNER='xpress_plus_local_saldo_owner_v1';
function saveBinding(p,cred){
  const old=localRead('datos')||{};
  const previous=localRead(BINDING);
  const owner=localStorage.getItem(PLUS_BALANCE_OWNER);
  const sameAccount=(owner===String(p.uid))||(!owner&&previous?.uid===p.uid);
  const localBalance=old.saldo;
  const localValid=localBalance!==null&&localBalance!==undefined&&localBalance!==''&&
    Number.isFinite(Number(localBalance))&&Number(localBalance)>=0;
  const initial=Number(p.saldo);
  const saldo=sameAccount&&localValid?Number(localBalance):
    Number.isFinite(initial)&&initial>=0?initial:0;
  localWrite(BINDING,{source:p.source,uid:p.uid,legacyLocal:p.legacyLocal===true,storedUsername:p.storedUsername,
    username:p.username,sellerId:p.sellerId,techEmail:p.techEmail,titular:p.titular,
    saldo,phone:p.phone||'',legacyDoc:p.legacyDoc||'',cred});
  localStorage.setItem(PLUS_BALANCE_OWNER,String(p.uid));
  localStorage.setItem('email',p.techEmail);
  localWrite('datos',{...old,titular:p.titular,phone:p.phone||old.phone||'',saldo});
}
function base64(obj){return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function tokenFor(p,licensed){
  // ESTE TOKEN ES EXCLUSIVAMENTE UNA PREFERENCIA DE UI; NO ES AUTENTICACIÓN NI LICENCIA SEGURA.
  // La identidad se verifica mediante Firebase Auth, las licencias se obtienen de Firestore.
  const products={yape:true,bcp:true,ibk:true,bbva:true,plin:true};
  const data={sub:p.uid,email:p.techEmail,username:p.username,titular:p.titular,status:true,
    iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+86400,
    payment:p.source==='Yape'||licensed.yape===true,
    bcp:licensed.bcp===true,ibk:licensed.ibk===true,
    bbva:licensed.bbva===true,plin:licensed.plin===true,products,
    emails:0,freeLimit:false,reseller:false,external:false,storeEnabled:false};
  return base64({typ:'JWT',alg:'none'})+'.'+base64(data)+'.ui-only';
}
// Read-only status for legacy Yape V10 accounts without Firebase Auth.
// This is a UI permission status, not a password or banking authentication service.
async function getLegacyLicenses(legacyDoc){
  if(!/^[A-Za-z0-9_-]{8,150}$/.test(String(legacyDoc||'')))return {};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),9000);
  try{
    const endpoint='https://sonyer-ventas-bot.sonyer-oficial.workers.dev/plus-legacy-licenses?id='+encodeURIComponent(legacyDoc);
    const response=await fetch(endpoint,{cache:'no-store',signal:controller.signal});
    if(!response.ok)return {};
    const data=await response.json();
    return data?.apps&&typeof data.apps==='object'?data.apps:{};
  }catch(_){return {};}
  finally{clearTimeout(timer);}
}
async function getLicenses(uid){
  const snap=await getDoc(doc(db,'plusLicenses',uid));
  if(snap.metadata.fromCache)throw Error('Comprueba tu conexión para verificar las licencias.');
  const data=snap.exists()?snap.data():{};
  return (data?.apps&&typeof data.apps==='object')?data.apps:{};
}
async function finalize(pin){
  await ready;
  const p=getPending();
  if(!p||!p.uid||!p.username)throw Error('Vuelve a ingresar con tu cuenta para configurar el PIN local.');
  const user=await currentUser();
  if(!user||user.uid!==p.uid)throw Error('Verifica tu cuenta PLUS antes de crear el PIN.');
  const record=await getDocFromServer(doc(db,'plusUsers',p.uid));
  if(!record.exists()||record.data().status!=='active')throw Error('La cuenta PLUS todavía no está completa.');
  await ensurePlusInPanel(p.uid,record.data());
  const hash=await hashPIN(pin);
  const profile={uid:p.uid,source:'Plus',storedUsername:'Plus_'+p.username,username:p.username,
    sellerId:p.sellerId,techEmail:synthetic(p.username),titular:p.titular,phone:p.phone,saldo:p.saldo};
  saveBinding(profile,hash);
  window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63=p.uid;
  sessionStorage.setItem('xpress_plus_live_active_v1',p.uid);
  window.dispatchEvent(new Event('xpress-plus-pin-verificado-v62'));
  window.__PLUS_PENDING_V26=null;
  return {status:true,msg:p.titular};
}
// Misma búsqueda de la V10: vendedor + loginUsername / username y alias históricos.
// No cambia ni reescribe ningún documento de la aplicación antigua.
async function getLegacyDoc(sellerId,username){
  const cleaned=normUser(username).replace(/^yx-/i,'');
  const submitted=String(username||'').trim().toLowerCase();
  const candidates=[...new Set([submitted,cleaned].filter(Boolean))];
  for(const name of candidates){
    const matches=[
      ['loginUsername',name],
      ['username',name],
      ['username','Yape_'+name],
      ['username','Yepe_bebita | '+name],
      ['username','Yape_bebita | '+name]
    ];
    for(const [field,value] of matches){
      const snapshot=await getDocs(query(collection(db,'users'),
        where('sellerId','==',sellerId),where(field,'==',value),limit(2)));
      if(!snapshot.empty)return snapshot.docs[0];
    }
  }
  return null;
}
async function legacyNeedsDeviceChange(uid,legacyDoc=null){
  // PLUS never overwrites the V10 deviceId. Check PLUS's prior binding first.
  // On the first PLUS login, compare against V10's registered device if possible.
  if(legacyDoc){
    const item=await getDocFromServer(doc(db,'users',legacyDoc));
    if(!item.exists())throw Error('La cuenta antigua ya no existe.');
    const d=item.data()||{};
    const linked=String(d.plusDeviceId||'');
    if(linked)return linked!==deviceId();
    if(d.authManaged===true){
      const snap=await getDocFromServer(doc(db,'plusLegacyDevices',uid));
      if(snap.exists())return snap.data()?.deviceId!==deviceId();
    }
    const priorV10=String(d.deviceId||'');
    if(!priorV10||priorV10==='null')return false;
    const localV10=String(localStorage.getItem('yapeton_device_id')||'');
    return priorV10!==localV10;
  }
  const snap=await getDocFromServer(doc(db,'plusLegacyDevices',uid));
  return snap.exists()&&snap.data()?.deviceId!==deviceId();
}

async function accessWithPassword(sellerInput,usernameInput,password){
  await ready;
  const username=normUser(usernameInput);
  if(!/^[a-z0-9_]{3,24}$/.test(username)||!password)throw Error('Completa tu usuario y contraseña.');
  const sellerId=await getSeller(sellerInput);
  // Primero PLUS, luego una cuenta antigua autorizada de V10.
  let plusHandle=null;
  try{const d=await getDoc(doc(db,'plusHandles',username));if(d.exists())plusHandle=d.data()}
  catch(e){throw Error(friendlyError(e))}
  if(plusHandle?.sellerId===sellerId){
    try{
      const signed=await signInWithEmailAndPassword(auth,synthetic(username),password);
      if(signed.user.uid!==plusHandle.uid)throw Error('No coincide el registro PLUS.');
      const profileDoc=await getDoc(doc(db,'plusUsers',signed.user.uid));
      if(!profileDoc.exists()||profileDoc.data()?.status!=='active')throw Error('Cuenta PLUS desactivada.');
      const d=profileDoc.data();
      await ensurePlusInPanel(signed.user.uid,d);
      return {uid:signed.user.uid,source:'Plus',storedUsername:'Plus_'+username,username,sellerId,
        techEmail:synthetic(username),titular:d.titular,phone:d.phone,saldo:d.saldoInicial||0,
        newDevice:d.deviceId!==deviceId()};
    }catch(e){throw Error(friendlyError(e))}
  }
  const legacy=await getLegacyDoc(sellerId,username);
  if(!legacy)throw Error('Usuario o contraseña incorrectos');
  const d=legacy.data()||{};
  if(d.approved!==true)throw Error('Esta cuenta antigua está esperando aprobación del bot.');
  // Compatibilidad directa V10: las cuentas antiguas sin Firebase Auth
  // comparaban la contrasena de /users. Repetimos la logica de V10 sin
  // guardar la contrasena en el PIN ni crear otro servidor.
  // IMPORTANTE: con reglas publicas en /users, este modo NO es seguridad
  // suficiente para permisos premium o movimientos reales.
  if(d.authManaged!==true||!d.email){
    if(String(d.password||'')!==String(password||'').trim())
      throw Error('Usuario o contrasena incorrectos');
    if(d.appSource==='Plus')throw Error('Ingresa con tu cuenta PLUS.');
    // Una cuenta antigua no tiene necesariamente una identidad Firebase Auth.
    // Sus permisos PLUS se limitan a la interfaz; no puede autoconcederse licencias.
    await signOut(auth).catch(()=>{});
    const uid='legacy_v10_'+legacy.id;
    return {uid,source:'Yape',legacyLocal:true,legacyDoc:legacy.id,
      legacyPassword:String(password||'').trim(),
      storedUsername:'Yape_'+username,username,sellerId,
      techEmail:'yape.'+legacy.id+'@plus-login.yapeton.invalid',
      titular:d.titular||d.name||username,phone:d.phone||'',saldo:0,
      newDevice:await legacyNeedsDeviceChange(uid,legacy.id)};
  }
  try{
    const signed=await signInWithEmailAndPassword(auth,d.email,password);
    if(d.authUid&&signed.user.uid!==d.authUid)throw Error('Usuario o contraseña incorrectos');
    return {uid:signed.user.uid,source:'Yape',storedUsername:'Yape_'+username,username,sellerId,
      techEmail:d.email,titular:d.titular||d.name||username,phone:d.phone||'',saldo:0,
      newDevice:await legacyNeedsDeviceChange(signed.user.uid,legacy.id),legacyDoc:legacy.id};
  }catch(e){throw Error(friendlyError(e))}
}
async function changePasswordAndBind(profile,newPassword,pin){
  await ready;
  const hash=profile.newDevice?null:await hashPIN(pin);
  if(profile.legacyLocal===true&&profile.source==='Yape'){
    // El modo antiguo no cuenta con Firebase Authentication. V10 ya utilizaba
    // /users.password; cambiamos solo los campos PLUS mas la contrasena cuando
    // se detecta otro dispositivo. Nunca tocamos V10 deviceId ni aprobaciones.
    const ref=doc(db,'users',profile.legacyDoc);
    if(profile.newDevice&&(!newPassword||newPassword.length<6))
      throw Error('La nueva contrasena debe tener al menos 6 caracteres.');
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists()||snap.data()?.approved!==true||snap.data()?.appSource==='Plus')
        throw Error('Tu cuenta V10 no tiene aprobacion activa.');
      if(snap.data()?.sellerId!==profile.sellerId||
         String(snap.data()?.password||'')!==profile.legacyPassword)
        throw Error('La contrasena ha cambiado. Inicia sesion nuevamente.');
      const previous=String(snap.data()?.plusDeviceId||'');
      if(profile.newDevice){
        if(previous===deviceId())
          throw Error('El dispositivo ya está vinculado. Vuelve a iniciar sesión.');
        tx.update(ref,{password:newPassword,plusDeviceId:deviceId(),
          plusPasswordChangedAt:serverTimestamp()});
      }else{
        if(previous&&previous!==deviceId())
          throw Error('Nuevo dispositivo detectado. Vuelve a iniciar sesion.');
        if(!previous)tx.update(ref,{plusDeviceId:deviceId(),plusLinkedAt:serverTimestamp()});
      }
    });
    if(profile.newDevice){
      // V10 podra seguir usando la contrasena nueva. No vincular un PIN
      // hasta que la persona inicie sesion con la contrasena actualizada.
      localStorage.removeItem(BINDING);
      return {reloginRequired:true};
    }
    saveBinding(profile,hash);
    window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63=profile.uid;
    return {reloginRequired:false};
  }
  if(!auth.currentUser||auth.currentUser.uid!==profile.uid)
    throw Error('Verifica primero tu cuenta.');
  if(profile.newDevice){
    if(!newPassword||newPassword.length<6)
      throw Error('La nueva contrasena debe tener al menos 6 caracteres.');
    await updatePassword(auth.currentUser,newPassword);
    if(profile.source==='Yape'){
      await setDoc(doc(db,'plusLegacyDevices',profile.uid),{
        deviceId:deviceId(),source:'Yape',updatedAt:serverTimestamp()});
    }else{
      await updateDoc(doc(db,'plusUsers',profile.uid),{
        deviceId:deviceId(),passwordChangedAt:serverTimestamp()});
    }
    localStorage.removeItem(BINDING);
    await signOut(auth);
    return {reloginRequired:true};
  }
  if(profile.source==='Yape'){
    await setDoc(doc(db,'plusLegacyDevices',profile.uid),{
      deviceId:deviceId(),source:'Yape',updatedAt:serverTimestamp()});
  }
  saveBinding(profile,hash);
  window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63=profile.uid;
  return {reloginRequired:false};
}
async function loginWithPin(p){
  await ready;
  const binding=localRead(BINDING);
  if(!binding)throw Error('En este celular debes iniciar con tu usuario y contraseña primero.');
  // El correo que pasa la pantalla Angular puede corresponder a un perfil
  // anterior. No identifica la cuenta del PIN: manda el vinculo verificado.
  // Una cuenta distinta obliga a verificar usuario/contrasena y crear PIN nuevo
  // en openOriginalPIN(), donde se elimina el vinculo anterior.
  if(!await verifyPIN(String(p?.pin||''),binding.cred))throw Error('PIN incorrecto.');
  const user=await currentUser();
  if(!binding.legacyLocal&&(!user||user.uid!==binding.uid))
    throw Error('Tu sesion de Firebase termino. Ingresa nuevamente con tu usuario y contrasena.');
  let profile={...binding};
  if(binding.source==='Plus'){
    const d=await getDoc(doc(db,'plusUsers',binding.uid));
    if(!d.exists()||d.data()?.status!=='active')throw Error('Cuenta suspendida o no disponible.');
    await ensurePlusInPanel(binding.uid,d.data());
  }else{
    // La aprobación de V10 se consulta cada vez; PLUS no puede dar privilegios a una cuenta revocada.
    if(!binding.legacyDoc)throw Error('Vincula nuevamente tu cuenta V10 desde PLUS.');
    const legacy=await getDocFromServer(doc(db,'users',binding.legacyDoc));
    if(!legacy.exists()||legacy.data()?.approved!==true||legacy.data()?.appSource==='Plus')
      throw Error('Tu cuenta V10 no tiene aprobacion activa.');
    if(legacy.data()?.sellerId!==binding.sellerId)
      throw Error('La cuenta antigua no coincide con tu vendedor.');
    if(binding.legacyLocal){
      if(await legacyNeedsDeviceChange(binding.uid,binding.legacyDoc))
        throw Error('Esta cuenta se vinculo con otro celular. Inicia con tu contrasena.');
      const seller=await getDocFromServer(doc(db,'sellers',binding.sellerId));
      if(!seller.exists()||seller.data()?.active!==true)
        throw Error('El vendedor ya no esta activo.');
    }else if(await legacyNeedsDeviceChange(binding.uid)){
      throw Error('Esta cuenta se vinculo con otro celular. Inicia con tu contrasena.');
    }
  }
  // El teclado nativo y el perfil deben apuntar a la misma cuenta verificada.
  if(binding.techEmail)localStorage.setItem('email',binding.techEmail);
  // Both Yape V10 account types use their historical document ID for PLUS extras.
  // The original V10 approval always remains independent and takes precedence.
  const licenses=binding.source==='Yape'
    ? await getLegacyLicenses(binding.legacyDoc)
    : await getLicenses(binding.uid);
  // La escucha de licencias se inicia solo despues del PIN verificado.
  window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63=binding.uid;
  sessionStorage.setItem('xpress_plus_live_active_v1',binding.uid);
  window.dispatchEvent(new Event('xpress-plus-pin-verificado-v62'));
  return {status:true,token:tokenFor(profile,licenses),hidden:false};
}
function register(p){
  const d=getPending();
  if(!d||!d.username||!d.sellerId)return {status:false,msg:'Completa primero el registro PLUS.'};
  if(String(p?.email||'').toLowerCase()!==synthetic(d.username))return {status:false,msg:'Los datos del registro no coinciden.'};
  return {status:true,phone:d.phone,msg:'Continúa con tu PIN local.'};
}
function verifyClient(email){
  const b=localRead(BINDING);
  if(b?.techEmail===String(email||'').toLowerCase())return {status:true,titular:b.titular,phone:b.phone};
  return {status:false,msg:'Inicia sesión con tu usuario y contraseña.',phone:''};
}
function verifyCode(){return {status:false,msg:'La verificación por código de demostración ya no está disponible.'}}
function recoverPin(){return {status:false,msg:'El PIN es local. Primero verifica tu cuenta con usuario y contraseña.'}}
// El cierre de sesion no borra configuraciones ni contactos locales:
// elimina exclusivamente el PIN vinculado, el usuario actual y Firebase Auth.
// Cambio de PIN del dispositivo, NO cambia la contrasena Firebase ni la licencia.
// Solo puede hacerse en una sesion cuyo PIN ya fue validado en esta pestaña.
async function changeLocalPin(newPin){
  await ready;
  const binding=localRead(BINDING);
  if(!binding?.uid||!binding?.cred?.hash||
      window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63!==binding.uid||
      sessionStorage.getItem('xpress_plus_live_active_v1')!==binding.uid){
    throw Error('Por seguridad, ingresa primero con tu PIN para cambiarlo.');
  }
  if(!binding.legacyLocal){
    const user=await currentUser();
    if(!user||user.uid!==binding.uid)
      throw Error('Tu sesion termino. Ingresa nuevamente con tu cuenta.');
  }
  if(binding.source==='Plus'){
    const data=await getDocFromServer(doc(db,'plusUsers',binding.uid));
    if(!data.exists()||data.data()?.status!=='active')
      throw Error('Tu cuenta PLUS no esta activa.');
  }else if(binding.source==='Yape'){
    const legacy=await getDocFromServer(doc(db,'users',binding.legacyDoc));
    if(!legacy.exists()||legacy.data()?.approved!==true||legacy.data()?.sellerId!==binding.sellerId)
      throw Error('Tu cuenta no tiene una aprobacion vigente.');
    if(await legacyNeedsDeviceChange(binding.uid,binding.legacyDoc))
      throw Error('Este equipo ya no esta vinculado. Ingresa con tu contrasena.');
  }else{
    throw Error('No se encontro el perfil para cambiar el PIN.');
  }
  const hashed=await hashPIN(newPin);
  const current=localRead(BINDING);
  if(!current||current.uid!==binding.uid)
    throw Error('La cuenta cambio durante la operacion. Vuelve a ingresar.');
  saveBinding(binding,hashed);
  window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63=null;
  sessionStorage.removeItem('xpress_plus_live_active_v1');
  try{window.__XPRESS_PLUS_LICENSE_MONITOR_STOP?.();}catch(_){}
  window.__XPRESS_PLUS_PIN_REENTRY_LOCKED=true;
  return {status:true};
}
async function logoutAndClear(){
  try{window.__XPRESS_PLUS_LICENSE_MONITOR_STOP?.();}catch(_){}
  try{
    localStorage.removeItem(BINDING);
    localStorage.removeItem('email');
    sessionStorage.removeItem(PENDING);
  }catch(_){}
  window.__PLUS_PENDING_V26=null;
  window.__XPRESS_PLUS_ACCESS_PIN_SETUP=null;
  window.__XPRESS_PLUS_NATIVE_PIN=false;
  window.__XPRESS_PLUS_PIN_REENTRY_LOCKED=false;
  window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63=null;
  await signOut(auth);
}
const XPressRemote={register,verifyClient,verifyCode,
  createPin:async p=>{
    const pin=String(p?.pin||'');
    if(typeof window.__XPRESS_PLUS_ACCESS_PIN_SETUP==='function'){
      const result=await window.__XPRESS_PLUS_ACCESS_PIN_SETUP(pin);
      window.__XPRESS_PLUS_ACCESS_PIN_SETUP=null;
      return result;
    }
    return finalize(pin);
  },login:loginWithPin,recoverPin,
  checkUsername,registerStart,completePlusProfile,setPending,accessWithPassword,changePasswordAndBind,loadBinding:()=>localRead(BINDING),
  clearBinding:()=>{localStorage.removeItem(BINDING);localStorage.removeItem('email');window.__XPRESS_PLUS_PIN_VERIFIED_UID_V63=null;},changeLocalPin,logoutAndClear,synthetic,friendlyError};
window.PlusCloud=XPressRemote;
export {XPressRemote};

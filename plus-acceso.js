/* PLUS V26: primer acceso por usuario/contrasena, despues PIN local del dispositivo. */
(function(){
  'use strict';
  const ID='plus-access-v26';
  let overlay=null,mode='login',profile=null,busy=false,remote=null;
  // El login PLUS solo se abre cuando el usuario toca el boton de la portada.
  let requestedLogin=false,redirectingToWelcome=false;
  const bindingKey='xpress_plus_device_binding_v1';
  // V72: la ventana de ingreso se abre encima de la portada; un paso
  // de historial propio permite volver con el boton del celular.
  const BACK_KEY='__xpressPlusBackV72';
  let backToken='',backPath='',cleaningToken='';
  function armBack(){
    if(backToken)return;
    try{
      const token='login-'+Date.now()+'-'+Math.random().toString(36).slice(2);
      const prev=history.state && typeof history.state==='object'?history.state:{};
      history.pushState({...prev,[BACK_KEY]:token},'',location.href);
      backToken=token;backPath=location.pathname;
    }catch(_){}
  }
  function releaseBack(){
    if(!backToken)return;
    const token=backToken;
    if(location.pathname!==backPath||history.state?.[BACK_KEY]!==token){
      backToken='';backPath='';return;
    }
    cleaningToken=token;
    try{history.back()}catch(_){backToken='';cleaningToken='';}
  }
  function onBackHistory(event){
    if(!backToken||history.state?.[BACK_KEY]===backToken)return;
    const token=backToken,sameRoute=location.pathname===backPath;
    backToken='';backPath='';
    if(cleaningToken===token){
      cleaningToken='';
      if(sameRoute)event.stopImmediatePropagation();
      return;
    }
    if(!overlay)return;
    if(sameRoute)event.stopImmediatePropagation();
    if(busy){armBack();return;}
    requestedLogin=false;close();
  }
  window.addEventListener('popstate',onBackHistory,true);
  const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function field(id,label,kind='text',value=''){
    const inputAttrs=id==='acc-vendor'?' autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"':id==='acc-user'?' autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"':'';
    return `<div class="plus-field"><label for="${id}">${label}</label><input id="${id}" type="${kind}" value="${esc(value)}"${inputAttrs} required></div>`;
  }
  function navigateTo(route,replace){
    const target=new URL(route,document.baseURI);
    if(location.pathname===target.pathname)return;
    try{
      history[replace?'replaceState':'pushState'](history.state,'',target.pathname+target.search+target.hash);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }catch(_){location.assign(target.href)}
  }
  function openLoginFromWelcome(e){
    const button=e.target?.closest?.('button');
    if(!button||!button.closest('app-register')||button.getAttribute('label')!=='Ya tengo una cuenta Yape')return;
    // Evitar la antigua pantalla intermedia que solo solicitaba correo.
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
    requestedLogin=true;
    if(!overlay){overlay=document.createElement('div');overlay.id=ID;overlay.className='plus-access-overlay';document.body.appendChild(overlay);render()}
    armBack();
  }
  function render(){
    if(!overlay)return;
    const login=mode==='login',change=mode==='change',pin=mode==='pin';
    overlay.innerHTML=`<div class="plus-header"><div class="plus-top">${login?'<button class="plus-back" type="button" id="plus-access-back" aria-label="Volver">‹</button>':''}<h1>${login?'Ingresar a tu cuenta':change?'Nuevo dispositivo':'Crear PIN local'}</h1></div><p class="plus-head-note">${login?'Ingresa con tu ID del vendedor, usuario y contraseña de Yape o PLUS.':change?'Se detectó un dispositivo diferente al registrado. Cambia tu contraseña. Después inicia sesión y configura tu PIN en la pantalla morada original.':'Este PIN se guarda solo en este celular. No se sube a Firebase.'}</p></div>
      <section class="plus-body"><form id="plus-access-form" novalidate>
      ${login?field('acc-vendor','ID del vendedor')+field('acc-user','Usuario')+field('acc-pass','Contraseña','password'):
        (change?field('acc-newpass','Nueva contraseña (mínimo 6 caracteres)','password'):
          field('acc-pin','Nuevo PIN de 6 dígitos','password')+field('acc-confirm','Confirmar PIN','password'))}
      <p class="plus-error" id="plus-access-error" role="alert"></p>
      <button type="submit" class="plus-action" id="plus-access-button"><span class="plus-spinner"></span><span class="plus-button-text">${login?'Ingresar':change?'Cambiar contraseña':'Guardar PIN local'}</span></button>
      </form>${login?'':'<p class="plus-footer">No guardamos tu PIN en Firebase.</p>'}
      </section>`;
    overlay.querySelector('form').addEventListener('submit',submit);
    if(login){
      // Conservar solo MAYÚSCULAS para el ID del vendedor al escribir o pegar.
      const seller=overlay.querySelector('#acc-vendor');
      seller.addEventListener('input',()=>{
        const previous=seller.value,normalized=previous.toUpperCase();
        if(previous!==normalized){
          const start=seller.selectionStart,end=seller.selectionEnd;
          seller.value=normalized;
          if(start!==null&&end!==null)seller.setSelectionRange(start,end);
        }
      });
      // El usuario no admite espacios, tampoco cuando se pega texto.
      const user=overlay.querySelector('#acc-user');
      user.addEventListener('beforeinput',event=>{
        if(event.inputType==='insertText'&&/\s/.test(event.data||''))event.preventDefault();
      });
      user.addEventListener('input',()=>{
        const previous=user.value,normalized=previous.replace(/\s+/g,'');
        if(previous!==normalized){
          const start=user.selectionStart,end=user.selectionEnd;
          user.value=normalized;
          if(start!==null&&end!==null){
            const pos=n=>previous.slice(0,n).replace(/\s+/g,'').length;
            user.setSelectionRange(pos(start),pos(end));
          }
        }
      });
    }
    const back=overlay.querySelector('#plus-access-back');
    if(back)back.addEventListener('click',()=>{if(busy)return;requestedLogin=false;close();});
  }
  function msg(s){const el=overlay?.querySelector('#plus-access-error');if(el)el.textContent=s}
  function setLoading(s){busy=s;const b=overlay?.querySelector('#plus-access-button');if(b){b.disabled=s;b.classList.toggle('loading',s)}}
  function close(){releaseBack();overlay?.remove();overlay=null;profile=null;mode='login';}
  function openOriginalPIN(){
    const native=window.__XPRESS_PLUS_NATIVE_REGISTER;
    if(!native||!native.Form||typeof native.onClick!=='function'){
      throw Error('No se encontró el teclado morado del PIN. Regresa a la portada e inténtalo nuevamente.');
    }
    const verified=profile;
    const api=remote;
    // Cada ingreso verificado configura UN PIN local nuevo. Un PIN anterior,
    // incluso de otra cuenta en el mismo celular, no se reutiliza.
    api.clearBinding();
    localStorage.setItem('email',verified.techEmail);
    window.__XPRESS_PLUS_ACCESS_PIN_SETUP=null;
    // Only keep the verified profile in memory for the PIN setup. Never store the password here.
    window.__XPRESS_PLUS_ACCESS_PIN_SETUP=async(pin)=>{
      const result=await api.changePasswordAndBind(verified,'',pin);
      if(result?.reloginRequired)throw Error('Debes ingresar nuevamente con tu nueva contraseña.');
      return {status:true,msg:verified.titular||verified.username};
    };
    native.Form.get('email')?.setValue(verified.techEmail);
    native.Form.get('titular')?.setValue(verified.titular||verified.username);
    native.Form.get('phone')?.setValue(verified.phone||'');
    native.pinTeclado=[];
    native.primerPIN=null;
    native.faseRepeticion=false;
    native.mensajeClave='Ingresa tu clave Yape';
    requestedLogin=false;
    close();
    window.__XPRESS_PLUS_NATIVE_PIN=true;
    window.dispatchEvent(new CustomEvent('xpress-plus-native-pin'));
  }
  async function submit(ev){
    ev.preventDefault();if(busy)return;
    const val=id=>overlay.querySelector('#'+id)?.value.trim()||'';
    if(mode==='login'){
      const vendor=val('acc-vendor').toUpperCase(),user=val('acc-user').replace(/\s+/g,''),pass=val('acc-pass');
      if(!vendor||!user||!pass){msg('Completa todos los campos.');return}
      setLoading(true);msg('');
      try{
        remote=(await import('./plus-remote.js?v=61')).XPressRemote;
        profile=await remote.accessWithPassword(vendor,user,pass);
        if(profile.newDevice){mode='change';render();}
        else openOriginalPIN();
      }catch(e){msg(e.message||'No se pudo verificar tu cuenta.')}finally{setLoading(false)}
      return;
    }
    const pass=mode==='change'?val('acc-newpass'):'';
    if(mode==='change'&&pass.length<6){msg('La nueva contraseña debe tener al menos 6 caracteres.');return}
    const pin=mode==='pin'?val('acc-pin'):null;
    if(mode==='pin'&&!/^\d{6}$/.test(pin||'')){msg('El PIN debe tener 6 números.');return}
    if(mode==='pin'&&pin!==val('acc-confirm')){msg('Los PIN no coinciden.');return}
    setLoading(true);msg('');
    try{
      const outcome=await remote.changePasswordAndBind(profile,pass,pin);
      if(outcome?.reloginRequired){
        profile=null;mode='login';requestedLogin=true;render();
        msg('Contrasena actualizada. Ingresa nuevamente para crear tu PIN local.');
        return;
      }
      const fromWelcome=!!document.querySelector('app-register');
      requestedLogin=false;
      close();
      // Ir al teclado nativo con el PIN vinculado; no regresar al formulario de bienvenida.
      if(fromWelcome)navigateTo('login',false);
      // El teclado original ya permite acceder con el nuevo PIN local.
      // Se conserva el flujo normal de ingreso.
    }catch(e){msg(e.message||'No se pudo configurar tu PIN.')}finally{setLoading(false)}
  }
  function refresh(){
    const native=document.querySelector('app-auth');
    const welcome=document.querySelector('app-register');
    const inRegistration=!!document.querySelector('app-register input#titular');
    let bound=false;
    try{bound=!!JSON.parse(localStorage.getItem(bindingKey)||'null')?.uid}catch(_){bound=false}
    if(welcome&&!native)redirectingToWelcome=false;
    // Cuando Angular entra a /login de forma automatica (p. ej., por un correo
    // de una instalacion anterior), devolver a la portada en lugar de mostrar PLUS.
    if(native&&!requestedLogin&&!bound){
      if(overlay&&!busy)close();
      if(!redirectingToWelcome){redirectingToWelcome=true;navigateTo('register',true)}
      return;
    }
    // El acceso remoto aparece solo si se eligio expresamente ingresar.
    const show=requestedLogin&&(welcome||native);
    if(show&&!inRegistration){
      if(!overlay){overlay=document.createElement('div');overlay.id=ID;overlay.className='plus-access-overlay';document.body.appendChild(overlay);render()}
    }else if(overlay&&!busy){close()}
  }
  // Cierre completo SOLO cuando el usuario confirma "Cerrar Sesion".
  // Al reabrir la app no debe reconocerse el PIN de una sesion cerrada.
  function fullLogout(){
    try{window.__XPRESS_PLUS_LICENSE_MONITOR_STOP?.();}catch(_){}
    requestedLogin=false;
    redirectingToWelcome=false;
    close();
    try{
      localStorage.removeItem(bindingKey);
      localStorage.removeItem('email');
      localStorage.removeItem('token');
      sessionStorage.removeItem('xpress_plus_pending_v1');
    }catch(_){}
    window.__PLUS_PENDING_V26=null;
    window.__XPRESS_PLUS_ACCESS_PIN_SETUP=null;
    window.__XPRESS_PLUS_NATIVE_PIN=false;
    window.__XPRESS_PLUS_PIN_REENTRY_LOCKED=false;
    // La identidad Firebase tambien debe cerrar sesion, no solo el token Angular.
    // Si el modulo ya esta cargado lo usamos; si no, lo abrimos en segundo plano.
    try{
      const cloud=window.PlusCloud;
      if(cloud&&typeof cloud.logoutAndClear==='function'){
        Promise.resolve(cloud.logoutAndClear()).catch(()=>{});
      }else{
        import('./plus-remote.js?v=45').then(m=>m.XPressRemote.logoutAndClear()).catch(()=>{});
      }
    }catch(_){}
  }
  window.__XPRESS_PLUS_FULL_LOGOUT=fullLogout;
  function start(){
    document.addEventListener('click',openLoginFromWelcome,true);
    const mo=new MutationObserver(refresh);
    mo.observe(document.body,{subtree:true,childList:true});
    refresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();

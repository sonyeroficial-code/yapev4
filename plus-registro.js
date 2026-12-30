/* Registro PLUS V31: Firebase al pulsar Crear y PIN con pantalla nativa morada Yape. */
(function(){
  'use strict';
  const OVERLAY_ID='plus-registration-v25';
  const PENDING='xpress_plus_pending_v1';
  let cloudPromise=null;
  async function cloud(){return (cloudPromise ||= import('./plus-remote.js?v=61').then(m=>m.XPressRemote))}
  let overlay=null,stage=1,busy=false,first=null,second=null,completed=false,pinScreen=false;
  let alreadySubmitted=false;
  // V72: el formulario es un overlay, no una ruta Angular. Darle su propia
  // entrada de historial permite usar el boton Atrás de Android sin salir de PLUS.
  const BACK_KEY='__xpressPlusBackV72';
  let backToken='',backPath='',cleaningToken='';
  function armBack(){
    if(backToken)return;
    try{
      const token='register-'+Date.now()+'-'+Math.random().toString(36).slice(2);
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
    if(!backToken || history.state?.[BACK_KEY]===backToken)return;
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
    if(stage===2){stage=1;render();armBack();return;}
    try{sessionStorage.removeItem(PENDING)}catch(_){}
    remove();
  }
  window.addEventListener('popstate',onBackHistory,true);
  function input(id,label,type='text',placeholder='',extra=''){
    return `<div class="plus-field"><label for="${id}">${label}</label><input id="${id}" type="${type}" placeholder="${placeholder}" ${extra}></div>`;
  }
  function initial(){
    return [
      input('plus-vendor','ID del vendedor','text','ID de Telegram o usuario','autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required'),
      input('plus-user','Usuario','text','Ejemplo: sonyer','autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="24" required'),
      input('plus-pass','Contraseña','password','Mínimo 6 caracteres','autocomplete="new-password" minlength="6" required'),
      input('plus-mail','Correo electrónico (opcional)','email','correo@ejemplo.com','autocomplete="email"'),
    ].join('');
  }
  function data(){
    return [
      input('plus-balance','Saldo inicial','number','Ejemplo: 100.00','min="0" max="999999999" step="0.01" required inputmode="decimal"'),
      input('plus-name','Nombre del titular','text','Nombre completo','maxlength="100" required'),
      input('plus-phone','Número de celular','tel','9 dígitos','inputmode="numeric" maxlength="9" pattern="[0-9]{9}" required'),
    ].join('');
  }
  function render(){
    if(!overlay)return;
    overlay.innerHTML=`<section class="plus-header">
        <div class="plus-top"><button class="plus-back" id="plus-prev" type="button" aria-label="Volver">‹</button><h1>${stage===1?'Crear una Cuenta':'Datos de la cuenta'}</h1></div>
        <p class="plus-head-note">${stage===1?'Ingresa el ID de tu vendedor y crea tus datos de acceso. El correo es opcional.':'Configura tu saldo, nombre y celular. Después crearás el PIN local.'}</p>
        <div class="plus-steps"><span class="active"></span><span class="${stage>=2?'active':''}"></span><span class="${stage===3?'active':''}"></span></div>
      </section><section class="plus-body"><form id="plus-form" novalidate>${stage===1?initial():data()}
        <p class="plus-error" role="alert" id="plus-error"></p>
        <button type="submit" class="plus-action" id="plus-create"><span class="plus-spinner"></span><span class="plus-button-text">${stage===1?'Crear':'Continuar'}</span></button>
      </form></section>`;
    overlay.querySelector('#plus-prev').addEventListener('click',back);
    overlay.querySelector('#plus-form').addEventListener('submit',submit);
    for(const el of overlay.querySelectorAll('input'))el.addEventListener('input',()=>{
      setError('');const btn=overlay.querySelector('#plus-create');
      btn.classList.remove('duplicate');btn.querySelector('.plus-button-text').textContent=stage===1?'Crear':'Continuar';
    });
    if(stage===2){
      const phone=overlay.querySelector('#plus-phone');
      if(phone){
        phone.addEventListener('input',()=>{
          const before=phone.value;
          const cleaned=before.replace(/\D/g,'').slice(0,9);
          if(before!==cleaned)phone.value=cleaned;
        });
        phone.addEventListener('paste',event=>{
          const text=event.clipboardData?.getData('text');
          if(typeof text!=='string')return;
          event.preventDefault();
          let digits=text.replace(/\D/g,'');
          if(/^519\d{8}$/.test(digits))digits=digits.slice(2);
          const start=phone.selectionStart??phone.value.length;
          const end=phone.selectionEnd??start;
          phone.value=(phone.value.slice(0,start)+digits+phone.value.slice(end)).replace(/\D/g,'').slice(0,9);
          phone.dispatchEvent(new Event('input',{bubbles:true}));
        });
      }
    }
    if(stage===2&&second){
      for(const [id,k] of [['plus-balance','saldo'],['plus-name','titular'],['plus-phone','phone']])overlay.querySelector('#'+id).value=second[k]||'';
    }
    if(stage===1){
      // Convertir el ID del vendedor realmente a mayúsculas, incluso al pegar texto.
      const vendorInput=overlay.querySelector('#plus-vendor');
      vendorInput.addEventListener('input',()=>{
        const value=vendorInput.value, next=value.toUpperCase();
        if(value!==next){
          const start=vendorInput.selectionStart,end=vendorInput.selectionEnd;
          vendorInput.value=next;
          if(start!==null&&end!==null)vendorInput.setSelectionRange(start,end);
        }
      });
      // No permitir espacios al escribir, pegar ni autocompletar el usuario.
      const userInput=overlay.querySelector('#plus-user');
      userInput.addEventListener('beforeinput',event=>{
        if(event.inputType==='insertText'&&/\s/.test(event.data||''))event.preventDefault();
      });
      userInput.addEventListener('input',()=>{
        const value=userInput.value,next=value.replace(/\s+/g,'');
        if(value!==next){
          const start=userInput.selectionStart,end=userInput.selectionEnd;
          userInput.value=next;
          if(start!==null&&end!==null){
            const cleanPos=pos=>value.slice(0,pos).replace(/\s+/g,'').length;
            userInput.setSelectionRange(cleanPos(start),cleanPos(end));
          }
        }
      });
      if(first){
        for(const [id,k] of [['plus-vendor','vendor'],['plus-user','user'],['plus-mail','mail']])overlay.querySelector('#'+id).value=first[k]||'';
      }
    }
  }
  function setError(message){const el=overlay?.querySelector('#plus-error');if(el)el.textContent=message}
  function loading(on,text){busy=on;const btn=overlay?.querySelector('#plus-create');if(!btn)return;btn.disabled=on;btn.classList.toggle('loading',on);btn.querySelector('.plus-button-text').textContent=text||(stage===1?'Crear':'Continuar')}
  function back(){
    if(busy)return;
    if(stage===2){stage=1;render();return}
    try{sessionStorage.removeItem(PENDING)}catch(_){}
    remove(); // The native welcome page stays at slide 0.
  }
  function remove(){releaseBack();if(overlay){overlay.remove();overlay=null}stage=1;busy=false;first=null;second=null;alreadySubmitted=false}
  function openFromWelcome(event){
    const button=event.target?.closest?.('button');
    if(!button||!button.closest('app-register')||button.getAttribute('label')!=='Crear una cuenta')return;
    // Never enter the old titular/correo registration screen.
    event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
    if(overlay||window.__XPRESS_PLUS_NATIVE_PIN)return;
    pinScreen=false;stage=1;first=null;second=null;
    overlay=document.createElement('div');overlay.id=OVERLAY_ID;
    document.body.appendChild(overlay);render();armBack();
  }

  async function submit(ev){
    ev.preventDefault();if(busy)return;
    const q=s=>overlay.querySelector(s).value.trim();
    if(stage===1){
      const vendor=q('#plus-vendor').toUpperCase(),user=q('#plus-user').replace(/\s+/g,'').replace(/^plus_/i,''),password=overlay.querySelector('#plus-pass').value,mail=q('#plus-mail');
      if(!vendor || !/^[\w@.-]{2,40}$/.test(vendor)){setError('Ingresa un ID de vendedor válido.');return}
      if(!/^[a-zA-Z0-9_]{3,24}$/.test(user)){setError('Usuario de 3 a 24 caracteres, sin espacios.');return}
      if(password.length<6){setError('La contraseña debe tener al menos 6 caracteres.');return}
      if(mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)){setError('Ingresa un correo válido o déjalo vacío.');return}
      loading(true,'Verificando usuario...');
      try{
        const api=await cloud();
        // Tras comprobar disponibilidad se crea la cuenta en la base AHORA.
        loading(true,'Creando cuenta...');
        const verified=await api.registerStart(vendor,user,password,mail);
        first={vendor, user:verified.username, username:verified.username, sellerId:verified.sellerId, mail, uid:verified.uid, techEmail:verified.techEmail};
        stage=2;loading(false);render();
      }catch(e){
        loading(false);const message=e.message||'Error al conectar con Firebase.';
        if(message.includes('Usuario ya registrado')){
          const btn=overlay.querySelector('#plus-create');btn.classList.add('duplicate');
          btn.querySelector('.plus-button-text').textContent='Usuario ya registrado';
        }
        setError(message);
      }
      return;
    }
    const balance=q('#plus-balance'),name=q('#plus-name'),phone=q('#plus-phone').replace(/\D/g,'').replace(/^51(?=9\d{8}$)/,'');
    if(balance==='' || !Number.isFinite(Number(balance)) || Number(balance)<0){setError('Ingresa un saldo válido.');return}
    if(name.length<2){setError('Ingresa el nombre del titular.');return}
    if(!/^9\d{8}$/.test(phone)){setError('Ingresa un celular de 9 dígitos.');return}
    loading(true,'Guardando cuenta...');
    try{
      second={saldo:Number(balance),titular:name,phone};
      const api=await cloud();
      await api.completePlusProfile({...first,...second});
      const native=window.__XPRESS_PLUS_NATIVE_REGISTER;
      if(!native||!native.Form||typeof native.onClick!=='function'){
        throw Error('No se encontró el teclado original del PIN. Recarga la aplicación.');
      }
      // Al crear otra cuenta, nunca heredar el PIN ni la identidad local previa.
      // El PIN nuevo se guardará solo al confirmarlo en el teclado morado original.
      window.__XPRESS_PLUS_ACCESS_PIN_SETUP=null;
      api.clearBinding();
      localStorage.setItem('email',first.techEmail);
      native.Form.get('email')?.setValue(first.techEmail);
      native.Form.get('titular')?.setValue(second.titular);
      native.Form.get('phone')?.setValue(second.phone);
      native.pinTeclado=[];
      native.primerPIN=null;
      native.faseRepeticion=false;
      native.mensajeClave='Ingresa tu clave Yape';
      // Angular recibe este evento en su zona y renderiza su slide 4 original.
      pinScreen=true;
      window.__XPRESS_PLUS_NATIVE_PIN=true;
      window.dispatchEvent(new CustomEvent('xpress-plus-native-pin'));
      remove();
    }catch(e){loading(false);setError(e?.message||'No se pudo guardar tu cuenta en Firebase.');}
  }
  function refresh(){
    // Native PIN creation uses slide 4: it must remain fully functional.
    if(pinScreen){
      if(!window.__XPRESS_PLUS_NATIVE_PIN)pinScreen=false;
      else return;
    }
    const register=document.querySelector('app-register');
    if(!register){if(overlay)remove();return}
    // If a stale Angular route opens an obsolete login or registration page,
    // return to the welcome slide. These screens no longer belong to PLUS.
    const native=window.__XPRESS_PLUS_NATIVE_REGISTER;
    if(native && native.slide>=1 && native.slide<=3 && !window.__XPRESS_PLUS_NATIVE_PIN){
      if(typeof native.onBack==='function')native.onBack();
      else native.slide=0;
    }
  }
  const watcher=new MutationObserver(refresh);
  function start(){
    document.addEventListener('click',openFromWelcome,true);
    watcher.observe(document.body,{childList:true,subtree:true});
    refresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();

})();

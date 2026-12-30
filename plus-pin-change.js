/* PLUS V63: cambio de PIN local despues de un acceso verificado. */
(function(){
  'use strict';
  const ID='plus-pin-change-v63';
  let root=null,first='',digits='',phase=0,busy=false;
  const numbers=['1','2','3','4','5','6','7','8','9','','0','borrar'];
  function escapeHTML(text){return String(text||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function screen(message=''){
    if(!root)return;
    const title=phase===0?'Nuevo PIN':'Confirmar PIN';
    const subtitle=phase===0?'Ingresa tu nuevo PIN de 6 d\u00edgitos.':'Repite los 6 d\u00edgitos para confirmar el cambio.';
    const dots=Array.from({length:6},(_,i)=>`<span class="plus-pin-dot ${i<digits.length?'filled':''}"></span>`).join('');
    root.innerHTML=`<div class="plus-pin-top"><button type="button" class="plus-pin-back" data-action="cerrar" aria-label="Volver">&#8592;</button><strong>Cambiar PIN</strong></div>
      <div class="plus-pin-body"><img src="auth/password/change_password.webp" alt="Candado" class="plus-pin-hero">
      <h2>${title}</h2><p>${subtitle}</p>
      <div class="plus-pin-dots" aria-label="${digits.length} de 6 d\u00edgitos">${dots}</div>
      <p class="plus-pin-feedback" role="alert">${escapeHTML(message)}</p>
      <div class="plus-pin-keypad">${numbers.map(n=>n===''?'<span></span>':`<button type="button" data-digit="${n}" ${busy?'disabled':''}>${n==='borrar'?'&#9003;':n}</button>`).join('')}</div>
      <p class="plus-pin-caption">No necesitas ingresar el PIN anterior.</p></div>`;
  }
  function close(){if(root){root.remove();root=null;} first='';digits='';phase=0;busy=false;}
  function pinDone(){
    if(phase===0){
      first=digits;digits='';phase=1;screen();return;
    }
    if(first!==digits){first='';digits='';phase=0;screen('Los PIN no coinciden. Int\u00e9ntalo nuevamente.');return;}
    const pin=digits;busy=true;screen('Guardando tu nuevo PIN...');
    const api=window.PlusCloud;
    Promise.resolve(api?.changeLocalPin?.(pin)).then(result=>{
      if(!result?.status)throw Error('No se pudo actualizar el PIN.');
      close();
      // Regresar al teclado original usando el router de la app.
      // La ruta /login es virtual (Angular): una recarga HTTP directa da
      // "File not found" en Acode y en servidores sin SPA fallback.
      const target=new URL('login',document.baseURI);
      try{
        history.replaceState(history.state,'',target.pathname+target.search+target.hash);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }catch(_){
        // Si no existe history/PopStateEvent, reabrir el archivo real,
        // nunca pedir directamente al servidor la ruta virtual /login.
        location.replace(new URL('index.html',document.baseURI).href);
      }
    }).catch(err=>{busy=false;first='';digits='';phase=0;screen(err?.message||'No se pudo cambiar el PIN.');});
  }
  function tap(event){
    const button=event.target.closest('button');if(!button||busy)return;
    if(button.dataset.action==='cerrar'){close();return;}
    const digit=button.dataset.digit;
    if(!digit)return;
    if(digit==='borrar'){digits=digits.slice(0,-1);screen();return;}
    if(!/^\d$/.test(digit)||digits.length>=6)return;
    digits+=digit;
    if(digits.length===6){pinDone();}else screen();
  }
  function start(){
    if(root)return;
    const binding=window.PlusCloud?.loadBinding?.();
    if(!binding?.uid||!binding?.cred?.hash){
      alert('Ingresa con tu cuenta y PIN antes de cambiarlo.');return;
    }
    phase=0;digits='';first='';busy=false;
    root=document.createElement('div');root.id=ID;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
    root.setAttribute('aria-label','Cambiar PIN');document.body.appendChild(root);
    root.addEventListener('click',tap);screen();
  }
  window.__XPRESS_PLUS_START_CHANGE_PIN=start;
})();

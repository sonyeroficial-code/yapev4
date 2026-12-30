/* App Plus V66 - un mismo ajuste de buscador para ambos disenos de Home. */
(function () {
  "use strict";
  var KEY = "xpress_plus_show_home_search_v66";
  function isEnabled() {
    try { return localStorage.getItem(KEY) !== "0"; }
    catch (_) { return true; }
  }
  try {
    if (localStorage.getItem(KEY) === null) localStorage.setItem(KEY, "1");
  } catch (_) {}
  window.__XPRESS_PLUS_SHOW_HOME_SEARCH__ = isEnabled;

  function addControl() {
    var forms = document.querySelectorAll("app-form-settings");
    for (var f = 0; f < forms.length; f++) {
      var form = forms[f];
      if (form.querySelector("#xpress-show-home-search")) continue;
      var labels = form.querySelectorAll("label");
      var anchor = null;
      for (var i = 0; i < labels.length; i++) {
        if ((labels[i].textContent || "").trim() === "Mostrar anuncio") {
          anchor = labels[i].parentElement;
          break;
        }
      }
      if (!anchor || !anchor.parentElement) continue;

      var row = document.createElement("div");
      row.className = anchor.className || "flex align-items-center gap-2 text-sm mb-1";
      row.classList.add("xpress-buscador-ajuste");
      var check = document.createElement("input");
      check.type = "checkbox";
      check.id = "xpress-show-home-search";
      check.className = "xpress-buscador-check";
      check.checked = isEnabled();
      check.setAttribute("aria-label", "Mostrar buscador en Home");
      var label = document.createElement("label");
      label.htmlFor = check.id;
      label.textContent = "Mostrar buscador";
      row.appendChild(check);
      row.appendChild(label);
      anchor.insertAdjacentElement("afterend",row);

      check.addEventListener("change", function () {
        try { localStorage.setItem(KEY, this.checked ? "1" : "0"); }
        catch (_) {}
      });
    }
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; addControl(); });
  }
  function start() {
    addControl();
    var obs = new MutationObserver(schedule);
    obs.observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();

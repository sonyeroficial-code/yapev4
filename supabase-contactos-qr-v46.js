(function () {
  "use strict";
  // Public endpoints and publishable key are the same ones used by V10.
  // This bridge handles only directory lookup and user-requested contact/QR saving.
  const ROOT = "https://zsbtgznbqsbkqbpfnume.supabase.co/functions/v1/";
  const GLOBAL = ROOT + "sonyer-global";
  const TRANSFERS = ROOT + "sonyer-transfers";
  const KEY = "sb_publishable__R2O4H6CNwKvWJh3Zczu3A_Jr4fnITf";
  const CONTACTS = "contactos";
  const QRS = "qr_contactos";
  const QUEUE = "xpress-plus-supabase-directory-pending-v46";
  const nativeFetch = window.fetch.bind(window);
  let flushing = false;

  function read(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key) || "null"); return value == null ? fallback : value; }
    catch (_) { return fallback; }
  }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {} }
  function normalizePhone(value) {
    let phone = String(value == null ? "" : value).replace(/\D/g, "");
    if (phone.length === 11 && phone.startsWith("51")) phone = phone.slice(2);
    return /^9\d{8}$/.test(phone) ? phone : "";
  }
  function normalizeQR(value) {
    let qr = String(value == null ? "" : value);
    try { qr = qr.normalize("NFKC"); } catch (_) {}
    return qr.replace(/[\u0000-\u001f\u007f\u200b-\u200d\u2060\ufeff]/g, "").trim();
  }
  function qrKey(value) {
    let qr = normalizeQR(value);
    try { const decoded = decodeURIComponent(qr); if (decoded) qr = normalizeQR(decoded); } catch (_) {}
    return qr.replace(/\s+/g, "");
  }
  function clientId() {
    let id = "";
    try { id = String(localStorage.getItem("sonyer-public-client-id") || "").trim(); } catch (_) {}
    if (!id) {
      id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "web-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
      try { localStorage.setItem("sonyer-public-client-id", id); } catch (_) {}
    }
    return id;
  }
  function findRecord(result, fallbackPhone) {
    const pending = [result];
    const visited = new Set();
    while (pending.length) {
      const item = pending.shift();
      if (!item || typeof item !== "object" || visited.has(item)) continue;
      visited.add(item);
      if (Array.isArray(item)) { pending.push(...item); continue; }
      const name = String(item.name || item.nombre || item.display_name || item.receiverName || item.titular || "").replace(/\s+/g, " ").trim();
      const phone = normalizePhone(item.phone || item.number || item.numero || item.phoneNumber || item.celular || fallbackPhone);
      const app = String(item.app || item.destino || item.walletName || item.entidad || "Yape").trim() || "Yape";
      if (name && (phone || !fallbackPhone)) return { name, phone, app };
      for (const field of ["user", "contact", "qr", "data", "result", "row", "rows", "item", "items", "record", "records", "datos"]) {
        if (item[field]) pending.push(item[field]);
      }
    }
    return null;
  }
  async function call(endpoint, action, payload, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || 6500);
    try {
      const response = await nativeFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: KEY, Authorization: "Bearer " + KEY, "x-client-info": "xpress-plus-v46-directory" },
        body: JSON.stringify(Object.assign({ action, client_id: clientId() }, payload || {})),
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(String(data.error || "Supabase no respondio"));
      return data;
    } finally { clearTimeout(timer); }
  }
  function rememberContact(contact) {
    if (!contact || !contact.phone || !contact.name) return;
    const list = read(CONTACTS, []);
    if (!Array.isArray(list)) return;
    const existing = list.findIndex(item => normalizePhone(item && (item.numero || item.phone || item.celular)) === contact.phone);
    const item = { nombre: contact.name, numero: contact.phone, app: contact.app || "Yape" };
    if (existing >= 0) list[existing] = Object.assign({}, list[existing], item);
    else list.push(item);
    write(CONTACTS, list);
    try { localStorage.setItem("FULLNAME_CACHE_" + contact.phone, contact.name); } catch (_) {}
  }
  function rememberQr(qr) {
    if (!qr || !qr.qr || !qr.name) return;
    const list = read(QRS, []);
    if (!Array.isArray(list)) return;
    const id = qrKey(qr.qr);
    const index = list.findIndex(item => qrKey(item && (item.qr || item.qr_key || item.value)) === id);
    const item = { qr: qr.qr, qr_key: id, number: qr.phone || "NA", phone: qr.phone || "", name: qr.name, nombre: qr.name, app: qr.app || "QR", destino: qr.app || "QR" };
    if (index >= 0) list[index] = Object.assign({}, list[index], item);
    else list.push(item);
    write(QRS, list);
    if (qr.phone) rememberContact(qr);
  }
  function fromLocalQr(raw) {
    const id = qrKey(raw);
    const list = read(QRS, []);
    if (!Array.isArray(list)) return null;
    const item = list.find(value => value && qrKey(value.qr || value.qr_key || value.codigo || value.qr_data || value.value) === id);
    return item ? findRecord(item) : null;
  }
  function queue(endpoint, action, payload) {
    const list = read(QUEUE, []);
    const current = Array.isArray(list) ? list : [];
    current.push({ endpoint, action, payload });
    write(QUEUE, current.slice(-100));
  }
  async function flush() {
    if (flushing || !navigator.onLine) return;
    flushing = true;
    try {
      const list = read(QUEUE, []);
      if (!Array.isArray(list) || !list.length) return;
      const remaining = [];
      for (const job of list) {
        try { await call(job.endpoint, job.action, job.payload, 6500); }
        catch (_) { remaining.push(job); }
      }
      write(QUEUE, remaining);
    } finally { flushing = false; }
  }
  async function lookupPhone(raw) {
    const phone = normalizePhone(raw);
    if (!phone) return null;
    let found = null;
    try { found = findRecord(await call(TRANSFERS, "lookup-user", { phone }, 3500), phone); } catch (_) {}
    if (!found) {
      try { found = findRecord(await call(GLOBAL, "lookup", { phone }, 3500), phone); } catch (_) {}
    }
    if (found) rememberContact(found);
    return found;
  }
  async function saveContact(data) {
    const contact = { phone: normalizePhone(data && (data.phone || data.numero || data.celular)), name: String(data && (data.name || data.nombre || data.titular) || "").replace(/\s+/g, " ").trim(), app: String(data && (data.app || data.destino) || "Yape").trim() || "Yape" };
    if (!contact.phone || !contact.name) return false;
    rememberContact(contact);
    const payload = { phone: contact.phone, number: contact.phone, name: contact.name, nombre: contact.name, destino: contact.app, app: contact.app };
    try { await call(GLOBAL, "save-contact", payload, 9500); return true; }
    catch (_) { queue(GLOBAL, "save-contact", payload); return false; }
  }
  async function qrHash(qr) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(qr));
    return "qr_" + Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
  }
  async function lookupQr(raw) {
    const qr = normalizeQR(raw);
    if (!qr) return null;
    const cached = fromLocalQr(qr);
    if (cached) return cached;
    try {
      const id = await qrHash(qr);
      const found = findRecord(await call(GLOBAL, "lookup-qr", { qr, firebase_id: id }, 4500));
      if (found) rememberQr(Object.assign({ qr }, found));
      return found;
    } catch (_) { return null; }
  }
  async function saveQr(data) {
    const qr = normalizeQR(data && (data.qr || data.fullText || data.value));
    const phone = normalizePhone(data && (data.phone || data.celular || data.number));
    const name = String(data && (data.name || data.titular || data.nombre) || "").replace(/\s+/g, " ").trim();
    const app = String(data && (data.app || data.destino) || "QR").trim() || "QR";
    if (!qr || !name) return false;
    rememberQr({ qr, phone, name, app });
    const payload = { qr, qr_key: qrKey(qr), firebase_id: await qrHash(qr), phone, number: phone || "NA", name, nombre: name, app, destino: app };
    try { await call(GLOBAL, "save-qr", payload, 9500); return true; }
    catch (_) { queue(GLOBAL, "save-qr", payload); return false; }
  }
  window.SONYER_SHARED_DIRECTORY = Object.freeze({ lookupPhone, saveContact, lookupQr, saveQr, flush, normalizePhone });
  window.addEventListener("online", () => { void flush(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flush();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { void flush(); }, { once: true });
  else void flush();
})();


"use strict";
/* ===== Referenzdaten =====
   Kromeyer-Hauschild (2001), LMS-Parameter Gewicht/Länge 0–3 J.; negative Alter = Voigt-Werte
   für 23–39 vollendete SSW (Frühgeborenenkorrektur), Quelle: R-Paket childsds (kro.ref).
   Kopfumfang: WHO Child Growth Standards (KH enthält keinen Kopfumfang), Quelle: childsds (who.ref).
   Zeilen: [Alter in Jahren, nu(L), mu(M), sigma(S)] – Verteilung BCCG */
const REF = __REF__;
const VOIGT_MAX_SSW = 39;

/* ===== Speicher: Home Assistant + Offline-Puffer ===== */
const KEY = window.__babyKey || "babyTagebuch.ha.v1", OLDKEY = "babyTagebuch.v1";
const RO = !!window.__babyReadonly;  // Gast-Ansicht: nur lesen
const DEF = () => ({child:{name:"",sex:"",birth:"",gaW:40,gaD:0,bw:"",bl:"",bhc:""},
  events:[], active:{feed:null,sleep:null}, daily:{}, dailyItems:["Vitamin D"],
  uDone:{}, rx:{}, rem:null, settings:{night:false}, lastExport:0, created:Date.now()});
let S, SY = {base:{}, pending:{}, rev:0, undo:[], meta:{}, me:null};
let storageWarn = false;
function load(){
  try{ const raw = localStorage.getItem(KEY);
    if(raw){ const d = JSON.parse(raw); S = Object.assign(DEF(), d.S||{}); SY = Object.assign({base:{},pending:{},rev:0,undo:[],meta:{},me:null}, d.SY||{}); if(!S.rx) S.rx={}; }
    else S = DEF();
  }catch(e){ S = DEF(); storageWarn = true; }
}
function persist(){ try{ localStorage.setItem(KEY, JSON.stringify({S, SY})); storageWarn=false; }catch(e){ storageWarn = true; } }
function recordsOf(s){
  const r = {child:s.child, dailyItems:s.dailyItems, uDone:s.uDone, active:s.active};
  for(const [k,v] of Object.entries(s.daily||{})) r["d:"+k] = v;
  for(const e of s.events) r["e:"+e.id] = e;
  if(s.rem) r.rem = s.rem;
  for(const [eid,m] of Object.entries(s.rx||{})) for(const [u,v] of Object.entries(m)) r["x:"+eid+":"+u] = v;
  return r;
}
function save(noUndo){
  if(RO){ persist(); return; }
  const now = Date.now(), recs = recordsOf(S), prev = {};
  for(const [k,v] of Object.entries(recs)){ const j = JSON.stringify(v);
    if(SY.base[k] !== j){ prev[k] = k in SY.base ? SY.base[k] : null; SY.base[k] = j; SY.pending[k] = {k, u:now, v:JSON.parse(j)}; } }
  for(const k of Object.keys(SY.base)) if(!(k in recs)){ prev[k] = SY.base[k]; delete SY.base[k]; SY.pending[k] = {k, u:now, d:true}; }
  if(!noUndo && Object.keys(prev).length){ SY.undo = SY.undo || [];
    const last = SY.undo[SY.undo.length-1];
    if(undoGroupOpen && last){ for(const [k,j] of Object.entries(prev)) if(!(k in last.prev)) last.prev[k] = j; last.desc = undoDesc(last.prev, recs); }
    else { SY.undo.push({prev, desc:undoDesc(prev, recs), t:now}); if(SY.undo.length>30) SY.undo.shift(); }
    undoGroupOpen = true; setTimeout(()=>{ undoGroupOpen = false; }, 0); }
  persist(); updSync(); scheduleSync();
}
let undoGroupOpen = false;
function plain(h){ const d=document.createElement("div"); d.innerHTML=h; return d.textContent; }
function undoDesc(prev, recs){
  const ks = Object.keys(prev), ek = ks.filter(k=>k.startsWith("e:"));
  if(ek.length===1){ const k=ek[0];
    if(prev[k]===null) return plain(evDesc(recs[k]))+" (neu)";
    if(!(k in recs)) return plain(evDesc(JSON.parse(prev[k])))+" (gelöscht)";
    return plain(evDesc(recs[k]))+" (geändert)"; }
  if(ek.length>1) return ek.length+" Einträge";
  if(ks.includes("active")) return "Timer";
  if(ks.some(k=>k.startsWith("d:"))) return "Häkchen";
  if(ks.some(k=>k.startsWith("x:"))) return "Reaktion";
  if(ks.includes("rem")) return "Erinnerungs-Einstellungen";
  if(ks.includes("child")) return "Kinddaten";
  if(ks.includes("uDone")) return "Vorsorge abgehakt";
  if(ks.includes("dailyItems")) return "Tägliche Gaben";
  return "letzte Änderung";
}
function undo(){
  const u = (SY.undo||[]).pop(); if(!u){ toast("Nichts zum Rückgängigmachen"); return; }
  for(const [k,j] of Object.entries(u.prev)) applyRec(k, j===null ? null : JSON.parse(j));
  save(true); closeSheet(); render(); toast("↶ Rückgängig: "+u.desc);
}
let toastT;
function toast(msg){ const el=document.getElementById("toast"); if(!el) return; el.textContent=msg; el.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>el.classList.remove("on"),3500); }
function applyRec(k, v){
  if(k==="child") S.child = v || DEF().child;
  else if(k==="dailyItems") S.dailyItems = v || [];
  else if(k==="uDone") S.uDone = v || {};
  else if(k==="active") S.active = v || {feed:null,sleep:null};
  else if(k==="rem") S.rem = v || null;
  else if(k.startsWith("x:")){ const rest=k.slice(2), i=rest.lastIndexOf(":"), eid=rest.slice(0,i), u=rest.slice(i+1);
    S.rx = S.rx||{}; if(v){ (S.rx[eid]=S.rx[eid]||{})[u]=v; } else if(S.rx[eid]){ delete S.rx[eid][u]; if(!Object.keys(S.rx[eid]).length) delete S.rx[eid]; } }
  else if(k.startsWith("d:")){ if(v) S.daily[k.slice(2)] = v; else delete S.daily[k.slice(2)]; }
  else if(k.startsWith("e:")){ const id=k.slice(2), i=S.events.findIndex(e=>e.id===id);
    if(v){ if(i>=0) S.events[i]=v; else S.events.push(v); } else if(i>=0) S.events.splice(i,1);
    S.events.sort((a,b)=>a.start-b.start); }
}
let syncing=false, syncAgain=false, syncTimer=null, online=null, subscribed=false;
function scheduleSync(ms=300){ clearTimeout(syncTimer); syncTimer = setTimeout(sync, ms); }
async function sync(){
  const api = window.__babyApi; if(!api || !api.ready()){ online=false; updSync(); return; }
  if(syncing){ syncAgain = true; return; }
  syncing = true;
  try{
    const batch = Object.values(SY.pending).slice(0, 500);
    const sent = {}; batch.forEach(c => sent[c.k] = c.u);
    const res = await api.sync({since:SY.rev,
      changes: batch.map(c => c.d ? {k:c.k, u:c.u, d:true} : {k:c.k, u:c.u, v:c.v})});
    for(const k in sent) if(SY.pending[k] && SY.pending[k].u === sent[k]) delete SY.pending[k];
    if(res.reset){ // Server kennt weniger als dieses Gerät: alles erneut hochladen
      const now = Date.now();
      for(const [k,j] of Object.entries(SY.base)) if(!SY.pending[k]) SY.pending[k] = {k, u:now, v:JSON.parse(j)};
    }
    let changed = false;
    if(res.me && (!SY.me || SY.me.id!==res.me.id || SY.me.n!==res.me.n)){ SY.me = res.me; changed = true; }
    SY.meta = SY.meta || {};
    for(const [k,r] of Object.entries(res.records||{})){
      if(r.d) delete SY.meta[k]; else { const m = {u:r.u}; if(r.by) m.by=r.by; if(r.cb) m.cb=r.cb; if(r.ct) m.ct=r.ct; if(r.h) m.h=r.h; if(JSON.stringify(SY.meta[k])!==JSON.stringify(m)){ SY.meta[k]=m; changed = true; } }
      if(SY.pending[k]) continue;
      if(r.d){ if(k in SY.base){ delete SY.base[k]; applyRec(k, null); changed = true; } }
      else { const j = JSON.stringify(r.v); if(SY.base[k] !== j){ SY.base[k] = j; applyRec(k, JSON.parse(j)); changed = true; } }
    }
    if(res.full){ for(const k of Object.keys(SY.base)) if(!(k in (res.records||{}))){ delete SY.base[k]; changed = true; }
      if(RO){ const st = S.settings; S = DEF(); S.settings = st; for(const [k,j] of Object.entries(SY.base)) applyRec(k, JSON.parse(j)); changed = true; } }
    SY.rev = res.rev; online = true; persist();
    if(changed) softRender();
    if(Object.keys(SY.pending).length) syncAgain = true;
  }catch(e){ online = false; console.warn("Baby-Tagebuch: Sync fehlgeschlagen", e);
    if(e && e.gone){ S = DEF(); SY = {base:{}, pending:{}, rev:0, undo:[], meta:{}, me:null}; try{ localStorage.removeItem(KEY); }catch(x){} render(); }
    else if(e && e.auth){ if(view==="heute"||view==="mehr") softRender(); } else scheduleSync(15000); }
  finally{ syncing = false; updSync(); if(syncAgain){ syncAgain = false; scheduleSync(50); } }
}
async function subscribe(){
  const api = window.__babyApi; if(!api || !api.subscribe || !api.ready() || subscribed) return; subscribed = true;
  try{ await api.subscribe(ev => { if(ev && ev.rev > SY.rev) scheduleSync(100); }); }
  catch(e){ subscribed = false; console.warn("Baby-Tagebuch: Abo fehlgeschlagen", e); }
}
function softRender(){ const a = document.activeElement, m = document.getElementById("main");
  if(a && m && m.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) return; render(); }
function updSync(){ const ub = document.getElementById("undoBtn");
  if(ub){ const n=(SY.undo||[]).length; ub.disabled=!n; ub.style.opacity=n?1:.35; ub.title=n?"Rückgängig: "+SY.undo[n-1].desc:"Nichts zum Rückgängigmachen"; }
  const el = document.getElementById("savedMark"); if(!el) return;
  if(RO){ if(ub) ub.style.display="none"; el.textContent = "👁 nur lesen"+(online===false?" · offline":""); el.style.color = online===false ? "var(--warn)" : "var(--mute)"; return; }
  const n = Object.keys(SY.pending).length;
  const api = window.__babyApi, login = api && api.needsLogin && api.needsLogin();
  el.textContent = login ? "🔑 nicht angemeldet"+(n?" ("+n+")":"") : online===false ? "⚠ offline"+(n?" ("+n+")":"") : n ? "⏳ "+n : online ? "☁ synchron" : "";
  el.style.color = (login || online===false) ? "var(--warn)" : "var(--ok)"; }
/* ===== Verbindung / Offline-App ===== */
function isStandalone(){ try{ return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; }catch(e){ return false; } }
function authHint(){ const api = window.__babyApi; if(!api || !api.needsLogin || !api.needsLogin()) return "";
  const n = Object.keys(SY.pending).length;
  return `<div class="warnbox">Nicht mit Home Assistant angemeldet. Eintragen geht trotzdem – ${n?n+" Änderungen warten":"alles bleibt"} auf diesem Gerät, bis du dich anmeldest.<div class="row" style="margin-top:8px"><button class="b sm pri" onclick="__babyApi.login()">Jetzt anmelden</button></div>${navigator.onLine===false?'<div class="mute" style="margin-top:6px">Zum Anmelden ist eine Verbindung nötig.</div>':""}</div>`; }
function installHint(){ if(isStandalone()) return "";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return `<div class="okbox"><b>Auf den Startbildschirm legen</b>, damit die App auch ohne Netz startet: ${ios?"in Safari unten auf <b>Teilen</b> → <b>Zum Home-Bildschirm</b>":"im Browser-Menü (⋮) <b>App installieren</b> bzw. <b>Zum Startbildschirm hinzufügen</b>"}. Danach die App nur noch über das Symbol öffnen${ios?" und dort einmal anmelden":""}.${window.isSecureContext===false?"<br><b>Achtung:</b> Offline klappt nur über die https-Adresse (Nabu Casa), nicht über die IP-Adresse.":""}</div>`; }
function connCard(){ const api = window.__babyApi; if(!api) return "";
  if(api.kind === "panel") return `<div class="card"><h2>OFFLINE-APP FÜRS HANDY</h2><div class="mute">Für Orte ohne Netz, z. B. das Krankenhaus: eine eigene App auf dem Startbildschirm, die ohne Verbindung startet. Einträge werden abgeglichen, sobald wieder Netz da ist.</div><div class="row" style="margin-top:10px"><button class="b pri" onclick="openPwa()">📲 Offline-App öffnen</button><button class="b sm" style="flex:0 0 auto" onclick="copyPwa()">Link kopieren</button></div><div class="mute" id="pwaUrl" style="margin-top:6px;word-break:break-all"></div></div>`;
  const st = api.needsLogin() ? "nicht angemeldet" : online===false ? "angemeldet – gerade keine Verbindung" : online ? "angemeldet und verbunden" : "angemeldet";
  return `<div class="card"><h2>VERBINDUNG ZU HOME ASSISTANT</h2><div>Status: <b>${st}</b></div><div class="mute">${esc(location.host)}</div>
  ${api.needsLogin()?`<button class="b pri" style="width:100%;margin-top:10px" onclick="__babyApi.login()">Mit Home Assistant anmelden</button><button class="b sm" style="margin-top:8px" onclick="tokenLogin()">Anmeldung klappt nicht? Mit Token anmelden</button>`:`<button class="b sm" style="margin-top:10px" onclick="if(confirm('Abmelden? Noch nicht abgeglichene Einträge bleiben auf diesem Gerät.')){__babyApi.logout();render();updSync();}">Abmelden</button>`}${installHint()}</div>`; }
function tokenLogin(){ const t = prompt("Langzeit-Zugangstoken einfügen (Home Assistant → Profil → Sicherheit → Langlebige Zugangstoken → Token erstellen):"); if(t){ __babyApi.useToken(t); toast("Token gespeichert – wird beim nächsten Abgleich geprüft"); } }
async function pwaUrl(){ const api = window.__babyApi; let u = null;
  try{ const i = api && api.info ? await api.info() : null; u = i && i.app_url; }catch(e){}
  if(!u){ let o; try{ o = window.top.location.origin; }catch(e){ o = location.origin; } u = o + "/baby_tagebuch_static/app/index.html"; }
  const el = document.getElementById("pwaUrl"); if(el) el.textContent = u; return u; }
async function openPwa(){ const u = await pwaUrl(); try{ (window.top||window).open(u, "_blank"); }catch(e){ location.href = u; } }
async function copyPwa(){ const u = await pwaUrl(); try{ await navigator.clipboard.writeText(u); toast("Link kopiert"); }catch(e){ toast("Link: "+u); } }
function oldLocalData(){ try{ const raw = localStorage.getItem(OLDKEY); if(!raw) return null; const d = JSON.parse(raw); return d && Array.isArray(d.events) && d.events.length ? d : null; }catch(e){ return null; } }
function migrateOld(){ const d = oldLocalData(); if(!d) return;
  const ids = new Set(S.events.map(e=>e.id)); let n=0;
  for(const e of d.events) if(!ids.has(e.id)){ S.events.push(e); n++; }
  S.events.sort((a,b)=>a.start-b.start);
  if(!S.child.birth && d.child) S.child = d.child;
  for(const [k,v] of Object.entries(d.daily||{})) if(!S.daily[k]) S.daily[k]=v;
  if(d.uDone) S.uDone = Object.assign({}, d.uDone, S.uDone);
  S.settings.migrated = true; save(); render(); alert(n+" Einträge übernommen.");
}
function skipMigrate(){ S.settings.migrated = true; persist(); render(); }

/* ===== Wer/wann, Reaktionen ===== */
const RX = ["❤️","👍","😂","😮","😢","🙏","🥰","💪"];
function when(ts){ return ts ? fmtD(ts)+" "+fmtT(ts) : ""; }
function metaLines(k){ const m = (SY.meta||{})[k], p = SY.pending[k], me = SY.me && SY.me.n, L = [];
  if(m && m.cb) L.push(["Eingetragen von", m.cb, m.ct]);
  else if(m) L.push(["Eingetragen von", "unbekannt (vor Version 1.3)", null]);
  if(m && m.by && (m.by!==m.cb || (m.u-(m.ct||0)) > 60000)) L.push(["Zuletzt geändert von", m.by, m.u]);
  if(p) L.push([m?"Geändert von":"Eingetragen von", (me||"diesem Gerät")+" – noch nicht abgeglichen", p.u]);
  if(!L.length) L.push(["Eingetragen von", "unbekannt", null]);
  return L; }
function dailySummary(v){ const done = v ? S.dailyItems.filter(i=>v[i]) : []; const nicht = S.dailyItems.filter(i=>!(v&&v[i]));
  return [...done.map(i=>esc(i)+" ✓"), ...nicht.map(i=>esc(i)+" ✗")].join(", "); }
function histLines(k){ const m = (SY.meta||{})[k]; if(!m || !m.h || !m.h.length) return "";
  const rows = [...m.h, {by:m.by, u:m.u, v: k.startsWith("d:") ? S.daily[k.slice(2)] : undefined, cur:true}];
  return rows.map(x=>`<div style="margin-top:3px">${when(x.u)} · <b>${esc(x.by||"unbekannt")}</b>${x.d?" · gelöscht":k.startsWith("d:")?" · "+dailySummary(x.v):x.cur?"":" · geändert"}${x.cur?" <span class='mute'>(aktuell)</span>":""}</div>`).join(""); }
function metaTitle(k){ return metaLines(k).map(([a,b,t])=>a+" "+b+(t?" · "+when(t):"")).join("\n"); }
function mk(k){ return `data-k="${esc(k)}" title="${esc(metaTitle(k))}"`; }
function rxBubble(eid){ const m = S.rx && S.rx[eid]; const vals = m ? Object.values(m) : []; if(!vals.length) return "";
  const c = {}; vals.forEach(v=>c[v.e]=(c[v.e]||0)+1); const em = Object.keys(c).sort((a,b)=>c[b]-c[a]);
  return `<span class="rx" title="${esc(vals.map(v=>v.n+" "+v.e).join(", "))}" onclick="event.stopPropagation();entryMenu('e:${eid}')">${em.slice(0,3).join("")}${vals.length>1?`<span class="rxn">${vals.length}</span>`:""}</span>`; }
function setRx(eid, emoji){ const me = SY.me; if(!me){ toast("Für Reaktionen einmal mit Home Assistant verbinden"); return; }
  S.rx = S.rx||{}; const m = S.rx[eid] = S.rx[eid]||{};
  if(m[me.id] && m[me.id].e===emoji) delete m[me.id]; else m[me.id] = {e:emoji, n:me.n};
  if(!Object.keys(m).length) delete S.rx[eid];
  save(); closeSheet(); render(); }
function entryMenu(k){
  const isE = k.startsWith("e:"), eid = isE ? k.slice(2) : null, e = isE ? S.events.find(x=>x.id===eid) : null;
  const title = e ? (TYPES[e.type]?.ic||"")+" "+evDesc(e) : k.startsWith("d:") ? "Tägliche Gaben · "+fmtD(new Date(k.slice(2)+"T12:00").getTime()) : esc(k);
  let h = `<h3 style="margin-bottom:4px">${title}</h3>`;
  if(e) h += `<div class="mute" style="margin-bottom:6px">${when(e.start)}</div>`;
  h += metaLines(k).map(([a,b,t])=>`<div class="meta"><span class="mute">${a}</span><br><b>${esc(b)}</b>${t?" · "+when(t):""}</div>`).join("");
  const hl = histLines(k); if(hl) h += `<div class="meta"><span class="mute">Änderungen</span>${hl}</div>`;
  if(e){ const m = S.rx && S.rx[eid], mine = SY.me && m && m[SY.me.id];
    h += `<div class="rxbar">${RX.map(x=>`<button class="${mine&&mine.e===x?"on":""}" onclick="setRx('${eid}','${x}')">${x}</button>`).join("")}</div>`;
    if(m && Object.keys(m).length) h += `<div class="mute">${Object.values(m).map(v=>esc(v.n)+" "+v.e).join(" · ")}</div>`;
    h += `<div class="row" style="margin-top:14px"><button class="b" onclick="closeSheet()">Schließen</button><button class="b pri" onclick="closeSheet();sheetEdit('${eid}')">Bearbeiten</button></div>`;
  } else h += `<div class="row" style="margin-top:14px"><button class="b" onclick="closeSheet()">Schließen</button></div>`;
  openSheet(h); }
let lpT = null, lpFired = false, lpXY = null, lpUntil = 0;
function openPressMenu(k){ lpFired = true; lpUntil = Date.now() + 900; entryMenu(k); }
function setupPress(){ const m = document.getElementById("main");
  m.addEventListener("pointerdown", ev=>{ const el = ev.target.closest("[data-k]"); if(!el) return; lpFired = false; lpXY = [ev.clientX, ev.clientY]; clearTimeout(lpT);
    lpT = setTimeout(()=>{ try{ navigator.vibrate && navigator.vibrate(15); }catch(e){} openPressMenu(el.dataset.k); }, 500); });
  ["pointerup","pointercancel","pointerleave"].forEach(t=>m.addEventListener(t, ()=>clearTimeout(lpT)));
  m.addEventListener("pointermove", ev=>{ if(lpXY && Math.hypot(ev.clientX-lpXY[0], ev.clientY-lpXY[1]) > 10) clearTimeout(lpT); });
  // Nach langem Drücken den folgenden Tipp/Klick verwerfen – sonst würde z. B. ein Häkchen umgeschaltet
  const swallow = ev=>{ if(lpFired || Date.now() < lpUntil){ ev.stopPropagation(); ev.preventDefault(); lpFired = false; } };
  m.addEventListener("click", swallow, true);
  m.addEventListener("change", ev=>{ if(Date.now() < lpUntil){ ev.stopPropagation(); ev.preventDefault(); render(); } }, true);
  m.addEventListener("contextmenu", ev=>{ const el = ev.target.closest("[data-k]"); if(!el) return; ev.preventDefault(); clearTimeout(lpT);
    if(lpFired || Date.now() < lpUntil){ lpUntil = Date.now() + 900; return; }  // Android: Kontextmenü kommt nach unserem Timer
    openPressMenu(el.dataset.k); }); }

/* ===== Auffällige Werte (gelb/orange/rot) ===== */
const sv = (s, why) => s ? {s, why} : null;
function worst(...a){ const o = {y:1, o:2, r:3}; return a.filter(Boolean).sort((x,y)=>o[y.s]-o[x.s])[0] || null; }
const sevCls = x => x ? " sev-"+x.s : "";
const sevTip = x => x ? ` title="${esc(x.why)}"` : "";
const sevChip = x => x ? `<span class="sevchip sev-${x.s}">${esc(x.why)}</span>` : "";
function tagWort(ts){ const d=Math.round((sod0(Date.now())-sod0(ts))/864e5); return d===0?"heute":d===1?"gestern":d===2?"vorgestern":new Date(ts).toLocaleDateString("de-DE",{weekday:"short"})+" "+new Date(ts).toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"}); }
function sevTemp(c, ts){ c = num(c); if(c==null) return null; const ad = ageDays(ts), baby = ad!=null && ad<91;
  if(c>=38.5) return sv("r","hohes Fieber (≥ 38,5 °C)");
  if(c>=38) return baby ? sv("r","Fieber unter 3 Monaten – ärztlich abklären") : sv("o","Fieber (≥ 38 °C)");
  if(c>=37.6) return sv("y","erhöhte Temperatur (≥ 37,6 °C)");
  if(c<35.5) return sv("r","stark erniedrigt (< 35,5 °C)");
  if(c<36.5) return sv("y","erniedrigt (< 36,5 °C)"); return null; }
function sevPct(r){ if(!r) return null; const p = r.pct;
  if(p<3||p>97) return sv("o", p<3?"unter P3":"über P97"); if(p<10||p>90) return sv("y", p<10?"unter P10":"über P90"); return null; }
function sevLoss(pc, ad){ if(pc<=-12) return sv("r","über 12 % unter Geburtsgewicht"); if(pc<=-10) return sv("o","über 10 % unter Geburtsgewicht");
  if(pc<=-7) return sv("y","über 7 % unter Geburtsgewicht"); if(ad>14 && pc<0) return sv("o","Geburtsgewicht nach 14 Tagen nicht erreicht"); return null; }
/* Richtwerte nach Alter.
   Quellen: CDC „Newborn Breastfeeding Basics“ (Mindestzahl nasser/schmutziger Windeln je Lebenstag, < 8 Mahlzeiten als Warnzeichen);
   KidsHealth/Nemours „Breastfeeding FAQs: How Much and How Often“ (1. Monat 8–12×, mit 1–2 Monaten 7–9× in 24 h, alle 1,5–3 h). */
const WET_MIN = [1,2,5,6];
function lebenstag(ts){ const a = ageDays(ts); return a==null || a<0 ? null : Math.floor(a)+1; }
function wetNorm(ts){ const t = lebenstag(ts); return t==null ? null : WET_MIN[Math.min(t,4)-1]; }
function stoolNorm(ts){ const t = lebenstag(ts); return t==null || t>7 ? null : (t===1 ? 1 : 3); }
function mealNorm(ts){ const t = lebenstag(ts); if(t==null) return null;
  if(t<=28) return {min:8, txt:"8–12", when:"im 1. Monat"}; if(t<=61) return {min:7, txt:"7–9", when:"mit 1–2 Monaten"}; return null; }

function sevEvent(e){
  if(e.type==="temp") return sevTemp(e.c, e.start);
  if(e.type==="diaper" && STOOL_ALERT[e.color]) return sv("r","auffällige Stuhlfarbe");
  if(e.type==="feed" && (e.L||0)+(e.R||0) > 3600) return sv("y","sehr lange Mahlzeit (> 60 min)");
  if(e.type==="growth"){ const bw = num(S.child.bw), ad = ageDays(e.start); let l = null;
    if(e.weight && bw && ad!=null && ad<=21) l = sevLoss((e.weight-bw)/bw*100, ad);
    return worst(l, e.weight&&sevPct(pctOf("weight",e.weight,e.start)), e.length&&sevPct(pctOf("length",e.length,e.start)), e.hc&&sevPct(pctOf("hc",e.hc,e.start))); }
  return null; }

/* ===== Erinnerungen ===== */
const REM_DEF = {targets:[], mealGap:{min:30}, meal:{on:true,h:3}, feedlong:{on:true,min:45}, daily:{on:true,time:"10:00"}, wet:{on:true,auto:true,min:6,fromDay:5,time:"20:00"}, temp:{on:true,from:37.6,min:60}, templow:{on:true,below:36.5,min:30}};
/* Mahlzeiten zusammenfassen: beginnt eine Mahlzeit weniger als 30 min nach dem Ende der vorigen, zählt sie mit
   (Kent et al., Pediatrics 2006;117:e387 – „Meal“ = gepaarte/gehäufte Stillmahlzeiten mit < 30 min Pause; nach Hörnell et al.).
   Wir wenden das auch auf eine Flasche direkt nach dem Stillen an. Einträge bleiben einzeln, nur die Zählung ändert sich. */
function mealGapMs(){ const g = num((S.rem && S.rem.mealGap || {}).min); return (g==null ? 30 : g) * 6e4; }
function mealsOf(evs){ const l = evs.filter(e=>e.type==="feed"||e.type==="bottle").slice().sort((a,b)=>a.start-b.start), out = [], gap = mealGapMs();
  for(const e of l){ const end = e.end||e.start, m = out[out.length-1];
    if(m && e.start - m.end < gap){ m.items.push(e); if(end > m.end) m.end = end; } else out.push({start:e.start, end, items:[e]}); }
  return out; }
function mealsIn(a, b){ // Mahlzeiten, die im Zeitraum beginnen; Nachbarn davor werden mit betrachtet
  const all = mealsOf(S.events.filter(e=>(e.type==="feed"||e.type==="bottle") && e.start>=a-6*36e5 && e.start<(b??Infinity)));
  return all.filter(m=>m.start>=a); }
function nachschlag(ms){ return ms.reduce((n,m)=>n+m.items.length-1, 0); }
function remCfg(){ const v = S.rem||{}, o = {}; for(const [k,d] of Object.entries(REM_DEF)) o[k] = Array.isArray(d) ? (Array.isArray(v[k])?v[k]:d) : Object.assign({}, d, v[k]||{}); return o; }
function afterHM(hm){ const [h,m] = String(hm||"0:0").split(":").map(Number), d = new Date(); return d.getHours()*60+d.getMinutes() >= (h||0)*60+(m||0); }
function dueReminders(){ const c = remCfg(), now = Date.now(), out = [];
  if(c.meal.on && !S.active.feed){ const ms = mealsIn(now-3*864e5);
    if(ms.length){ const last = ms[ms.length-1].start, due = last + (num(c.meal.h)??3)*36e5; if(now>=due && now<due+6*36e5) out.push("🍼 Nächste Mahlzeit fällig – die letzte begann "+ago(last)+" ("+fmtT(last)+")"); } }
  if(c.feedlong.on && S.active.feed && S.active.feed.segs.length){ const st = S.active.feed.segs[0].start; if(now-st >= (num(c.feedlong.min)??45)*6e4) out.push("⏱️ Still-Timer läuft seit "+durMin((now-st)/1000)+" – vergessen zu beenden?"); }
  if(c.daily.on && afterHM(c.daily.time)){ const d = S.daily[dayKey(now)]||{}, f = S.dailyItems.filter(i=>!d[i]); if(f.length) out.push("💊 Heute noch nicht abgehakt: "+f.map(esc).join(", ")); }
  if(c.wet.on && afterHM(c.wet.time)){ const ad = ageDays(now), soll = c.wet.auto!==false ? wetNorm(now) : (ad!=null && ad >= (num(c.wet.fromDay)??5) ? num(c.wet.min)??6 : null);
    if(ad!=null && soll){ const w = evsOf("diaper", now-864e5).filter(e=>e.wet).length; if(w<soll) out.push("💧 Erst "+w+" nasse Windel"+(w===1?"":"n")+" in 24 h (Richtwert mind. "+soll+")"); } }
  const t = lastOf("temp"), tc = t ? num(t.c) : null, ts = t ? now-t.start : 0, tt = t ? String(t.c).replace(".",",")+" °C um "+fmtT(t.start) : "";
  if(c.temp.on && tc!=null && tc>=(num(c.temp.from)??37.6) && ts >= (num(c.temp.min)??60)*6e4 && ts < 6*36e5) out.push("🌡️ Temperatur war "+tt+" – bitte erneut messen");
  if(c.templow.on && tc!=null && tc>0 && tc<(num(c.templow.below)??36.5) && ts >= (num(c.templow.min)??30)*6e4 && ts < 6*36e5) out.push("🥶 Temperatur war zu niedrig ("+tt+") – Baby warm halten und erneut messen");
  return out; }
function remHint(){ const d = dueReminders(); return d.length ? `<div class="sevbox sev-o">${d.map(x=>`<div>${x}</div>`).join("")}</div>` : ""; }
let REM_TARGETS = null, REM_SENT = null;
function remTargetsHtml(sel){ const list = REM_TARGETS || sel.map(id=>({id, name:id.replace(/^mobile_app_/,"").replace(/_/g," ")}));
  if(!list.length) return `<div class="mute">${REM_TARGETS?"Keine Handys mit Home-Assistant-App gefunden.":"Liste wird geladen … (braucht Verbindung)"}</div>`;
  return list.map(t=>`<label class="remrow"><input type="checkbox" class="remT" value="${esc(t.id)}" ${sel.includes(t.id)?"checked":""}><span>📱 ${esc(t.name)}</span></label>`).join(""); }
function remCard(){ const c = remCfg();
  const chk = (id,on) => `<input type="checkbox" id="${id}" ${on?"checked":""}>`;
  const inp = (id,v,w,t) => `<input id="${id}" ${t?`type="${t}"`:'inputmode="decimal"'} value="${esc(v)}" style="width:${w||56}px;padding:5px 6px;display:inline-block;font-size:15px">`;
  const row = (id,on,txt,src) => `<div class="remrow">${chk(id,on)}<span>${txt}<br><span class="mute">${src}</span></span></div>`;
  return `<div class="card"><h2>ERINNERUNGEN (PUSH)</h2>
  <label>Push an diese Handys (Home-Assistant-App)</label><div id="remTargets">${remTargetsHtml(c.targets)}</div>
  ${c.targets.length?"":`<div class="sevbox sev-y">Noch kein Handy gewählt – Erinnerungen erscheinen dann nur hier in der App.</div>`}
  <div class="remrow"><span style="margin-left:0">Als <b>eine</b> Mahlzeit zählen, wenn die nächste weniger als ${inp("rMealGap",c.mealGap.min,48)} min nach dem Ende beginnt (z. B. Flasche direkt nach dem Stillen, zweite Seite, erneutes Anlegen)<br><span class="mute">Startwert 30 min wie in der Stillforschung (Kent et al., Pediatrics 2006). Die Einträge bleiben einzeln, nur die Zählung ändert sich. 0 = nie zusammenfassen.</span></span></div>
  ${row("rMeal",c.meal.on,`Mahlzeit fällig nach ${inp("rMealH",String(c.meal.h).replace(".",","),48)} h`,`Startwert 3 h: im 1. Monat 8–12× in 24 h, etwa alle 1,5–3 h; mit 1–2 Monaten 7–9× (KidsHealth/Nemours, CDC)${(()=>{ const t = lebenstag(Date.now()); return t>28 && t<=61 ? " – jetzt im 2. Monat: 7–9× in 24 h entspricht etwa alle 3–3,5 h" : t>61 ? " – nach 2 Monaten gibt es keine feste Zahl mehr, gestillt wird nach Bedarf" : ""; })()}`)}
  ${row("rFeed",c.feedlong.on,`Still-Timer läuft länger als ${inp("rFeedMin",c.feedlong.min,56)} min`,"Startwert 45 min: eine Stillmahlzeit dauert meist 10–45 min")}
  ${row("rDaily",c.daily.on,`Tägliche Gaben um ${inp("rDailyT",c.daily.time,96,"time")}, falls nicht abgehakt`,"z. B. Vitamin D – täglich im 1. Lebensjahr (DGKJ)")}
  ${row("rWet",c.wet.on,`Zu wenig nasse Windeln in 24 h, Prüfung um ${inp("rWetT",c.wet.time,96,"time")}<br><label style="display:inline;color:inherit;font-size:inherit"><input type="checkbox" id="rWetAuto" ${c.wet.auto!==false?"checked":""}> Richtwert nach Lebenstag</label> – sonst weniger als ${inp("rWetMin",c.wet.min,44)} ab Tag ${inp("rWetDay",c.wet.fromDay,44)}`,"Nach Lebenstag mind.: Tag 1: 1 · Tag 2: 2 · Tag 3: 5 · ab Tag 4: 6 (CDC)")}
  ${row("rTemp",c.temp.on,`Temperatur ab ${inp("rTempC",String(c.temp.from).replace(".",","),56)} °C nach ${inp("rTempMin",c.temp.min,48)} min erneut messen`,"Startwert: ab 37,6 °C erhöht, Kontrolle nach 30–60 min")}
  ${row("rTempLow",c.templow.on,`Temperatur unter ${inp("rTempLowC",String(c.templow.below).replace(".",","),56)} °C nach ${inp("rTempLowMin",c.templow.min,48)} min erneut messen`,"Startwert: unter 36,5 °C zu niedrig (WHO), Kontrolle nach 30 min")}
  <div class="row" style="margin-top:12px"><button class="b pri" onclick="saveRem()">Speichern</button><button class="b sm" style="flex:0 0 auto" onclick="testPush()">Test-Push</button><button class="b sm" style="flex:0 0 auto" onclick="resetRem()">Startwerte</button></div>
  <div class="mute" id="remSent" style="margin-top:8px"></div>
  <p class="mute">Home Assistant verschickt die Erinnerungen auch, wenn die App geschlossen ist – pro Anlass einmal. Hinweise ersetzen keine ärztliche Beurteilung.</p></div>`; }
async function loadTargets(){ const api = window.__babyApi; if(!api || !api.call || !api.ready()) return;
  try{ const r = await api.call("targets"); REM_TARGETS = r.targets||[]; REM_SENT = r.sent||[];
    const el = document.getElementById("remTargets"); if(el){ const sel = [...document.querySelectorAll(".remT:checked")].map(x=>x.value); el.innerHTML = remTargetsHtml(sel.length?sel:remCfg().targets); }
    const s = document.getElementById("remSent"); if(s && REM_SENT.length) s.innerHTML = "Zuletzt verschickt:<br>"+REM_SENT.map(x=>when(x.t)+" – "+esc(x.msg)).join("<br>");
  }catch(e){ console.warn("Baby-Tagebuch: Push-Ziele", e); } }
function saveRem(){ const v = id => document.getElementById(id), n = (id,d) => num(v(id).value) ?? d, on = id => v(id).checked;
  S.rem = {targets:[...document.querySelectorAll(".remT:checked")].map(x=>x.value), mealGap:{min:Math.max(0, Math.min(120, n("rMealGap",30)))},
    meal:{on:on("rMeal"), h:n("rMealH",3)}, feedlong:{on:on("rFeed"), min:n("rFeedMin",45)},
    daily:{on:on("rDaily"), time:v("rDailyT").value||"10:00"},
    wet:{on:on("rWet"), auto:on("rWetAuto"), min:n("rWetMin",6), fromDay:n("rWetDay",5), time:v("rWetT").value||"20:00"},
    temp:{on:on("rTemp"), from:n("rTempC",37.6), min:n("rTempMin",60)},
    templow:{on:on("rTempLow"), below:n("rTempLowC",36.5), min:n("rTempLowMin",30)}};
  save(); render(); toast("Erinnerungen gespeichert"); }
function resetRem(){ if(!confirm("Erinnerungen auf Startwerte zurücksetzen? Die gewählten Handys bleiben.")) return; const t = remCfg().targets; S.rem = JSON.parse(JSON.stringify(REM_DEF)); S.rem.targets = t; save(); render(); }
async function testPush(){ const api = window.__babyApi, sel = [...document.querySelectorAll(".remT:checked")].map(x=>x.value);
  if(!sel.length){ toast("Bitte zuerst ein Handy auswählen"); return; }
  if(!api || !api.call || !api.ready()){ toast("Keine Verbindung zu Home Assistant"); return; }
  try{ const r = await api.call("test_push", {targets:sel}); toast(r.sent ? "Test-Push an "+r.sent+" Handy"+(r.sent>1?"s":"")+" geschickt" : "Kein Push verschickt"); }
  catch(e){ toast("Keine Verbindung zu Home Assistant"); } }

/* ===== Hilfen ===== */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const pad = n => String(n).padStart(2,"0");
const fmtT = ts => { const d=new Date(ts); return pad(d.getHours())+":"+pad(d.getMinutes()); };
const fmtD = ts => new Date(ts).toLocaleDateString("de-DE",{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric"});
const fmtDs = ts => new Date(ts).toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit",year:"numeric"});
const dayKey = ts => { const d=new Date(ts); return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); };
const toInput = ts => { const d=new Date(ts); return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes()); };
const fromInput = v => v ? new Date(v).getTime() : NaN;
const esc = s => String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function dur(sec){ sec=Math.max(0,Math.round(sec)); const h=Math.floor(sec/3600), m=Math.floor(sec%3600/60), s=sec%60;
  return h? h+":"+pad(m)+":"+pad(s) : pad(m)+":"+pad(s); }
function durMin(sec){ const m=Math.round(sec/60); return m<60? m+" min" : Math.floor(m/60)+" h "+pad(m%60)+" min"; }
function ago(ts){ const m=Math.round((Date.now()-ts)/60000); if(m<1) return "gerade eben"; if(m<60) return "vor "+m+" min";
  return "vor "+Math.floor(m/60)+" h "+pad(m%60)+" min"; }
const num = v => { const n = parseFloat(String(v).replace(",",".")); return isFinite(n)?n:null; };

/* ===== Alter & Perzentilen ===== */
const birthTs = () => S.child.birth ? new Date(S.child.birth).getTime() : null;
const gaTotalDays = () => (+S.child.gaW||40)*7 + (+S.child.gaD||0);
const isPreterm = () => gaTotalDays() < 37*7;
function ageDays(ts){ const b=birthTs(); return b==null?null:(ts-b)/864e5; }
function refAgeYears(ts){ // korrigiertes Alter bei Frühgeborenen bis 2 J. (korrigiert)
  const d = ageDays(ts); if(d==null) return null;
  let y = d/365.25;
  if(isPreterm()){ const yc = y - (280-gaTotalDays())/365.25; if(yc < 2) return yc; }
  return y;
}
function ageText(ts){
  const d = ageDays(ts); if(d==null) return "";
  const days = Math.floor(d);
  if(days < 0) return "";
  if(days < 28) return days===0?"Tag 0":days+(days===1?" Tag":" Tage");
  if(days < 7*13){ const w=Math.floor(days/7), r=days%7; return w+" Wo"+(r?" + "+r+" T":""); }
  const b=new Date(birthTs()), n=new Date(ts);
  let m=(n.getFullYear()-b.getFullYear())*12+n.getMonth()-b.getMonth(); if(n.getDate()<b.getDate()) m--;
  return m<24? m+" Monate" : Math.floor(m/12)+" J "+(m%12)+" M";
}
function lmsAt(key, age){
  const t = REF[key]; if(!t || age==null) return null;
  if(age < t[0][0]-1e-6 || age > t[t.length-1][0]+1e-6) return null;
  for(let i=0;i<t.length-1;i++){
    const a=t[i], b=t[i+1];
    if(age>=a[0]-1e-9 && age<=b[0]+1e-9){
      const f = b[0]===a[0]?0:(age-a[0])/(b[0]-a[0]);
      return [a[1]+(b[1]-a[1])*f, a[2]+(b[2]-a[2])*f, a[3]+(b[3]-a[3])*f];
    }
  }
  return t[t.length-1].slice(1);
}
function zOf(y,p){ const [nu,mu,s]=p; return Math.abs(nu)<1e-6 ? Math.log(y/mu)/s : (Math.pow(y/mu,nu)-1)/(nu*s); }
function yOf(z,p){ const [nu,mu,s]=p; if(Math.abs(nu)<1e-6) return mu*Math.exp(s*z); const base=1+nu*s*z; return base>0? mu*Math.pow(base,1/nu) : NaN; }
function Phi(z){ const t=1/(1+0.2316419*Math.abs(z)); const d=0.3989423*Math.exp(-z*z/2);
  const p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274)))); return z>0?1-p:p; }
const Z = {3:-1.880794,10:-1.281552,25:-0.674490,50:0,75:0.674490,90:1.281552,97:1.880794};
function refKey(kind){ const sx=S.child.sex; if(!sx) return null;
  return kind==="weight"?"kro_weight_"+sx : kind==="length"?"kro_height_"+sx : "who_hc_"+sx; }
function pctOf(kind, value, ts){ // value: Gewicht in g, Länge/KU in cm
  const key=refKey(kind); if(!key||value==null) return null;
  const age=refAgeYears(ts); const p=lmsAt(key, age); if(!p) return null;
  const y = kind==="weight"? value/1000 : value;
  const z = zOf(y,p); return {z, pct:Phi(z)*100, src: kind==="hc"?"WHO":(age<0?"Voigt":"KH")};
}
function pctText(r){ if(!r) return "–"; const p=r.pct; let s = p<3?"< P3": p>97?"> P97" : "P"+Math.round(p);
  return s+" <span class='mute'>(SDS "+(r.z>=0?"+":"")+r.z.toFixed(2).replace(".",",")+")</span>"; }
function birthClass(){ // Voigt nach vollendeter SSW
  const c=S.child, sx=c.sex, w=+c.gaW; if(!sx||!w) return null;
  const res={};
  if(w>=23 && w<=VOIGT_MAX_SSW){
    const age=(w-40)*7/365.25;
    for(const [k,kind,val] of [["w","weight",num(c.bw)],["l","length",num(c.bl)]]){
      if(val==null) continue; const p=lmsAt(refKey(kind),age); if(!p) continue;
      const y=kind==="weight"?val/1000:val; const z=zOf(y,p); res[k]={z,pct:Phi(z)*100};
    }
    res.src="Voigt";
  } else res.src="fehlt";
  if(res.w){ res.cls = res.w.pct<10?"SGA (< P10)": res.w.pct>90?"LGA (> P90)":"AGA (P10–P90)"; }
  return res;
}

/* ===== Ereignisse ===== */
const TYPES = {
  feed:{ic:"🤱",n:"Stillen"}, bottle:{ic:"🍼",n:"Fläschchen"}, pump:{ic:"🥛",n:"Abpumpen"},
  diaper:{ic:"🧷",n:"Windel"}, sleep:{ic:"😴",n:"Schlaf"}, growth:{ic:"📏",n:"Messung"},
  temp:{ic:"🌡️",n:"Temperatur"}, med:{ic:"💊",n:"Medikament"}, vacc:{ic:"💉",n:"Impfung"}, note:{ic:"📝",n:"Notiz"}
};
const STOOL = {gelb:"gelb",senf:"senfgelb",gruen:"grün",braun:"braun",mekonium:"schwarz-grün (Mekonium)",hell:"hell / lehmfarben / weißlich",rot:"rot / blutig",schwarz:"schwarz (nach Mekoniumphase)"};
const STOOL_ALERT = {hell:"Heller, lehmfarbener oder weißlicher Stuhl kann auf eine Gallenwegserkrankung hinweisen – bitte zeitnah kinderärztlich abklären (Stuhlfarbkarte).",
  rot:"Blut im Stuhl bitte kinderärztlich abklären.", schwarz:"Schwarzer Stuhl nach der Mekoniumphase bitte kinderärztlich abklären."};
function addEvent(e){ e.id=uid(); S.events.push(e); S.events.sort((a,b)=>a.start-b.start); save(); }
function evDesc(e){
  switch(e.type){
    case "feed": { const parts=[]; if(e.L) parts.push("L "+durMin(e.L)); if(e.R) parts.push("R "+durMin(e.R));
      return "Stillen · "+(parts.join(" · ")||"–")+(e.note?" · "+esc(e.note):""); }
    case "bottle": return "Fläschchen · "+(e.ml??"?")+" ml"+(e.kind?" · "+esc(e.kind):"")+(e.dur?" · "+durMin(e.dur):"");
    case "pump": return "Abgepumpt · "+((+e.mlL||0)+(+e.mlR||0))+" ml"+(e.mlL||e.mlR?" (L "+(e.mlL||0)+" / R "+(e.mlR||0)+")":"");
    case "diaper": { const a=[]; if(e.wet) a.push("nass"); if(e.stool) a.push("Stuhl"+(e.color?" ("+STOOL[e.color]+")":""));
      return "Windel · "+(a.join(" + ")||"trocken"); }
    case "sleep": return "Schlaf · "+(e.end? durMin((e.end-e.start)/1000)+" bis "+fmtT(e.end):"läuft");
    case "growth": { const a=[]; if(e.weight) a.push(e.weight+" g"); if(e.length) a.push(e.length+" cm"); if(e.hc) a.push("KU "+e.hc+" cm");
      return "Messung · "+a.join(" · "); }
    case "temp": return "Temperatur · "+String(e.c).replace(".",",")+" °C"+(e.method?" ("+esc(e.method)+")":"");
    case "med": return "Medikament · "+esc(e.name)+(e.dose?" · "+esc(e.dose):"");
    case "vacc": return "Impfung · "+esc(e.name);
    case "note": return (e.milestone?"⭐ Meilenstein · ":"Notiz · ")+esc(e.text);
  }
  return e.type;
}
const evsOf = (type, from, to=Infinity) => S.events.filter(e=>(!type||e.type===type) && e.start>=from && e.start<to);
const lastOf = type => { for(let i=S.events.length-1;i>=0;i--) if(S.events[i].type===type) return S.events[i]; return null; };
const startOfDay = ts => { const d=new Date(ts); d.setHours(0,0,0,0); return d.getTime(); };

/* ===== Still-Timer ===== */
function feedSides(f){ let L=0,R=0; const now=Date.now();
  for(const s of f.segs){ const t=((s.end||now)-s.start)/1000; if(s.side==="L") L+=t; else R+=t; } return {L,R}; }
function feedStart(side){
  const f=S.active.feed;
  if(!f){ S.active.feed={segs:[{side,start:Date.now(),end:null}]};
    if(S.active.sleep){ const a=S.active.sleep, b=Date.now(); S.active.sleep=null; addEvent({type:"sleep",start:a,end:b}); toast("Schlaf beendet nach "+durMin((b-a)/1000)); } }
  else { const cur=f.segs[f.segs.length-1];
    if(cur && !cur.end){ if(cur.side===side){ save(); render(); return; } cur.end=Date.now(); }
    f.segs.push({side,start:Date.now(),end:null}); }
  save(); render();
}
function feedPause(){ const f=S.active.feed; if(!f) return; const cur=f.segs[f.segs.length-1];
  if(cur && !cur.end) cur.end=Date.now(); else f.segs.push({side:cur?cur.side:"L",start:Date.now(),end:null});
  save(); render(); }
function feedStop(){ const f=S.active.feed; if(!f) return; const cur=f.segs[f.segs.length-1]; if(cur&&!cur.end) cur.end=Date.now();
  const {L,R}=feedSides(f); const lastSide=f.segs[f.segs.length-1].side;
  addEvent({type:"feed",start:f.segs[0].start,end:cur.end,L:Math.round(L),R:Math.round(R),last:lastSide});
  S.active.feed=null; save(); render(); }
function feedCancel(){ if(confirm("Laufendes Stillen verwerfen?")){ S.active.feed=null; save(); render(); } }
function nextSide(){ const l=lastOf("feed"); if(!l) return null; return (l.last||(l.R&&!l.L?"R":"L"))==="L"?"R":"L"; }
function bottleBtn(big){ const b=S.active.bottle, run=bottleRunning();
  const lbl = !b ? "🍼 Fläschchen" : "⏹ Fläschchen fertig";
  return `<button class="b ${big?"pri":"sm"}" onpointerdown="bpDown(event)" onpointerup="bpUp()" onpointerleave="bpUp()" onpointercancel="bpUp()" oncontextmenu="event.preventDefault()" onclick="bpClick(event)" title="kurz: Start/Stopp · lang: ${b?"Pause":"nachtragen"}" style="touch-action:manipulation;-webkit-user-select:none;user-select:none">${lbl}</button>`; }
/* ===== Fläschchen-Timer: kurz tippen = Start/Stopp (Stopp öffnet ml-Eingabe), lange drücken = Pause/Weiter
   (ohne laufenden Timer: lange drücken = Fläschchen nachtragen) ===== */
function bottleSec(b){ const now=Date.now(); return b.segs.reduce((a,s)=>a+((s.end||now)-s.start)/1000,0); }
function bottleRunning(){ const b=S.active.bottle; return !!(b && b.segs.length && !b.segs[b.segs.length-1].end); }
let bpT=null, bpFired=false, bpUpTs=0;
function bpDown(ev){ clearTimeout(bpT); bpFired=false; bpT=setTimeout(()=>{ bpT=null; bpFired=true; if(navigator.vibrate) try{navigator.vibrate(30);}catch(e){}
  if(S.active.bottle) bottlePause(); else sheetBottle(); }, 550); }
function bpUp(){ if(bpT){ clearTimeout(bpT); bpT=null; } bpUpTs=Date.now(); }
// nur der Klick direkt nach einem langen Druck wird verschluckt (Android schickt ihn manchmal, manchmal nicht)
function bpClick(ev){ if(bpFired && Date.now()-bpUpTs<700){ bpFired=false; ev.preventDefault(); return; } bpFired=false; bottleTap(); }
function bottleTap(){ const b=S.active.bottle;
  if(!b){ S.active.bottle={segs:[{start:Date.now(),end:null}]};
    if(S.active.sleep){ const a=S.active.sleep, e=Date.now(); S.active.sleep=null; addEvent({type:"sleep",start:a,end:e}); toast("Schlaf beendet nach "+durMin((e-a)/1000)); }
    save(); render(); return; }
  bottleStop(); }
function bottlePause(){ const b=S.active.bottle; if(!b) return; const cur=b.segs[b.segs.length-1];
  if(cur && !cur.end){ cur.end=Date.now(); toast("Fläschchen pausiert – lange drücken zum Weitermachen"); } else { b.segs.push({start:Date.now(),end:null}); toast("Fläschchen läuft weiter"); }
  save(); render(); }
function bottleStop(){ const b=S.active.bottle; if(!b) return; const cur=b.segs[b.segs.length-1]; if(cur && !cur.end) cur.end=Date.now();
  save(); render(); const lb=lastOf("bottle");
  sheetNew("bottle", {start:b.segs[0].start, end:cur.end, dur:Math.round(bottleSec(b)), fromTimer:true, ml:lb?lb.ml:null, kind:lb?lb.kind:undefined}, "Fläschchen fertig – wie viel?"); }
function bottleCancel(){ if(confirm("Laufendes Fläschchen verwerfen?")){ S.active.bottle=null; save(); render(); } }
function sleepToggle(){ if(S.active.sleep){ addEvent({type:"sleep",start:S.active.sleep,end:Date.now()}); S.active.sleep=null; }
  else S.active.sleep=Date.now(); save(); render(); }

/* ===== Ansichten ===== */
let view="heute", filter="", growthRange=6, tick;
function render(){
  document.body.classList.toggle("night", !!S.settings.night);
  
  const c=S.child; const now=Date.now();
  $("#hTitle").innerHTML = esc(c.name||"Baby")+(birthTs()?" <span class='sub'>· "+ageText(now)+(isPreterm()&&refAgeYears(now)<2?" · korr. "+korrText(now):"")+"</span>":"");
  document.querySelectorAll("nav button").forEach(b=>b.classList.toggle("on",b.dataset.v===view));
  const m=$("#main");
  m.innerHTML = ({heute:vHeute,verlauf:vVerlauf,wachstum:vWachstum,statistik:vStatistik,mehr:vMehr})[view]();
  if(RO) roStrip(m);
  else if(view==="mehr"){ loadTargets(); loadShares(); }
  else if(view==="heute" && now-SHARES_T > 10*6e4){ SHARES_T = now; loadShares(); }
  clearInterval(tick);
  if(view==="heute" && (S.active.feed||S.active.sleep||bottleRunning())) tick=setInterval(updTimers,1000);
}
/* ===== Gast-Ansicht (nur lesen) ===== */
const RO_OK = /^(setFilter|growthRange)/;
function roStrip(m){
  m.querySelectorAll("[onclick],[onchange]").forEach(el=>{ const a=(el.getAttribute("onclick")||el.getAttribute("onchange")||"").trim();
    if(RO_OK.test(a)) return;
    if(el.tagName==="BUTTON") el.remove(); else { el.removeAttribute("onclick"); el.removeAttribute("onchange"); } });
  m.querySelectorAll("input,select,textarea").forEach(el=>{ el.disabled = true; });
  m.querySelectorAll("[data-k]").forEach(el=>{ el.removeAttribute("data-k"); el.removeAttribute("title"); });
  m.querySelectorAll(".row").forEach(el=>{ if(!el.children.length) el.remove(); });
  m.querySelectorAll(".item").forEach(el=>{ el.style.cursor="default"; }); }
function gastHint(){ const g = window.__babyGast||{};
  if(g.error) return `<div class="warnbox"><b>${esc(g.error)}</b><br>Bitte bei der Familie einen neuen Link anfragen.</div>`;
  const leer = !Object.keys(SY.base).length;
  return `<div class="okbox">👁 <b>Nur-Lese-Ansicht</b>${g.name?" für "+esc(g.name):""}${g.expires?" · gültig bis "+fmtDs(g.expires):""}${leer&&online!==false?"<br>Daten werden geladen …":""}${online===false?"<br>Gerade keine Verbindung – angezeigt wird der zuletzt geladene Stand.":""}</div>`; }
function kindInfo(){ const c=S.child, b=birthTs(), sx={female:"Mädchen",male:"Junge"}[c.sex]||"";
  return `<div class="card"><h2>KIND</h2><div><b>${esc(c.name||"–")}</b>${sx?" · "+sx:""}</div>
  <div class="mute">Geburt: ${b!=null?fmtD(b)+" "+fmtT(b):"–"}${c.gaW?" · "+esc(c.gaW)+"+"+esc(c.gaD||0)+" SSW":""}</div>
  <div class="mute">Geburtsmaße: ${c.bw?esc(c.bw)+" g":"–"} · ${c.bl?esc(c.bl)+" cm":"–"} · KU ${c.bhc?esc(c.bhc)+" cm":"–"}</div></div>`; }

/* ===== Gast-Links verwalten (Familie) ===== */
let SHARES = null, SHARE_NEW = null, SHARES_T = 0;
function shareHint(){ if(!SHARES || !SHARES.length) return ""; const now = Date.now(), out = [];
  for(const s of SHARES){ const left = s.expires - now, n = "<b>"+esc(s.name)+"</b>";
    if(left > 0 && left < 864e5 + 6e4) out.push(`<div>🔗 Gast-Link für ${n} läuft ${dayKey(s.expires)===dayKey(now)?"heute":"morgen"} um ${fmtT(s.expires)} Uhr ab<div class="row" style="margin-top:6px"><button class="b sm" onclick="extendShare('${s.id}')">Verlängern (+4 Wochen)</button><button class="b sm" onclick="go('mehr')">Verwalten</button></div></div>`);
    else if(left <= 0 && left > -3*864e5) out.push(`<div>🔗 Gast-Link für ${n} ist abgelaufen (seit ${fmtD(s.expires)} ${fmtT(s.expires)} Uhr)<div class="row" style="margin-top:6px"><button class="b sm" onclick="extendShare('${s.id}')">Wieder freigeben (4 Wochen)</button><button class="b sm" onclick="revokeShare('${s.id}')">Entfernen</button></div></div>`); }
  return out.length ? `<div class="sevbox sev-y">${out.join("")}</div>` : ""; }
async function extendShare(id){ const api = window.__babyApi; if(!api || !api.call || !api.ready()){ toast("Keine Verbindung zu Home Assistant"); return; }
  try{ const r = await api.call("share_extend", {share:id, days:28}); SHARES = r.shares||[]; SHARES_T = Date.now(); const s = SHARES.find(x=>x.id===id);
    render(); toast("Gast-Link verlängert bis "+(s?fmtDs(s.expires):"")+" – der Link bleibt gleich"); }
  catch(e){ toast("Verlängern fehlgeschlagen"); } }
function shareCard(){ const api = window.__babyApi; if(!api || !api.call) return "";
  return `<div class="card"><h2>GAST-ZUGANG (Z. B. HEBAMME)</h2><div class="mute">Ein Link, mit dem jemand ohne Home-Assistant-Konto das Tagebuch <b>nur ansehen</b> kann – nichts eintragen, ändern oder löschen. Reaktionen, „wer hat's eingetragen“ und Erinnerungen sieht der Gast nicht. Der Link läuft ab und lässt sich jederzeit widerrufen.</div>
  <label>Für wen?</label><input id="shName" placeholder="z. B. Hebamme Anna" maxlength="60">
  <label>Gültig für</label><select id="shDays">${[[7,"1 Woche"],[14,"2 Wochen"],[28,"4 Wochen"],[56,"8 Wochen"],[91,"3 Monate"]].map(([d,t])=>`<option value="${d}" ${d===28?"selected":""}>${t}</option>`).join("")}</select>
  <label class="remrow"><input type="checkbox" id="shNotes" checked><span>Notizen mitzeigen<br><span class="mute">Meilensteine sind immer sichtbar</span></span></label>
  <button class="b pri" style="width:100%;margin-top:10px" onclick="createShare()">🔗 Gast-Link erstellen</button>
  <div id="shList">${shareListHtml()}</div></div>`; }
function shareListHtml(){ if(SHARES===null) return `<div class="mute" style="margin-top:8px">Links werden geladen … (braucht Verbindung)</div>`;
  if(!SHARES.length) return "";
  return `<label style="margin-top:12px">Bestehende Links</label>`+SHARES.map(s=>`<div class="u"${s.id===SHARE_NEW?' style="background:var(--chip);border-radius:8px;padding-left:6px"':""}><span class="w"><b>${esc(s.name)}</b>${s.id===SHARE_NEW?' <span class="pill done">neu</span>':""}${s.active?"":' <span class="pill late">abgelaufen</span>'}<br><span class="mute">bis ${fmtDs(s.expires)} · ${s.notes?"mit":"ohne"} Notizen · ${s.seen?"zuletzt geöffnet "+when(s.seen):"noch nie geöffnet"}</span></span>
    <span style="display:flex;flex-direction:column;gap:4px">${s.active?`${navigator.share?`<button class="b sm pri" onclick="shareSend('${s.id}',1)">Teilen</button>`:""}<button class="b sm" onclick="shareSend('${s.id}')">Kopieren</button>`:""}<button class="b sm" onclick="extendShare('${s.id}')">${s.active?"+4 Wochen":"Wieder freigeben"}</button><button class="b sm danger" onclick="revokeShare('${s.id}')">${s.active?"Widerrufen":"Entfernen"}</button></span></div>`).join(""); }
function shareUrl(s){ if(s.url) return s.url; let o; try{ o = window.top.location.origin; }catch(e){ o = location.origin; } return o + s.path; }
async function loadShares(){ const api = window.__babyApi; if(!api || !api.call || !api.ready()) return;
  try{ const r = await api.call("shares"), vor = shareHint(); SHARES = r.shares||[]; SHARES_T = Date.now(); const el = document.getElementById("shList"); if(el) el.innerHTML = shareListHtml();
    if(view==="heute" && shareHint()!==vor) softRender(); }
  catch(e){ console.warn("Baby-Tagebuch: Gast-Links", e); } }
async function createShare(){ const api = window.__babyApi; if(!api || !api.call || !api.ready()){ toast("Keine Verbindung zu Home Assistant"); return; }
  const name = $("#shName").value.trim() || "Hebamme", days = +$("#shDays").value, notes = $("#shNotes").checked;
  try{ const r = await api.call("share_create", {name, days, notes}); SHARES = r.shares||[]; SHARE_NEW = r.new; $("#shName").value = "";
    const el = document.getElementById("shList"); if(el) el.innerHTML = shareListHtml(); toast("Gast-Link erstellt – jetzt „Teilen“ oder „Kopieren“"); }
  catch(e){ toast("Link konnte nicht erstellt werden"+(e && e.message ? ": "+e.message : "")); } }
async function shareSend(id, viaShare){ const s = (SHARES||[]).find(x=>x.id===id); if(!s) return; const u = shareUrl(s);
  if(viaShare && navigator.share){ try{ await navigator.share({title:"Baby-Tagebuch", text:"Baby-Tagebuch"+(S.child.name?" von "+S.child.name:"")+" zum Ansehen (gültig bis "+fmtDs(s.expires)+")", url:u}); return; }
    catch(e){ if(e && e.name==="AbortError") return; } }
  try{ await navigator.clipboard.writeText(u); toast("Link kopiert – z. B. per WhatsApp verschicken"); }
  catch(e){ prompt("Link kopieren und verschicken:", u); } }
async function revokeShare(id){ const s = (SHARES||[]).find(x=>x.id===id); if(!s) return;
  if(!confirm(s.active ? "Link für „"+s.name+"“ widerrufen? Er funktioniert danach sofort nicht mehr." : "Abgelaufenen Link entfernen?")) return;
  try{ const r = await window.__babyApi.call("share_revoke", {share:id}); SHARES = r.shares||[]; const el = document.getElementById("shList"); if(el) el.innerHTML = shareListHtml(); toast(s.active ? "Link widerrufen" : "Link entfernt"); }
  catch(e){ toast("Hat nicht geklappt – Verbindung prüfen"); } }

function korrText(ts){ const y=refAgeYears(ts); if(y==null) return ""; const d=Math.round(y*365.25);
  if(d<0){ const ga=gaTotalDays()+Math.floor(ageDays(ts)); return Math.floor(ga/7)+"+"+(ga%7)+" SSW"; }
  if(d<91) return Math.floor(d/7)+" Wo"; return Math.floor(d/30.44)+" Mo"; }
function updTimers(){
  const f=S.active.feed; if(f){ const {L,R}=feedSides(f); const el=$("#fTot"); if(el){ el.textContent=dur(L+R); $("#fL").textContent=dur(L); $("#fR").textContent=dur(R);} }
  if(S.active.sleep){ const el=$("#sTot"); if(el) el.textContent=dur((Date.now()-S.active.sleep)/1000); }
  if(S.active.bottle){ const el=$("#bTot"); if(el) el.textContent=dur(bottleSec(S.active.bottle)); }
}
function setupHint(){ return !S.child.birth||!S.child.sex ? `<div class="warnbox">Bitte zuerst unter <b>Mehr → Kind</b> Geburtsdatum, Geschlecht und SSW eintragen – sonst gibt es keine Perzentilen und U-Termine. <button class="b sm" onclick="go('mehr')">Jetzt eintragen</button></div>`:""; }
function migrateHint(){ const d=!S.settings.migrated&&oldLocalData(); return d?`<div class="okbox">Auf diesem Gerät liegen noch ${d.events.length} Einträge aus der Offline-Version. <div class="row" style="margin-top:8px"><button class="b sm pri" onclick="migrateOld()">Übernehmen</button><button class="b sm" onclick="skipMigrate()">Nein danke</button></div></div>`:""; }
function backupHint(){ const days=(Date.now()-(S.lastExport||S.created))/864e5;
  if(S.events.length>5 && days>7) return `<div class="warnbox">Letzte Sicherung ${S.lastExport?"vor "+Math.floor(days)+" Tagen":"noch nie"}. Die Daten liegen nur in diesem Browser. <button class="b sm" onclick="exportJSON()">Jetzt sichern</button></div>`; return ""; }

function vHeute(){
  const now=Date.now(), sod=startOfDay(now), d24=now-864e5;
  if(RO && (window.__babyGast||{}).error) return gastHint();
  const f=S.active.feed; let h=RO ? gastHint() : authHint()+setupHint()+migrateHint()+remHint()+shareHint();
  if(storageWarn) h+=`<div class="warnbox">Speichern im Browser ist blockiert (privater Modus?). Daten gehen beim Schließen verloren.</div>`;
  // Stillen
  const ns=nextSide(); const lf=lastOf("feed");
  h+=`<div class="card"><h2>STILLEN</h2>`;
  if(f){ const {L,R}=feedSides(f); const cur=f.segs[f.segs.length-1]; const running=cur&&!cur.end;
    h+=`<div class="timer" id="fTot">${dur(L+R)}</div>
    <div class="sides"><div>Links<b id="fL" style="color:var(--l)">${dur(L)}</b></div><div>Rechts<b id="fR" style="color:var(--r)">${dur(R)}</b></div></div>
    <div class="mute" style="text-align:center;margin-bottom:8px">${running?"läuft: "+(cur.side==="L"?"links":"rechts"):"pausiert"}</div>
    <div class="row"><button class="b L" onclick="feedStart('L')">Links</button><button class="b R" onclick="feedStart('R')">Rechts</button></div>
    <div class="row" style="margin-top:8px"><button class="b" onclick="feedPause()">${running?"Pause":"Weiter"}</button><button class="b pri" onclick="feedStop()">Fertig</button></div>
    <div style="text-align:center;margin-top:8px"><button class="b sm" onclick="feedCancel()">verwerfen</button></div>`;
  } else {
    h+=`<div class="mute" ${lf?mk("e:"+lf.id):""}>${lf?"Zuletzt "+ago(lf.end||lf.start)+" ("+fmtT(lf.start)+")"+(ns?" · nächste Seite: <b>"+(ns==="L"?"links":"rechts")+"</b>":""):"Noch keine Mahlzeit eingetragen"}</div>
    <div class="row" style="margin-top:10px"><button class="b L" onclick="feedStart('L')">${ns==="L"?"▶ ":""}Links starten</button><button class="b R" onclick="feedStart('R')">${ns==="R"?"▶ ":""}Rechts starten</button></div>
    <div class="row" style="margin-top:8px"><button class="b sm" onclick="sheetFeedManual()">+ nachtragen</button>${S.active.bottle?"":bottleBtn()}<button class="b sm" onclick="sheetPump()">🥛 Abpumpen</button></div>`;
  }
  if(S.active.bottle){ const b=S.active.bottle, run=bottleRunning();
    h+=`<div class="bottlerun"><span>🍼 Fläschchen ${run?"läuft":"pausiert"}</span><b id="bTot">${dur(bottleSec(b))}</b></div>
    <div class="row" style="margin-top:6px">${bottleBtn(true)}</div>
    <div class="mute" style="text-align:center;margin-top:4px">kurz tippen: fertig · lange drücken: ${run?"Pause":"weiter"} · <a href="#" onclick="event.preventDefault();bottleCancel()">verwerfen</a></div>`; }
  h+=`</div>`;
  // Windel
  const dz=evsOf("diaper",sod); const wet=dz.filter(e=>e.wet).length, st=dz.filter(e=>e.stool).length;
  const ld=lastOf("diaper");
  const sn = stoolNorm(now), st24 = evsOf("diaper", now-864e5).filter(e=>e.stool).length, dTr = S.events.some(e=>e.type==="diaper"&&e.start>=now-2*864e5);
  const sSt = sn && dTr && st24<sn ? sv("y","Richtwert an Lebenstag "+lebenstag(now)+": mind. "+sn+"× Stuhl in 24 h (bisher "+st24+"×)") : null;
  h+=`<div class="card"><h2>WINDEL</h2><div class="mute">Heute: ${wet}× nass · ${st}× Stuhl${ld?" · zuletzt "+ago(ld.start):""}</div>${sSt?`<div style="margin-top:6px">${sevChip(sSt)}</div>`:""}
  <div class="row" style="margin-top:10px"><button class="b" onclick="quickDiaper(1,0)">💧 Nass</button><button class="b" onclick="sheetDiaper(1)">💩 Stuhl…</button><button class="b" onclick="sheetDiaper(0)">Mehr…</button></div></div>`;
  // Schlaf
  h+=`<div class="card"><h2>SCHLAF</h2>${S.active.sleep?`<div class="timer" id="sTot">${dur((now-S.active.sleep)/1000)}</div><div class="mute" style="text-align:center">schläft seit ${fmtT(S.active.sleep)}</div>`:`<div class="mute">Heute geschlafen: ${durMin(sleepSec(sod,now)/1000)}</div>`}
  <div class="row" style="margin-top:10px"><button class="b ${S.active.sleep?"pri":""}" onclick="sleepToggle()">${S.active.sleep?"☀️ Aufgewacht":"😴 Schläft ein"}</button><button class="b sm" onclick="sheetSleep()">+ nachtragen</button></div></div>`;
  // Tagesübersicht
  const feeds24=evsOf("feed",d24), bottles24=evsOf("bottle",d24);
  const fsec=feeds24.reduce((a,e)=>a+(e.L||0)+(e.R||0),0);
  const ml24=bottles24.reduce((a,e)=>a+(+e.ml||0),0);
  const ms24=mealsIn(d24), ns24=nachschlag(ms24), fm24=ms24.filter(m=>m.items.some(e=>e.type==="feed")).length;
  const ad=ageDays(now), lt0=lebenstag(now), mn=mealNorm(now), wn=wetNorm(now), meals=ms24.length;
  const mealsTracked=S.events.some(e=>(e.type==="feed"||e.type==="bottle")&&e.start>=now-2*864e5);
  const sMeals=mn&&mealsTracked ? (meals<mn.min-2?sv("o","deutlich weniger als "+mn.txt+" Mahlzeiten in 24 h ("+mn.when+")"):meals<mn.min?sv("y","Richtwert "+mn.when+": "+mn.txt+" Mahlzeiten in 24 h"):null) : null;
  const ivl=avgIntervalMs(d24), sIvl=lt0!=null&&lt0<=28&&ivl!=null&&ivl>3.5*36e5 ? sv("y","Ø Abstand über 3,5 h – im 1. Monat meist alle 1,5–3 h") : null;
  const wet24=evsOf("diaper",d24).filter(e=>e.wet).length, diaperTracked=S.events.some(e=>e.type==="diaper"&&e.start>=now-2*864e5);
  const sWet=diaperTracked&&wn ? (wn>=6&&wet24<4?sv("o","weniger als 4 nasse Windeln in 24 h"):wet24<wn?sv("y","Richtwert "+(lt0<=4?"an Lebenstag "+lt0:"")+" mind. "+wn+" nasse Windel"+(wn>1?"n":"")+" in 24 h"):null) : null;
  // Temperatur: letzte Messung immer zeigen. Ab 24 h gilt sie als alt: gelb „nochmal messen“, wenn sie auffällig war
  // oder das Baby noch in den ersten 4 Wochen ist (Neugeborenenzeit); danach ist eine alte, normale Messung kein Hinweis mehr.
  const lt=lastOf("temp"), ltRecent=!!lt, sTv=lt?sevTemp(lt.c,lt.start):null, ltDay=lt?tagWort(lt.start):"", ltOld=lt&&now-lt.start>=864e5;
  const sT=!ltOld ? sTv : sTv ? sv("y","letzte Messung ("+ltDay+") war auffällig: "+sTv.why+" – nochmal messen") : (lt0!=null&&lt0<=28 ? sv("y","letzte Messung ist von "+ltDay+" – nochmal messen") : null);
  const tile=(x,inner)=>`<div class="${sevCls(x).trim()}"${sevTip(x)}>${inner}</div>`;
  h+=`<div class="card"><h2>LETZTE 24 STUNDEN</h2><div class="stat">
    ${tile(sMeals,`Mahlzeiten<b>${meals}</b><span class="mute">${(()=>{ const sm=ms24.filter(m=>m.items.some(e=>e.type==="feed")), smb=sm.filter(m=>m.items.some(e=>e.type==="bottle")).length, bo=ms24.length-sm.length, u=feeds24.length+bottles24.length;
      return [sm.length?`${sm.length}× Stillen${smb?` (${smb}× mit Flasche)`:""}`:"", bo?`${bo}× Flasche`:"", u!==ms24.length?`${u} Einheiten`:""].filter(Boolean).join(" · "); })()}${mn?" · Richtwert "+mn.txt:""}</span>`)}
    <div>Stilldauer<b>${durMin(fsec)}</b><span class="mute">Ø ${fm24?durMin(fsec/fm24):"–"} je Stillmahlzeit</span></div>
    ${tile(sIvl,`Ø Abstand<b>${avgInterval(d24)}</b><span class="mute">Beginn zu Beginn</span>`)}
    ${tile(sWet,`Nasse Windeln<b>${wet24}</b><span class="mute">${wn?"Richtwert ≥ "+wn+(lt0<=4?" (Tag "+lt0+")":""):"in 24 h"}</span>`)}
    <div>Flasche<b>${ml24} ml</b><span class="mute">${bottles24.length}×</span></div>
    ${tile(sT,`Temperatur<b>${ltRecent?String(lt.c).replace(".",",")+" °C":"–"}</b><span class="mute">${lt?(ltDay!=="heute"?ltDay+" ":"")+fmtT(lt.start)+(sTv&&!ltOld?" · "+esc(sTv.why):"")+(ltOld&&sT?" · nochmal messen?":""):"noch nicht gemessen"}</span>`)}</div>${sMeals||sWet||sT?`<div class="mute" style="margin-top:8px">Farbige Werte weichen von gängigen Richtwerten ab – bei Sorge Hebamme oder Kinderarzt fragen.</div>`:""}</div>`;
  // Gewicht
  const g=lastGrowth("weight"); const bw=num(S.child.bw);
  if(g||bw){ h+=`<div class="card"><h2>GEWICHT</h2>`;
    if(g){ const gp=pctOf("weight",g.weight,g.start), sp=sevPct(gp);
      h+=`<div ${mk("e:"+g.id)}><div class="big val${sevCls(sp)}"${sevTip(sp)}>${g.weight} g</div><div class="mute">${fmtDs(g.start)} · ${pctText(gp)}</div></div>`;
      const gad=ageDays(g.start);
      if(bw && gad!=null && gad<=21){ const pc=(g.weight-bw)/bw*100, sl=sevLoss(pc,gad);
        h+=`<div class="${sl?"sevbox sev-"+sl.s:"okbox"}">${pc>=0?"+":""}${pc.toFixed(1).replace(".",",")} % zum Geburtsgewicht (${bw} g)${sl?" – "+esc(sl.why)+(sl.s!=="y"?": bitte mit Hebamme/Kinderarzt besprechen.":""):""}</div>`; } }
    else h+=`<div class="mute">Geburtsgewicht ${bw} g</div>`;
    h+=`<button class="b sm" style="margin-top:8px" onclick="sheetGrowth()">+ Messung</button></div>`; }
  // Tägliche Gaben
  h+=dailyCard();
  // Nächste U
  const nu=nextU(); if(nu) h+=`<div class="card"><h2>NÄCHSTE VORSORGE</h2><b>${nu.n}</b> · ${nu.label}<div class="mute">${fmtDs(nu.from)} – ${fmtDs(nu.to)}</div></div>`;
  h+=`<div class="row"><button class="b sm" onclick="sheetTemp()">🌡️ Temperatur</button><button class="b sm" onclick="sheetMed()">💊 Medikament</button><button class="b sm" onclick="sheetNote()">📝 Notiz</button></div>`;
  return h;
}
function dailyCard(){ const k=dayKey(Date.now()); const d=S.daily[k]||{};
  if(!S.dailyItems.length) return "";
  return `<div class="card" ${mk("d:"+k)}><h2>HEUTE GEGEBEN</h2>${S.dailyItems.map((it,i)=>`<label style="display:flex;align-items:center;gap:10px;font-size:16px;color:var(--ink);margin:6px 0"><input type="checkbox" ${d[it]?"checked":""} onchange="tickDaily(${i},this.checked)"> ${esc(it)}${d[it]?` <span class="mute">${fmtT(d[it])}</span>`:""}</label>`).join("")}</div>`; }
function tickDaily(i,on){ const k=dayKey(Date.now()); S.daily[k]=S.daily[k]||{}; const it=S.dailyItems[i];
  if(!on && S.daily[k][it]){ const m=(SY.meta||{})["d:"+k];
    if(!confirm(it+" (abgehakt um "+fmtT(S.daily[k][it])+(m&&m.by?" von "+m.by:"")+") wirklich wieder als nicht gegeben markieren?")){ render(); return; } }
  if(on) S.daily[k][it]=Date.now(); else delete S.daily[k][it]; save(); render(); }
function sleepSec(from,to){ let t=0; for(const e of S.events) if(e.type==="sleep"&&e.end){ const a=Math.max(e.start,from), b=Math.min(e.end,to); if(b>a) t+=b-a; }
  if(S.active.sleep){ const a=Math.max(S.active.sleep,from); if(to>a) t+=to-a; } return t; }
function avgIntervalMs(from){ const f=mealsIn(from).map(m=>m.start);
  return f.length<2 ? null : (Math.max(...f)-Math.min(...f))/(f.length-1); }
function avgInterval(from){ const f=mealsIn(from).map(m=>m.start);
  if(f.length<2) return "–"; return durMin((Math.max(...f)-Math.min(...f))/(f.length-1)/1000); }
function lastGrowth(field){ for(let i=S.events.length-1;i>=0;i--){ const e=S.events[i]; if(e.type==="growth"&&e[field]) return e; } return null; }
function quickDiaper(w,s){ addEvent({type:"diaper",start:Date.now(),wet:!!w,stool:!!s}); render(); }

/* Verlauf: letzte 3 Tage ausgeklappt, ältere Tage (bis 7 Tage) als Tages-, davor als Wochen-Zusammenfassung – aufklappbar. */
const vOpen = new Set();
const VL_FULL = 3, VL_DAYS = 7;
function sod0(ts){ const d=new Date(ts); d.setHours(0,0,0,0); return d.getTime(); }
function mon0(ts){ const d=new Date(sod0(ts)); d.setDate(d.getDate()-((d.getDay()+6)%7)); return d.getTime(); }
function kw(ts){ const d=new Date(sod0(ts)); d.setDate(d.getDate()+3-((d.getDay()+6)%7)); const j=new Date(d.getFullYear(),0,4); return 1+Math.round(((d-j)/864e5-3+((j.getDay()+6)%7))/7); }
const dm = ts => new Date(ts).toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"});
function vlEvents(){ return S.events.filter(e=>!filter||e.type===filter).slice().reverse(); }
function vlItem(e){ const x=sevEvent(e), rx=rxBubble(e.id);
  return `<div class="item${sevCls(x)}${rx?" has-rx":""}" ${mk("e:"+e.id)} onclick="sheetEdit('${e.id}')"><span class="ic">${TYPES[e.type]?.ic||"•"}</span><span class="t">${fmtT(e.start)}</span><span class="d">${evDesc(e)}${x?"<br>"+sevChip(x):""}</span>${rx}</div>`; }
function vlDayHead(ts){ return `<div class="day">${fmtD(ts)}${birthTs()?" · "+ageText(ts):""}</div>`; }
/* Mahlzeit aus mehreren Einheiten (Brust, Flasche … mit < 30 min Pause) als eine Blase mit den Einheiten darunter */
function vlMeal(m){ const f=m.items.filter(e=>e.type==="feed"), b=m.items.filter(e=>e.type==="bottle");
  const L=f.reduce((a,e)=>a+(e.L||0),0), R=f.reduce((a,e)=>a+(e.R||0),0), ml=b.reduce((a,e)=>a+(+e.ml||0),0), parts=[];
  if(f.length) parts.push(`Stillen ${durMin(L+R)}${L&&R?` (L ${durMin(L)} · R ${durMin(R)})`:""}`);
  if(b.length) parts.push(`Fläschchen ${ml} ml`);
  return `<div class="meal"><div class="mealh"><span class="ic">🍽️</span><span class="t">${fmtT(m.start)}</span><span class="d"><b>Mahlzeit</b> bis ${fmtT(m.end)} · ${m.items.length} Einheiten<br><span class="mute">${parts.join(" · ")}</span></span></div>
    <div class="mealb">${m.items.map(vlItem).join("")}</div></div>`; }
function vlItems(evs, heads){ let h="", last=""; const grp=new Map(), done=new Set();
  for(const m of mealsOf(evs)) if(m.items.length>1) for(const e of m.items) grp.set(e.id, m);
  for(const e of evs){ const m=grp.get(e.id); if(m && done.has(m)) continue;
    const dk=dayKey(e.start); if(heads && dk!==last){ last=dk; h+=vlDayHead(e.start); }
    if(m){ done.add(m); h+=vlMeal(m); } else h+=vlItem(e); }
  return h; }
function vlSum(evs, days){ // kurze Zusammenfassung; bei days>1 Durchschnitt pro Tag
  const c=t=>evs.filter(e=>e.type===t), f=c("feed"), b=c("bottle"), dz=c("diaper"), sl=c("sleep").filter(e=>e.end), t=c("temp").map(e=>num(e.c)).filter(v=>v!=null);
  const per=v=>days>1 ? String(Math.round(v/days*10)/10).replace(".",",") : v, out=[];
  if(f.length||b.length){ const ml=b.reduce((a,e)=>a+(+e.ml||0),0), fs=f.reduce((a,e)=>a+(e.L||0)+(e.R||0),0), mm=mealsOf(evs), sm=mm.filter(m=>m.items.some(e=>e.type==="feed")).length;
    out.push(`🍼 ${per(mm.length)}× Mahlzeit${f.length&&b.length?` (${per(f.length)}× Brust · ${per(b.length)}× Fl.)`:""}${sm?` · Ø ${durMin(fs/sm)}`:""}${ml?` · ${days>1?Math.round(ml/days):ml} ml`:""}`); }
  if(c("pump").length){ const ml=c("pump").reduce((a,e)=>a+(+e.mlL||0)+(+e.mlR||0),0); out.push(`🥛 ${per(c("pump").length)}× abgepumpt${ml?" · "+(days>1?Math.round(ml/days):ml)+" ml":""}`); }
  if(dz.length) out.push(`🧷 ${per(dz.filter(e=>e.wet).length)}× nass · ${per(dz.filter(e=>e.stool).length)}× Stuhl`);
  if(sl.length){ const sec=sl.reduce((a,e)=>a+(e.end-e.start)/1000,0); out.push(`😴 ${durMin(sec/days)} Schlaf`); }
  if(t.length) out.push(`🌡️ ${t.length>1?String(Math.min(...t)).replace(".",",")+"–":""}${String(Math.max(...t)).replace(".",",")} °C`);
  const g=c("growth").filter(e=>e.weight); if(g.length){ const w=g[0].weight, w0=g[g.length-1].weight; out.push(`⚖️ ${w} g${g.length>1&&w!==w0?` (${w>w0?"+":""}${w-w0} g)`:""}`); }
  if(c("med").length) out.push(`💊 ${c("med").length}× ${[...new Set(c("med").map(e=>e.name).filter(Boolean))].slice(0,2).map(esc).join(", ")}`);
  if(c("vacc").length) out.push(`💉 ${c("vacc").map(e=>esc(e.name||"Impfung")).join(", ")}`);
  const ms=c("note").filter(e=>e.milestone), no=c("note").length-ms.length;
  if(ms.length) out.push(`⭐ ${ms.map(e=>esc(e.text)).join(", ")}`);
  if(no) out.push(`📝 ${no} Notiz${no>1?"en":""}`);
  const sev=evs.map(sevEvent).filter(Boolean), rxn=evs.filter(e=>rxBubble(e.id)).length;
  return { html: out.join(" · ") || `${evs.length} Einträge`, sev: sev.length ? worst(...sev) : null, n: sev.length, rx: rxn }; }
function vlGroup(key, label, sub, evs, days){ const s=vlSum(evs, days), open=vOpen.has(key);
  return `<details class="vg${s.sev?sevCls(s.sev):""}" data-g="${key}" ${open?"open":""} ontoggle="vlToggle(this)">
    <summary><span class="vgh"><b>${label}</b>${sub?` <span class="mute">· ${sub}</span>`:""}<span class="vgc mute">${evs.length} Einträge${s.n?` · <span class="sevchip sev-${s.sev.s}">${s.n} auffällig</span>`:""}${s.rx?` · 💬 ${s.rx}`:""}</span></span>
    <span class="vgs">${days>1?"Ø pro Tag: ":""}${s.html}</span></summary>
    <div class="vgb">${open?vlItems(evs, days>1):""}</div></details>`; }
function vlRange(key){ const [k,ts]=key.split(":"), a=+ts, b=k==="w"?a+7*864e5:a+864e5; let lim=sod0(Date.now())-(VL_DAYS-1)*864e5; if(k==="d") lim=Infinity;
  return vlEvents().filter(e=>e.start>=a&&e.start<Math.min(b,lim)); }
function vlToggle(el){ const key=el.dataset.g; if(el.open){ vOpen.add(key); const body=el.querySelector(".vgb"); if(!body.innerHTML) body.innerHTML=vlItems(vlRange(key), key[0]==="w"); if(RO) roStrip(body); }
  else vOpen.delete(key); }
function vVerlauf(){
  let h=`<div class="chips"><button class="chip ${!filter?"on":""}" onclick="setFilter('')">Alle</button>${Object.entries(TYPES).map(([k,t])=>`<button class="chip ${filter===k?"on":""}" onclick="setFilter('${k}')">${t.ic} ${t.n}</button>`).join("")}</div><div class="list">`;
  const evs=vlEvents();
  if(!evs.length) h+=`<p class="mute">Noch keine Einträge.</p>`;
  const today=sod0(Date.now()), full=today-(VL_FULL-1)*864e5, dayLim=today-(VL_DAYS-1)*864e5;
  // 1) letzte 3 Tage komplett
  h+=vlItems(evs.filter(e=>e.start>=full), true);
  // 2) Tage bis eine Woche zurück: Tageszusammenfassung
  const old=evs.filter(e=>e.start<full);
  const days=new Map(), weeks=new Map();
  for(const e of old){ if(e.start>=dayLim){ const k=sod0(e.start); (days.get(k)||days.set(k,[]).get(k)).push(e); }
    else { const k=mon0(e.start); (weeks.get(k)||weeks.set(k,[]).get(k)).push(e); } }
  if(days.size||weeks.size) h+=`<div class="day">Ältere Tage – zum Aufklappen antippen</div>`;
  for(const [k,list] of days) h+=vlGroup("d:"+k, fmtD(k), birthTs()?ageText(k):"", list, 1);
  const b0 = birthTs()!=null ? sod0(birthTs()) : null;
  for(const [k,list] of weeks){ const a=Math.max(k, b0??sod0(list[list.length-1].start)), z=Math.min(k+6*864e5, dayLim-864e5);
    const nd=Math.max(1, Math.round((z-a)/864e5)+1);
    if(nd===1) h+=vlGroup("d:"+sod0(list[0].start), fmtD(list[0].start), b0!=null?ageText(sod0(list[0].start)):"", list, 1);
    else h+=vlGroup("w:"+k, `KW ${kw(k)} · ${dm(a)}–${dm(z)}`, nd<7?nd+" Tage":"", list, nd); }
  if(evs.length && !RO) h+=`<p class="mute">Lange drücken (oder Rechtsklick): wer hat's eingetragen, Reaktion senden.</p>`;
  return h+`</div>`;
}
function setFilter(f){ filter=f; render(); }

function vWachstum(){
  let h=setupHint();
  const bc=birthClass(), c=S.child;
  h+=`<div class="card"><h2>BEI GEBURT (VOIGT)</h2>`;
  if(!c.sex||!c.gaW) h+=`<div class="mute">Geschlecht und SSW fehlen.</div>`;
  else if(bc.src==="fehlt") h+=`<div class="mute">Für ${c.gaW} vollendete SSW sind die Voigt-Tabellen noch nicht hinterlegt (enthalten: 23–${VOIGT_MAX_SSW} SSW).</div>`;
  else h+=`<table><tr><td>Gewicht</td><td>${c.bw?c.bw+" g":"–"}</td><td>${bc.w?pctText(bc.w):"–"}</td></tr><tr><td>Länge</td><td>${c.bl?c.bl+" cm":"–"}</td><td>${bc.l?pctText(bc.l):"–"}</td></tr></table>${bc.cls?`<div class="okbox">Einordnung: <b>${bc.cls}</b> bei ${c.gaW}+${c.gaD||0} SSW</div>`:""}`;
  h+=`</div>`;
  h+=`<div class="chips" style="margin-bottom:8px">${[[3,"0–3 Mo"],[6,"0–6 Mo"],[12,"0–12 Mo"],[24,"0–2 J"],[36,"0–3 J"]].map(([r,l])=>`<button class="chip ${growthRange===r?"on":""}" onclick="growthRange=${r};render()">${l}</button>`).join("")}</div>`;
  for(const [kind,field,title,unit] of [["weight","weight","GEWICHT (Kromeyer-Hauschild)","kg"],["length","length","LÄNGE (Kromeyer-Hauschild)","cm"],["hc","hc","KOPFUMFANG (WHO)","cm"]])
    h+=`<div class="card"><h2>${title}</h2>${chart(kind,field,unit)}</div>`;
  if(isPreterm()) h+=`<p class="mute">Frühgeborenes: Kurven nach korrigiertem Alter (bis 2 Jahre). Vor dem errechneten Termin werden für Gewicht und Länge die Voigt-Werte genutzt.</p>`;
  const ms=S.events.filter(e=>e.type==="growth").slice().reverse();
  h+=`<div class="card"><h2>MESSUNGEN</h2><button class="b pri" style="width:100%" onclick="sheetGrowth()">+ Neue Messung</button>`;
  if(ms.length){ h+=`<table style="margin-top:10px"><tr><th>Datum</th><th>Gewicht</th><th>Länge</th><th>KU</th></tr>`+ms.map(e=>{ const cell=(kind,val,unit)=>{ if(!val) return "–"; const p=pctOf(kind,val,e.start), x=sevPct(p); return `<span class="val${sevCls(x)}"${sevTip(x)}>${val}${unit}</span><br>${pctText(p)}`; };
    const bw=num(S.child.bw), ad=ageDays(e.start), sl=e.weight&&bw&&ad!=null&&ad<=21?sevLoss((e.weight-bw)/bw*100,ad):null;
    return `<tr ${mk("e:"+e.id)} onclick="sheetEdit('${e.id}')"><td>${fmtDs(e.start)}<br><span class="mute">${ageText(e.start)}</span></td><td>${cell("weight",e.weight," g")}${sl?"<br>"+sevChip(sl):""}</td><td>${cell("length",e.length,"")}</td><td>${cell("hc",e.hc,"")}</td></tr>`; }).join("")+`</table>`; }
  h+=`</div><p class="mute">Quellen: Kromeyer-Hauschild et al., Monatsschr Kinderheilkd 2001; Voigt et al. (Frühgeborenenkorrektur, 23–39 SSW); Kopfumfang WHO Child Growth Standards 2006 (KH enthält keinen Kopfumfang). LMS-Parameter aus dem R-Paket childsds.</p>`;
  return h;
}
function chart(kind, field, unit){
  const key=refKey(kind); if(!key) return `<div class="mute">Geschlecht fehlt.</div>`;
  const W=340,H=230,pl=34,pr=26,pt=8,pb=24;
  const pre=isPreterm(); const xmin = (kind!=="hc" && pre) ? Math.max(-(280-gaTotalDays())/365.25*12, -4) : 0; // Monate
  const xmax=growthRange;
  const pts=[]; for(let i=0;i<=80;i++){ const xm=xmin+(xmax-xmin)*i/80; pts.push(xm); }
  const curves={}; let ymin=Infinity,ymax=-Infinity;
  for(const p of [3,10,50,90,97]){ curves[p]=[]; for(const xm of pts){ const l=lmsAt(key,xm/12); if(!l) continue; const y=yOf(Z[p],l); if(!isFinite(y)) continue; curves[p].push([xm,y]); ymin=Math.min(ymin,y); ymax=Math.max(ymax,y);} }
  const meas=S.events.filter(e=>e.type==="growth"&&e[field]).map(e=>{ const a=refAgeYears(e.start); return [a*12, kind==="weight"?e[field]/1000:+e[field], e]; }).filter(m=>m[0]>=xmin-0.01&&m[0]<=xmax+0.01);
  if(kind==="weight"&&num(S.child.bw)){ const a=refAgeYears(birthTs()); if(a!=null&&a*12>=xmin-0.01) meas.unshift([a*12,num(S.child.bw)/1000]); }
  if(kind==="length"&&num(S.child.bl)){ const a=refAgeYears(birthTs()); if(a!=null&&a*12>=xmin-0.01) meas.unshift([a*12,num(S.child.bl)]); }
  if(kind==="hc"&&num(S.child.bhc)){ const a=refAgeYears(birthTs()); if(a!=null&&a>=0) meas.unshift([a*12,num(S.child.bhc)]); }
  for(const m of meas){ ymin=Math.min(ymin,m[1]); ymax=Math.max(ymax,m[1]); }
  if(!isFinite(ymin)) return `<div class="mute">Keine Referenzdaten in diesem Bereich.</div>`;
  const span=ymax-ymin; ymin-=span*0.04; ymax+=span*0.04;
  const X=x=>pl+(x-xmin)/(xmax-xmin)*(W-pl-pr), Y=y=>pt+(1-(y-ymin)/(ymax-ymin))*(H-pt-pb);
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">`;
  const ystep = niceStep((ymax-ymin)/6);
  for(let y=Math.ceil(ymin/ystep)*ystep;y<=ymax;y+=ystep){ s+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--line)"/><text x="${pl-4}" y="${Y(y)+3}" text-anchor="end">${+y.toFixed(1)}</text>`; }
  const xstep = xmax<=3?0.5: xmax<=6?1: xmax<=12?2: xmax<=24?3:6;
  for(let x=Math.ceil(xmin/xstep)*xstep;x<=xmax+1e-9;x+=xstep){ s+=`<line x1="${X(x)}" x2="${X(x)}" y1="${pt}" y2="${H-pb}" stroke="var(--line)"/><text x="${X(x)}" y="${H-pb+13}" text-anchor="middle">${+x.toFixed(1)}</text>`; }
  if(xmin<0) s+=`<line x1="${X(0)}" x2="${X(0)}" y1="${pt}" y2="${H-pb}" stroke="var(--mute)" stroke-dasharray="3 3"/>`;
  s+=`<text x="${W-pr}" y="${H-2}" text-anchor="end">Monate${pre&&kind!=="hc"?" (korr.)":pre?" (korr.)":""}</text><text x="2" y="${pt+8}">${unit}</text>`;
  for(const p of [3,10,50,90,97]){ const c=curves[p]; if(c.length<2) continue;
    s+=`<polyline fill="none" stroke="${p===50?"var(--acc)":"var(--mute)"}" stroke-width="${p===50?1.6:1}" ${p===10||p===90?'stroke-dasharray="4 3"':""} points="${c.map(q=>X(q[0]).toFixed(1)+","+Y(q[1]).toFixed(1)).join(" ")}"/>`;
    const lp=c[c.length-1]; s+=`<text x="${W-pr+2}" y="${Y(lp[1])+3}">${p}</text>`; }
  if(meas.length>1) s+=`<polyline fill="none" stroke="var(--acc2)" stroke-width="2" points="${meas.map(m=>X(m[0]).toFixed(1)+","+Y(m[1]).toFixed(1)).join(" ")}"/>`;
  for(const m of meas) s+=`<circle cx="${X(m[0])}" cy="${Y(m[1])}" r="3.5" fill="var(--acc2)"/>`;
  return s+`</svg>`;
}
function niceStep(r){ const p=Math.pow(10,Math.floor(Math.log10(r))); const f=r/p; return (f<1.5?1:f<3?2:f<7?5:10)*p; }

function vStatistik(){
  const days=[]; const today=startOfDay(Date.now());
  for(let i=6;i>=0;i--){ const a=today-i*864e5, b=a+864e5; const f=evsOf("feed",a,b), bo=evsOf("bottle",a,b), dz=evsOf("diaper",a,b);
    days.push({lab:new Date(a).toLocaleDateString("de-DE",{weekday:"short"}), meals:mealsIn(a,b).length, fmin:f.reduce((s,e)=>s+(e.L||0)+(e.R||0),0)/60,
      L:f.reduce((s,e)=>s+(e.L||0),0)/60, R:f.reduce((s,e)=>s+(e.R||0),0)/60, ml:bo.reduce((s,e)=>s+(+e.ml||0),0),
      wet:dz.filter(e=>e.wet).length, stool:dz.filter(e=>e.stool).length, sleep:sleepSec(a,Math.min(b,Date.now()))/36e5}); }
  const tot=k=>days.reduce((s,d)=>s+d[k],0);
  let h=`<div class="card"><h2>MAHLZEITEN / TAG</h2>${bars(days,"meals")}</div>
  <div class="card"><h2>STILLDAUER / TAG (MIN) · links / rechts</h2>${bars(days,["L","R"])}<div class="mute">7 Tage: links ${Math.round(tot("L"))} min · rechts ${Math.round(tot("R"))} min</div></div>
  <div class="card"><h2>WINDELN / TAG · nass / Stuhl</h2>${bars(days,["wet","stool"])}</div>
  <div class="card"><h2>SCHLAF / TAG (STD)</h2>${bars(days,"sleep",1)}</div>`;
  if(tot("ml")) h+=`<div class="card"><h2>FLÄSCHCHEN / TAG (ML)</h2>${bars(days,"ml")}</div>`;
  const f30=evsOf("feed",Date.now()-30*864e5), m30=mealsIn(Date.now()-30*864e5), sm30=m30.filter(m=>m.items.some(e=>e.type==="feed")).length;
  h+=`<div class="card"><h2>STILLEN, LETZTE 30 TAGE</h2><div class="stat"><div>Mahlzeiten<b>${m30.length}</b><span class="mute">davon ${sm30} mit Stillen</span></div><div>Ø Stilldauer<b>${sm30?durMin(f30.reduce((s,e)=>s+(e.L||0)+(e.R||0),0)/sm30):"–"}</b><span class="mute">je Stillmahlzeit</span></div></div></div>`;
  return h;
}
function bars(days,keys,dec){ keys=Array.isArray(keys)?keys:[keys]; const W=340,H=130,pb=20,pt=14; const bw=(W-10)/days.length;
  const max=Math.max(1,...days.map(d=>keys.reduce((s,k)=>s+d[k],0)));
  const cols=keys.length>1?["var(--l)","var(--r)"]:["var(--acc)"];
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%">`;
  days.forEach((d,i)=>{ let y=H-pb; keys.forEach((k,j)=>{ const h=(d[k]/max)*(H-pb-pt); y-=h; s+=`<rect x="${5+i*bw+bw*0.15}" y="${y}" width="${bw*0.7}" height="${Math.max(0,h)}" rx="3" fill="${cols[j]}"/>`; });
    const t=keys.reduce((s,k)=>s+d[k],0); s+=`<text x="${5+i*bw+bw/2}" y="${y-3}" text-anchor="middle">${dec?t.toFixed(1).replace(".",","):Math.round(t)}</text><text x="${5+i*bw+bw/2}" y="${H-5}" text-anchor="middle">${d.lab}</text>`; });
  return s+`</svg>`; }

/* ===== U-Untersuchungen (Kinder-Richtlinie) ===== */
const US=[["U1","direkt nach der Geburt",0,0,"d"],["U2","3.–10. Lebenstag",2,9,"d"],["U3","4.–5. Lebenswoche",21,34,"d"],["U4","3.–4. Lebensmonat",2,4,"m"],
 ["U5","6.–7. Lebensmonat",5,7,"m"],["U6","10.–12. Lebensmonat",9,12,"m"],["U7","21.–24. Lebensmonat",20,24,"m"],["U7a","34.–36. Lebensmonat",33,36,"m"],
 ["U8","46.–48. Lebensmonat",45,48,"m"],["U9","60.–64. Lebensmonat",59,64,"m"]];
function addM(ts,m){ const d=new Date(ts); const day=d.getDate(); d.setMonth(d.getMonth()+m); if(d.getDate()<day) d.setDate(0); return d.getTime(); }
function uList(){ const b=birthTs(); if(b==null) return []; const b0=startOfDay(b);
  return US.map(([n,label,a,z,u])=>({n,label,from:u==="d"?b0+a*864e5:addM(b0,a),to:u==="d"?b0+z*864e5+864e5-1:addM(b0,z)-1})); }
function nextU(){ const now=Date.now(); return uList().find(u=>!S.uDone[u.n]&&u.to>=now)||null; }

function vMehr(){
  const c=S.child; let h = RO ? kindInfo() : `<div class="card"><h2>KIND</h2>
  <label>Name</label><input id="cName" value="${esc(c.name)}">
  <label>Geschlecht</label><select id="cSex"><option value="">–</option><option value="female" ${c.sex==="female"?"selected":""}>Mädchen</option><option value="male" ${c.sex==="male"?"selected":""}>Junge</option></select>
  <label>Geburt (Datum + Uhrzeit)</label><input id="cBirth" type="datetime-local" value="${esc(c.birth)}">
  <label>Schwangerschaftswoche bei Geburt (vollendete Wochen + Tage)</label><div class="row"><input id="cGaW" type="number" inputmode="numeric" min="22" max="44" value="${esc(c.gaW)}"><input id="cGaD" type="number" inputmode="numeric" min="0" max="6" value="${esc(c.gaD)}"></div>
  <label>Geburtsgewicht (g) · Länge (cm) · Kopfumfang (cm)</label><div class="row"><input id="cBw" inputmode="decimal" value="${esc(c.bw)}" placeholder="g"><input id="cBl" inputmode="decimal" value="${esc(c.bl)}" placeholder="cm"><input id="cBhc" inputmode="decimal" value="${esc(c.bhc)}" placeholder="KU"></div>
  <button class="b pri" style="width:100%;margin-top:12px" onclick="saveChild()">Speichern</button></div>`;
  if(RO && !S.child.birth && !S.events.length && (window.__babyGast||{}).error) return gastHint();
  // U
  const ul=uList(); const now=Date.now();
  h+=`<div class="card"><h2>VORSORGE (U-UNTERSUCHUNGEN)</h2>`+(ul.length?ul.map(u=>{ const d=S.uDone[u.n]; const st=d?`<span class="pill done">erledigt ${fmtDs(d)}</span>`: now>=u.from&&now<=u.to?`<span class="pill now">jetzt fällig</span>`: now>u.to&&u.n!=="U1"?`<span class="pill late">überfällig?</span>`:"";
    return `<div class="u"><span class="n">${u.n}</span><span class="w">${u.label}<br><span class="mute">${fmtDs(u.from)} – ${fmtDs(u.to)}</span> ${st}</span><input type="checkbox" ${d?"checked":""} onchange="uTick('${u.n}',this.checked)"></div>`; }).join("")+`<p class="mute">Zeiträume laut Kinder-Richtlinie des G-BA; es gelten zusätzlich Toleranzzeiten. Termin bitte mit der Praxis abstimmen.</p>`:`<div class="mute">Geburtsdatum fehlt.</div>`)+`</div>`;
  // Impfungen
  const vs=S.events.filter(e=>e.type==="vacc");
  h+=`<div class="card"><h2>IMPFUNGEN</h2>${vs.length?vs.map(e=>`<div class="item" ${mk("e:"+e.id)} onclick="sheetEdit('${e.id}')"><span class="t" style="width:80px">${fmtDs(e.start)}</span><span class="d">${esc(e.name)}</span></div>`).join(""):`<div class="mute">Noch keine eingetragen. Maßgeblich ist der Impfpass bzw. der aktuelle STIKO-Kalender.</div>`}<button class="b sm" style="margin-top:8px" onclick="sheetVacc()">+ Impfung</button></div>`;
  // tägliche Gaben
  if(!RO) h+=`<div class="card"><h2>TÄGLICHE GABEN (HÄKCHEN)</h2>${S.dailyItems.map((it,i)=>`<div class="u"><span class="w">${esc(it)}</span><button class="b sm" onclick="delDaily(${i})">entfernen</button></div>`).join("")}
  <div class="row" style="margin-top:8px"><input id="newDaily" placeholder="z. B. Fluorid"><button class="b sm" style="flex:0 0 auto" onclick="addDaily()">+ hinzufügen</button></div></div>`;
  // Meilensteine
  if(RO){ const ms=S.events.filter(e=>e.type==="note"&&e.milestone);
    h+=`<div class="card"><h2>MEILENSTEINE</h2>${ms.length?ms.map(e=>`<div class="item"><span class="t" style="width:80px">${fmtDs(e.start)}</span><span class="d">${esc(e.text)}</span></div>`).join(""):`<div class="mute">Noch keine.</div>`}</div>`;
    return h+`<p class="mute">Nur-Lese-Ansicht. Perzentilen und Hinweise ersetzen keine ärztliche Beurteilung.</p>`; }
  const ms=S.events.filter(e=>e.type==="note"&&e.milestone);
  h+=`<div class="card"><h2>MEILENSTEINE</h2>${ms.length?ms.map(e=>`<div class="item" ${mk("e:"+e.id)} onclick="sheetEdit('${e.id}')"><span class="t" style="width:80px">${fmtDs(e.start)}</span><span class="d">${esc(e.text)}</span></div>`).join(""):`<div class="mute">Noch keine.</div>`}<button class="b sm" style="margin-top:8px" onclick="sheetNote(true)">+ Meilenstein</button></div>`;
  // Erinnerungen
  h+=remCard();
  // Gast-Zugang
  h+=shareCard();
  // Daten
  h+=connCard();
  h+=`<div class="card"><h2>DATEN</h2><div class="mute">${S.events.length} Einträge · letzte Sicherung: ${S.lastExport?fmtD(S.lastExport)+" "+fmtT(S.lastExport):"noch nie"}<br>Alles wird in Home Assistant gespeichert (Teil jeder HA-Sicherung) und auf allen Geräten abgeglichen. Ohne Verbindung bleibt es auf diesem Gerät und wird später nachgereicht.</div>
  <div class="row" style="margin-top:10px"><button class="b" onclick="exportJSON()">💾 Sicherung speichern</button><button class="b" onclick="$('#importFile').click()">📂 Sicherung laden</button></div>
  <div class="row" style="margin-top:8px"><button class="b sm" onclick="exportCSV()">CSV-Export (Excel)</button><button class="b sm danger" onclick="wipe()">Alles löschen</button></div></div>
  <p class="mute">Perzentilen und Hinweise ersetzen keine ärztliche Beurteilung.</p>`;
  return h;
}
function saveChild(){ const c=S.child; c.name=$("#cName").value.trim(); c.sex=$("#cSex").value; c.birth=$("#cBirth").value;
  c.gaW=$("#cGaW").value; c.gaD=$("#cGaD").value; c.bw=$("#cBw").value.trim(); c.bl=$("#cBl").value.trim().replace(",","."); c.bhc=$("#cBhc").value.trim().replace(",",".");
  save(); render(); }
function uTick(n,on){ if(on) S.uDone[n]=Date.now(); else delete S.uDone[n]; save(); render(); }
function addDaily(){ const v=$("#newDaily").value.trim(); if(v&&!S.dailyItems.includes(v)){ S.dailyItems.push(v); save(); render(); } }
function delDaily(i){ S.dailyItems.splice(i,1); save(); render(); }

/* ===== Export / Import ===== */
function download(name, text, type){ const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([text],{type})); a.download=name; document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000); }
function exportJSON(){ S.lastExport=Date.now(); save(); download("baby-tagebuch-"+dayKey(Date.now())+".json", JSON.stringify(S,null,1), "application/json"); render(); }
function exportCSV(){ const rows=[["Datum","Uhrzeit","Typ","Details","Ende","Links_s","Rechts_s","ml","Gewicht_g","Laenge_cm","KU_cm","Temp_C"]];
  for(const e of S.events) rows.push([fmtDs(e.start),fmtT(e.start),TYPES[e.type]?.n||e.type,evDesc(e).replace(/<[^>]+>/g,""),e.end?fmtT(e.end):"",e.L||"",e.R||"",e.ml||((+e.mlL||0)+(+e.mlR||0))||"",e.weight||"",e.length||"",e.hc||"",e.c||""]);
  download("baby-tagebuch-"+dayKey(Date.now())+".csv","﻿"+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(";")).join("\n"),"text/csv"); }
$("#importFile").addEventListener("change", ev=>{ const f=ev.target.files[0]; if(!f) return; const r=new FileReader();
  r.onload=()=>{ try{ const d=JSON.parse(r.result); if(!d||!Array.isArray(d.events)) throw 0;
      if(confirm("Sicherung mit "+d.events.length+" Einträgen laden? Die aktuellen Daten werden ersetzt.")){ S=Object.assign(DEF(),d); save(); render(); } }
    catch(e){ alert("Die Datei ist keine gültige Sicherung."); } ev.target.value=""; }; r.readAsText(f); });
function wipe(){ if(confirm("Wirklich ALLE Daten löschen – auf allen Geräten?") && confirm("Sicher? Das lässt sich nicht rückgängig machen (außer mit einer Sicherung).")){ S=DEF(); save(); render(); } }

/* ===== Eingabe-Dialoge ===== */
let sheetOpenedAt=0;
function openSheet(html){ $("#sheet").innerHTML=html; $("#sheetBg").classList.add("open"); sheetOpenedAt=Date.now(); }
function closeSheet(){ $("#sheetBg").classList.remove("open"); }
// Klick direkt nach dem Öffnen (Finger noch vom langen Drücken auf dem Hintergrund) schließt nicht
$("#sheetBg").addEventListener("click",e=>{ if(e.target.id==="sheetBg" && Date.now()-sheetOpenedAt>700) closeSheet(); });
const timeField = (ts,id="fStart",lab="Zeitpunkt") => `<label>${lab}</label><input id="${id}" type="datetime-local" value="${toInput(ts)}">`;
const btns = (saveFn, delId) => `<div class="row" style="margin-top:14px">${delId?`<button class="b danger" onclick="delEvent('${delId}')">Löschen</button>`:""}<button class="b" onclick="closeSheet()">Abbrechen</button><button class="b pri" onclick="${saveFn}">Speichern</button></div>`;
function readStart(){ const t=fromInput($("#fStart").value); if(!isFinite(t)){ alert("Bitte Zeitpunkt angeben."); return null; } return t; }

function formFields(e){
  switch(e.type){
    case "feed": return timeField(e.start,"fStart","Beginn")+`<label>Minuten links · rechts</label><div class="row"><input id="fL" inputmode="decimal" value="${e.L?+(e.L/60).toFixed(1):""}"><input id="fR" inputmode="decimal" value="${e.R?+(e.R/60).toFixed(1):""}"></div>
      <label>Zuletzt angelegt</label><select id="fLast"><option value="L" ${e.last==="L"?"selected":""}>links</option><option value="R" ${e.last==="R"?"selected":""}>rechts</option></select><label>Notiz</label><input id="fNote" value="${esc(e.note)}">`;
    case "bottle": return timeField(e.start)+`<label>Menge (ml)</label><input id="fMl" inputmode="numeric" value="${esc(e.ml)}"><label>Trinkdauer (min, optional)</label><input id="fBDur" inputmode="numeric" value="${e.dur?Math.round(e.dur/60):""}"><label>Inhalt</label><select id="fKind">${["Muttermilch","Pre-Nahrung","1er-Nahrung","Sonstiges"].map(k=>`<option ${e.kind===k?"selected":""}>${k}</option>`).join("")}</select>`;
    case "pump": return timeField(e.start)+`<label>ml links · rechts</label><div class="row"><input id="fMlL" inputmode="numeric" value="${esc(e.mlL)}"><input id="fMlR" inputmode="numeric" value="${esc(e.mlR)}"></div>`;
    case "diaper": return timeField(e.start)+`<label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px"><input type="checkbox" id="fWet" ${e.wet?"checked":""}> nass</label><label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px"><input type="checkbox" id="fStool" ${e.stool?"checked":""}> Stuhl</label>
      <label>Stuhlfarbe</label><select id="fColor" onchange="colorAlert()"><option value="">–</option>${Object.entries(STOOL).map(([k,v])=>`<option value="${k}" ${e.color===k?"selected":""}>${v}</option>`).join("")}</select><div id="colorAlert"></div>`;
    case "sleep": return timeField(e.start,"fStart","Eingeschlafen")+timeField(e.end||Date.now(),"fEnd","Aufgewacht");
    case "growth": return timeField(e.start,"fStart","Datum")+`<label>Gewicht (g)</label><input id="fW" inputmode="numeric" value="${esc(e.weight)}"><label>Länge (cm)</label><input id="fLen" inputmode="decimal" value="${esc(e.length)}"><label>Kopfumfang (cm)</label><input id="fHc" inputmode="decimal" value="${esc(e.hc)}">`;
    case "temp": return timeField(e.start)+`<label>Temperatur (°C)</label><input id="fC" inputmode="decimal" value="${esc(e.c)}"><label>Messart</label><select id="fMeth">${["rektal","axillär","Ohr","Stirn"].map(k=>`<option ${e.method===k?"selected":""}>${k}</option>`).join("")}</select>`;
    case "med": return timeField(e.start)+`<label>Medikament</label><input id="fName" value="${esc(e.name)}"><label>Dosis</label><input id="fDose" value="${esc(e.dose)}">`;
    case "vacc": return timeField(e.start,"fStart","Datum")+`<label>Impfung / Impfstoff</label><input id="fName" value="${esc(e.name)}">`;
    case "note": return timeField(e.start)+`<label>Text</label><textarea id="fText" rows="3">${esc(e.text)}</textarea><label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px"><input type="checkbox" id="fMile" ${e.milestone?"checked":""}> Meilenstein</label>`;
  }
}
function readForm(e){
  const t=readStart(); if(t==null) return false; e.start=t;
  const v=id=>$("#"+id).value.trim();
  switch(e.type){
    case "feed": { const L=num(v("fL"))||0, R=num(v("fR"))||0; e.L=Math.round(L*60); e.R=Math.round(R*60); e.end=e.start+(e.L+e.R)*1000; e.last=v("fLast"); e.note=v("fNote"); break; }
    case "bottle": { e.ml=num(v("fMl")); e.kind=v("fKind"); const m=num(v("fBDur"));
      if(m!=null&&m>0){ const nd=Math.round(m*60); // Ende vom Timer (mit Pausen) behalten, außer die Dauer wurde geändert
        if(e.end==null || Math.round((e.dur||0)/60)!==Math.round(m) || e.end<e.start) e.end=e.start+nd*1000; if(Math.round((e.dur||0)/60)!==Math.round(m)) e.dur=nd; }
      else { delete e.dur; delete e.end; } break; }
    case "pump": e.mlL=num(v("fMlL")); e.mlR=num(v("fMlR")); break;
    case "diaper": e.wet=$("#fWet").checked; e.stool=$("#fStool").checked; e.color=v("fColor"); if(e.color) e.stool=true; break;
    case "sleep": { const en=fromInput(v("fEnd")); if(!isFinite(en)||en<=e.start){ alert("Ende muss nach dem Beginn liegen."); return false; } e.end=en; break; }
    case "growth": e.weight=num(v("fW")); e.length=num(v("fLen")); e.hc=num(v("fHc"));
      if(!e.weight&&!e.length&&!e.hc){ alert("Bitte mindestens einen Wert eintragen."); return false; }
      if(e.weight&&e.weight<100){ if(confirm("Gewicht in kg eingegeben? In Gramm umrechnen?")) e.weight=Math.round(e.weight*1000); } break;
    case "temp": e.c=num(v("fC")); e.method=v("fMeth"); if(e.c==null){ alert("Bitte Temperatur eintragen."); return false; } break;
    case "med": e.name=v("fName"); e.dose=v("fDose"); if(!e.name){ alert("Bitte Medikament eintragen."); return false; } break;
    case "vacc": e.name=v("fName"); if(!e.name){ alert("Bitte Impfung eintragen."); return false; } break;
    case "note": e.text=v("fText"); e.milestone=$("#fMile").checked; if(!e.text){ alert("Bitte Text eintragen."); return false; } break;
  }
  return true;
}
let draft=null;
function sheetNew(type, init={}, title){ draft=Object.assign({type,start:Date.now()},init);
  openSheet(`<h3>${TYPES[type].ic} ${title||TYPES[type].n}</h3>${formFields(draft)}${btns("saveDraft()")}`); if(type==="diaper") colorAlert(); }
function saveDraft(){ if(!readForm(draft)) return; const e=draft;
  if(e.fromTimer){ delete e.fromTimer; S.active.bottle=null; if(e.end!=null && e.end<e.start) e.end=e.start; }
  addEvent(e); closeSheet(); render(); afterSave(e); }
function afterSave(e){
  if(e.type==="temp" && e.c>=38){ const ad=ageDays(e.start); setTimeout(()=>alert(ad!=null&&ad<91?"Fieber (≥ 38 °C) bei einem Säugling unter 3 Monaten: bitte umgehend ärztlich abklären.":"Fieber ≥ 38 °C eingetragen. Bei Trinkschwäche, Teilnahmslosigkeit oder Sorgen ärztlich abklären."),50); }
  if(e.type==="diaper" && STOOL_ALERT[e.color]) setTimeout(()=>alert(STOOL_ALERT[e.color]),50);
}
function colorAlert(){ const el=$("#colorAlert"); if(!el) return; const c=$("#fColor").value; el.innerHTML=STOOL_ALERT[c]?`<div class="warnbox">${STOOL_ALERT[c]}</div>`:""; }
function sheetEdit(id){ const e=S.events.find(x=>x.id===id); if(!e) return; draft=JSON.parse(JSON.stringify(e));
  openSheet(`<h3>${TYPES[e.type]?.ic||""} ${TYPES[e.type]?.n||e.type} bearbeiten</h3>${formFields(draft)}${btns("saveEdit()",id)}`); if(e.type==="diaper") colorAlert(); }
function saveEdit(){ if(!readForm(draft)) return; const i=S.events.findIndex(x=>x.id===draft.id); if(i>=0) S.events[i]=draft; S.events.sort((a,b)=>a.start-b.start); save(); closeSheet(); render(); afterSave(draft); }
function delEvent(id){ if(!confirm("Eintrag löschen?")) return; S.events=S.events.filter(e=>e.id!==id); if(S.rx) delete S.rx[id]; save(); closeSheet(); render(); }
const sheetFeedManual=()=>sheetNew("feed",{start:Date.now()-15*60000,last:nextSide()==="L"?"R":"L"},"Stillen nachtragen");
const sheetBottle=()=>sheetNew("bottle",{kind:"Muttermilch"});
const sheetPump=()=>sheetNew("pump");
const sheetDiaper=s=>sheetNew("diaper",{wet:!s,stool:!!s});
const sheetSleep=()=>sheetNew("sleep",{start:Date.now()-60*60000,end:Date.now()},"Schlaf nachtragen");
const sheetGrowth=()=>sheetNew("growth");
const sheetTemp=()=>sheetNew("temp",{method:"rektal"});
const sheetMed=()=>sheetNew("med");
const sheetVacc=()=>sheetNew("vacc");
const sheetNote=m=>sheetNew("note",{milestone:!!m},m?"Meilenstein":"Notiz");

/* ===== Start ===== */
function go(v){ view=v; window.scrollTo(0,0); render(); }
document.querySelectorAll("nav button").forEach(b=>b.addEventListener("click",()=>go(b.dataset.v)));
$("#nightBtn").addEventListener("click",()=>{ S.settings.night=!S.settings.night; save(); render(); });
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible"){ scheduleSync(0); render(); } });
window.addEventListener("online",()=>scheduleSync(0));
window.__babyOnHass = () => { subscribe(); if(online!==true) scheduleSync(0); };
setInterval(()=>{ if(document.visibilityState!=="hidden") sync(); }, (window.__babyApi&&window.__babyApi.poll)||60000);
setInterval(()=>{ if(view==="heute" && document.visibilityState!=="hidden") softRender(); }, 60000);
if(RO){ const mb = document.querySelector('nav button[data-v="mehr"]'); if(mb) mb.innerHTML = "<span>ℹ️</span>Info"; }
load(); if(!RO) setupPress(); render(); updSync(); subscribe(); sync();

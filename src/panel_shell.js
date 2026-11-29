class BabyTagebuchPanel extends HTMLElement {
  set hass(h) {
    window.__babyHass = h;
    if (!this._started) { if (this.isConnected) this._start(); }
    else if (window.__babyOnHass) window.__babyOnHass(h);
  }
  connectedCallback() { if (!this._started && window.__babyHass) this._start(); }
  set narrow(v) {} set panel(v) {} set route(v) {}
  _start() {
    this._started = true;
    window.__babyApi = {
      kind: "panel",
      ready: () => !!window.__babyHass,
      needsLogin: () => false,
      sync: (p) => window.__babyHass.callWS(Object.assign({ type: "baby_tagebuch/sync" }, p)),
      subscribe: (cb) => window.__babyHass.connection.subscribeMessage(cb, { type: "baby_tagebuch/subscribe" }),
      info: () => window.__babyHass.callWS({ type: "baby_tagebuch/info" }),
      call: (cmd, d) => window.__babyHass.callWS(Object.assign({ type: "baby_tagebuch/cmd", cmd: cmd }, d || {})),
    };
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    if (!document.querySelector("meta[name=viewport]")) { const m = document.createElement("meta"); m.name = "viewport"; m.content = "width=device-width,initial-scale=1,viewport-fit=cover"; document.head.appendChild(m); }
    this.innerHTML = BODY;
    const s = document.createElement("script"); s.textContent = APP; document.body.appendChild(s);
  }
}
if (!customElements.get("baby-tagebuch-panel")) customElements.define("baby-tagebuch-panel", BabyTagebuchPanel);

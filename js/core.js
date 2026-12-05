/* Planner — core: helpers, state, data store adapter, identity & roles, activity log, charts, UI primitives */
(function () {
  'use strict';
  const PC = window.PC;

  /* ---------- DOM & templating (values escaped unless produced by html``) ---------- */
  class Raw { constructor(s) { this.__raw = s; } toString() { return this.__raw; } }
  const raw = s => new Raw(String(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const part = v => (v == null || v === false) ? '' : (v instanceof Raw ? v.__raw : Array.isArray(v) ? v.map(part).join('') : esc(v));
  function html(strs, ...vals) { let o = ''; for (let i = 0; i < strs.length; i++) { o += strs[i]; if (i < vals.length) o += part(vals[i]); } return new Raw(o); }
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const on = (el, ev, sel, fn) => el.addEventListener(ev, e => { const t = e.target.closest(sel); if (t && el.contains(t)) fn(e, t); });

  /* ---------- formatting (Latin digits for all figures) ---------- */
  const ok = v => v != null && Number.isFinite(v);
  const fmt = (v, d = 0) => !ok(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (v, d = 1) => !ok(v) ? '—' : fmt(v, d) + '%';
  const sec = v => !ok(v) ? '—' : Math.round(v) + (S.lang === 'ar' ? ' ث' : 's');
  const sgn = (v, d = 0) => !ok(v) ? '—' : (v > 0 ? '+' : '') + fmt(v, d);
  const fmtDate = (d, withDay) => { if (!d) return '—'; const [y, m, dd] = d.split('-'); const s = dd + '/' + m + '/' + y; return withDay ? I18N.days[S.lang][PC.dow(d)] + ' ' + s : s; };
  const fmtMonth = m => { const [y, mm] = m.split('-'); return I18N.months[S.lang][+mm - 1] + ' ' + y; };

  /* ---------- defaults & state ---------- */
  const DEF = {
    slTgt: 90, slT: 20, abTgt: 5, ahtTgt: 180, asaTgt: 20, accTgt: 95,
    occ: 85, shrink: 25, netHrs: 24, shiftHrs: 4.5, breakN: 2, breakMin: 15, hcTotal: 362,
    weekStart: 0, histMonths: 6, dateOrder: 'MDY',
    rag: { sl: 5, ab: 3, aht: 10, acc: 5, gap: 5 },
    rtm: { slAlert: 85, abAlert: 5, dev: 15 },
    queues: { 'Arabic Skill': { camp: 'Arabic', lang: 'Arabic', ch: 'Inbound' } },
    lists: { campaigns: ['Arabic'], languages: ['Arabic', 'Kurdish', 'English'], regions: ['BGD', 'EBL', 'SUL', 'BSR'], channels: ['Inbound', 'Social Media', 'Functions'] },
    appUrl: '', adminUser: 'Kamaran.ramadhan',
  };
  const S = window.S = {
    lang: 'ar', cfg: clone(DEF), days: new Map(), ver: 0, hc: null, users: {}, reqs: {}, imports: [], notes: [],
    me: null, plat: { edit: false, write: null }, ui: {}, ready: false, lastDate: null, firstDate: null, queues: [], hasDemo: false, hasReal: false,
  };
  function uiState(key, defs) { const o = S.ui[key] || (S.ui[key] = {}); for (const k in defs) if (!(k in o)) o[k] = defs[k]; return o; }
  window.uiState = uiState;
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function deepMerge(base, add) { const o = clone(base); if (!add) return o; for (const k in add) { if (add[k] && typeof add[k] === 'object' && !Array.isArray(add[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) o[k] = deepMerge(o[k], add[k]); else if (add[k] !== undefined) o[k] = add[k]; } return o; }
  try { const l = localStorage.getItem('plnner-lang'); if (l === 'en' || l === 'ar') S.lang = l; } catch (e) { /* storage unavailable */ }

  /* ---------- i18n ---------- */
  function t(key, vars) {
    let s = (I18N[S.lang] && I18N[S.lang][key]) || (I18N.en[key]) || key;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }

  /* ---------- local fallback store (used only when the shared database is unavailable) ---------- */
  const LocalDB = (() => {
    let data = {};
    try { data = JSON.parse(localStorage.getItem('plnner-local') || '{}'); } catch (e) { data = {}; }
    const subs = new Set();
    const save = () => { try { localStorage.setItem('plnner-local', JSON.stringify(data)); } catch (e) { /* quota */ } };
    const notify = () => setTimeout(() => subs.forEach(f => f()), 0);
    const snap = p => ({ id: p.split('/').pop(), exists: p in data, data: () => (p in data ? clone(data[p]) : undefined), metadata: { fromCache: false, hasPendingWrites: false } });
    const cmp = (a, op, b) => op === '==' ? a === b : op === '!=' ? a !== b : op === '>=' ? a >= b : op === '<=' ? a <= b : op === '>' ? a > b : op === '<' ? a < b : op === 'in' ? b.includes(a) : true;
    function docRef(p) {
      return {
        id: p.split('/').pop(), path: p,
        get: async () => snap(p),
        set: async d => { data[p] = clone(d); save(); notify(); },
        update: async d => { if (!(p in data)) throw { code: 'invalid_argument', message: 'missing' }; data[p] = deepMerge(data[p], d); save(); notify(); },
        delete: async () => { delete data[p]; save(); notify(); },
        onSnapshot(next) { const f = () => next(snap(p)); subs.add(f); setTimeout(f, 0); return () => subs.delete(f); },
        collection: c => colRef(p + '/' + c),
      };
    }
    function colRef(p, filters, ord, lim) {
      filters = filters || []; const depth = p.split('/').length + 1;
      const run = () => {
        let docs = Object.keys(data).filter(k => k.startsWith(p + '/') && k.split('/').length === depth).sort().map(snap);
        for (const [f, op, v] of filters) docs = docs.filter(d => cmp(d.data()[f], op, v));
        if (ord) docs.sort((a, b) => { const x = a.data()[ord[0]], y = b.data()[ord[0]]; return (x < y ? -1 : x > y ? 1 : 0) * (ord[1] === 'desc' ? -1 : 1); });
        if (lim) docs = docs.slice(0, lim);
        return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false } };
      };
      return {
        path: p, doc: id => docRef(p + '/' + (id || Math.random().toString(36).slice(2, 12))),
        add: async d => { const r = docRef(p + '/' + Math.random().toString(36).slice(2, 12)); await r.set(d); return r; },
        where: (f, op, v) => colRef(p, [...filters, [f, op, v]], ord, lim), orderBy: (f, dir) => colRef(p, filters, [f, dir], lim), limit: n => colRef(p, filters, ord, n),
        get: async () => run(),
        onSnapshot(next) { const f = () => next(run()); subs.add(f); setTimeout(f, 0); return () => subs.delete(f); },
      };
    }
    return { doc: docRef, collection: colRef };
  })();

  /* ---------- store adapter: Claude shared db now; a Supabase adapter replaces this in production ---------- */
  const locks = new Map();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function retry(fn) {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) {
        const c = errCode(e);
        if (c === 'unavailable' && i < 1) { await sleep(400 + Math.random() * 600); continue; }
        if (c === 'resource_exhausted' && i < 4) { await sleep(1200 * (i + 1)); continue; }
        throw e;
      }
    }
  }
  /* Firestore adapter exposing the same small API the views use (doc/collection, get/set/update/delete/onSnapshot) */
  function FireDB(fs) {
    const F = window.FB;
    const wrapDoc = s => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata });
    const wrapQ = q => ({ docs: q.docs.map(wrapDoc), size: q.size, empty: q.empty, metadata: q.metadata, docChanges: () => q.docChanges() });
    function docRef(path) {
      const r = F.doc(fs, path);
      return {
        id: r.id, path,
        get: async () => wrapDoc(await F.getDoc(r)),
        set: d => F.setDoc(r, d),
        update: d => F.updateDoc(r, d),
        delete: () => F.deleteDoc(r),
        onSnapshot: (next, err) => F.onSnapshot(r, { includeMetadataChanges: false }, s => next(wrapDoc(s)), err),
        collection: c => colRef(path + '/' + c),
      };
    }
    function colRef(path, cons) {
      cons = cons || [];
      const base = F.collection(fs, path), q = () => cons.length ? F.query(base, ...cons) : base;
      return {
        path,
        doc: id => docRef(id ? path + '/' + id : F.doc(base).path),
        add: async d => { const r = await F.addDoc(base, d); return docRef(r.path); },
        where: (f, op, v) => colRef(path, [...cons, F.where(f, op, v)]),
        orderBy: (f, dir) => colRef(path, [...cons, F.orderBy(f, dir || 'asc')]),
        limit: n => colRef(path, [...cons, F.limit(n)]),
        get: async () => wrapQ(await F.getDocs(q())),
        onSnapshot: (next, err) => F.onSnapshot(q(), s => next(wrapQ(s)), err),
      };
    }
    return { doc: docRef, collection: colRef };
  }
  const errCode = e => { const c = e && e.code ? String(e.code).replace(/^firestore\//, '') : ''; return c === 'resource-exhausted' ? 'resource_exhausted' : c === 'permission-denied' ? 'permission_denied' : c; };
  const Store = window.Store = {
    mode: null, db: null, auth: null, user: null, fs: null,
    async init() {
      const C = window.PLANNER_CONFIG, training = /[?&]training=1/.test(location.search);
      if (!training && C && C.firebase && window.FB) {
        const F = window.FB, app = F.initializeApp(C.firebase);
        let fs;
        try { fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
        catch (e) { fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.memoryLocalCache() }); }
        this.fs = fs; this.db = FireDB(fs); this.auth = F.getAuth(app); this.auth.languageCode = S.lang; this.mode = 'firebase';
      } else { this.mode = 'local'; this.db = LocalDB; this.training = training; }
    },
    serial(path, fn) { const prev = locks.get(path) || Promise.resolve(); const p = prev.then(fn, fn); locks.set(path, p.catch(() => {})); return p; },
    set(p, d) { return this.serial(p, () => retry(() => this.db.doc(p).set(d))); },
    update(p, d) { return this.serial(p, () => retry(() => this.db.doc(p).update(d))); },
    del(p) { return this.serial(p, () => retry(() => this.db.doc(p).delete())); },
    async get(p) { const s = await retry(() => this.db.doc(p).get()); return s.exists ? s.data() : null; },
    async list(colPath) { const s = await retry(() => this.db.collection(colPath).get()); return s.docs.map(d => Object.assign({ _id: d.id }, d.data())); },
    watchDoc(p, cb, err) { return this.db.doc(p).onSnapshot(s => cb(s.exists ? s.data() : null, s), err || (e => console.warn(p, e))); },
    watchQuery(q, cb, err) { return q.onSnapshot(s => cb(s.docs.map(d => Object.assign({ _id: d.id }, d.data())), s), err || (e => console.warn('query', e))); },
    col(p) { return this.db.collection(p); },
  };
  const docId = s => String(s).replace(/[^A-Za-z0-9_\-.~:@+]/g, '-').slice(0, 60) + '~' + hash(s);
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

  /* ---------- identity & roles ---------- */
  const ROLES = ['admin', 'planner', 'rta', 'exec'];
  const PERMS = {
    planner: ['import', 'edit', 'cap.save', 'settings', 'hc.edit', 'rtm.edit', 'notes', 'export'],
    rta: ['rtm.edit', 'notes', 'import.rtm', 'export'],
    exec: ['export'],
  };
  async function initIdentity(fbUser) {
    if (Store.mode === 'firebase' && fbUser) {
      S.me = { uid: fbUser.uid, name: fbUser.displayName || '', email: fbUser.email || '', verified: !!fbUser.emailVerified };
      S.isAdminEmail = !!(window.PLANNER_CONFIG && (fbUser.email || '').toLowerCase() === String(window.PLANNER_CONFIG.adminEmail).toLowerCase());
      S.plat = { edit: true, write: true };
    } else { S.me = { uid: 'local', name: t('localUser'), email: '', verified: true }; S.isAdminEmail = true; S.plat = { edit: true, write: true }; S.localAdmin = true; }
  }
  function myRole() {
    if (S.localAdmin) return 'admin';
    const u = S.me && S.users[S.me.uid];
    return (u && u.status === 'active' && ROLES.includes(u.role)) ? u.role : null;
  }
  Object.defineProperty(S, 'owner', { get() { return myRole() === 'admin'; }, configurable: true });
  function can(p) { const r = myRole(); if (!r) return false; if (r === 'admin' || p === 'view') return true; return (PERMS[r] || []).includes(p); }
  async function profiles(ids) { const out = {}; ids.forEach(id => { const u = S.users[id]; out[id] = (u && (u.name || u.username || u.email)) || ''; }); return out; }
  const userLabel = (uid, names) => { const u = S.users[uid]; return (names && names[uid]) || (u && (u.username || u.name || u.email)) || (uid === S.me.uid ? (S.me.name || S.me.email || t('you')) : (String(uid).startsWith('legacy-') ? t('legacyUser') : t('someone'))); };

  /* ---------- activity log: one document per person per day ---------- */
  let logChain = Promise.resolve();
  function logAct(act, what, extra) {
    if (!S.me) return;
    const d = PC.todayLocal(), path = 'log/' + S.me.uid + '/d/' + d;
    const e = Object.assign({ at: new Date().toISOString(), act, what: String(what || '').slice(0, 300), user: (S.users[S.me.uid] || {}).username || S.me.name || '' }, extra || {});
    logChain = logChain.then(async () => {
      const cur = await Store.get(path).catch(() => null);
      const arr = (cur && Array.isArray(cur.e)) ? cur.e.slice() : [];
      arr.push(e); if (arr.length > 800) arr.splice(0, arr.length - 800);
      await Store.set(path, { uid: S.me.uid, d, e: arr });
    }).catch(err => console.warn('log failed', err));
    return logChain;
  }

  /* ---------- derived data ---------- */
  function rebuildIndex() {
    let last = null, first = null, demo = false, real = false; const qs = new Set();
    for (const doc of S.days.values()) {
      qs.add(doc.q); if (doc.demo) demo = true; else real = true;
      if (doc.c && doc.c.vol && doc.c.vol.some(v => v != null)) { if (!last || doc.d > last) last = doc.d; if (!first || doc.d < first) first = doc.d; }
    }
    S.lastDate = last; S.firstDate = first; S.queues = [...qs].sort(); S.hasDemo = demo; S.hasReal = real; S.ver++;
  }
  function qmeta(q) { return (S.cfg.queues && S.cfg.queues[q]) || {}; }
  /** set of queues that match a filter {q, camp, lang}; null = all */
  function queueSet(f) {
    if (!f || (!f.q && !f.camp && !f.lang)) return null;
    return new Set(S.queues.filter(q => (!f.q || q === f.q) && (!f.camp || qmeta(q).camp === f.camp) && (!f.lang || qmeta(q).lang === f.lang)));
  }
  function recs(f) { return PC.flatten(S.days.values(), { from: f.from, to: f.to, queues: queueSet(f), h0: f.h0, h1: f.h1 }); }
  function byKey() { return S.days.size ? new Map([...S.days.values()].map(d => [d.q + '|' + d.d, d])) : new Map(); }

  /* ---------- lazy script loader ---------- */
  const loaded = {};
  function loadScript(src) {
    if (!loaded[src]) loaded[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('load ' + src)); }; document.head.appendChild(s); });
    return loaded[src];
  }

  /* ---------- toasts & modal ---------- */
  function toast(msg, err) {
    const box = $('#toasts'); if (!box) return;
    const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = msg; box.appendChild(el);
    setTimeout(() => el.remove(), err ? 6000 : 3200);
  }
  function modal(title, body, actions) {
    const wrap = document.createElement('div'); wrap.className = 'modal';
    wrap.innerHTML = String(html`<div class="box" role="dialog" aria-modal="true" aria-label="${title}"><h3>${title}</h3><div class="mb-body">${body}</div><div class="acts"></div></div>`);
    const acts = $('.acts', wrap);
    const close = () => { wrap.remove(); document.removeEventListener('keydown', key); };
    const key = e => { if (e.key === 'Escape') close(); };
    (actions || [{ label: t('close') }]).forEach(a => {
      const b = document.createElement('button'); b.className = 'btn ' + (a.cls || ''); b.textContent = a.label;
      b.onclick = async () => { if (a.onClick) { const r = await a.onClick(wrap); if (r === false) return; } close(); };
      acts.appendChild(b);
    });
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
    document.addEventListener('keydown', key);
    document.body.appendChild(wrap);
    const f = $('input,select,textarea,button', $('.mb-body', wrap)) || $('.acts button', wrap); if (f) f.focus();
    return { el: wrap, close };
  }
  function confirmBox(title, msg, okLabel) { return new Promise(res => { modal(title, html`<p>${msg}</p>`, [{ label: t('cancel'), onClick: () => res(false) }, { label: okLabel || t('confirm'), cls: 'pri', onClick: () => res(true) }]); }); }

  /* ---------- charts ---------- */
  const charts = new Map();
  function dark() { const a = document.documentElement.getAttribute('data-theme'); if (a === 'dark') return true; if (a === 'light') return false; return matchMedia('(prefers-color-scheme: dark)').matches; }
  function pal() {
    const d = dark();
    return { act: d ? '#e4e4e7' : '#2b2f36', fc: '#9aa0a6', sl: '#0f7c86', ab: '#e8710a', req: '#CD1219', reqG: '#f08a8e', staff: d ? '#7aa7ff' : '#3b5bdb', grid: d ? '#2d2d33' : '#ececef', text: d ? '#a3a3ad' : '#62626b', g: '#1f9d55', y: '#e0a100', r: '#d32f2f', tgt: d ? '#a3a3ad' : '#62626b', fill: d ? 'rgba(122,167,255,.18)' : 'rgba(59,91,219,.12)' };
  }
  function chartDefaults() {
    if (!window.Chart) return;
    const p = pal();
    Chart.defaults.font.family = '"Sarchia Asiacell","Plex","Segoe UI",Tahoma,sans-serif';
    Chart.defaults.font.size = 12; Chart.defaults.color = p.text; Chart.defaults.borderColor = p.grid;
    Chart.defaults.maintainAspectRatio = false; Chart.defaults.animation = { duration: 250 };
    Chart.defaults.plugins.legend.labels.boxWidth = 12; Chart.defaults.plugins.legend.rtl = S.lang === 'ar';
    Chart.defaults.plugins.tooltip.rtl = S.lang === 'ar'; Chart.defaults.plugins.tooltip.textDirection = S.lang === 'ar' ? 'rtl' : 'ltr';
  }
  function mkChart(id, config) {
    const el = document.getElementById(id); if (!el || !window.Chart) return null;
    if (charts.has(id)) { charts.get(id).destroy(); charts.delete(id); }
    const c = new Chart(el, config); charts.set(id, c); return c;
  }
  function destroyCharts() { charts.forEach(c => c.destroy()); charts.clear(); }
  /** ensure chart canvases render white backgrounds when exported */
  const whiteBg = { id: 'whiteBg', beforeDraw(c, a, o) { if (!o || !o.on) return; const { ctx } = c; ctx.save(); ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.restore(); } };

  Object.assign(window, { html, raw, esc, $, $$, on, fmt, pct, sec, sgn, ok, fmtDate, fmtMonth, t, DEF, clone, deepMerge, Store, docId, hash, ROLES, initIdentity, myRole, can, profiles, userLabel, logAct,
    rebuildIndex, errCode, qmeta, queueSet, recs, byKey, loadScript, toast, modal, confirmBox, mkChart, destroyCharts, charts, pal, chartDefaults, whiteBg, sleep, dark });
})();

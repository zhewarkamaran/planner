/* Planner — app shell, router, startup, realtime subscriptions */
(function () {
  'use strict';
  const ICON = {
    grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    users: '<path d="M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"/><circle cx="9" cy="8" r="3.5"/><path d="M22 20v-1a4 4 0 0 0-3-3.9M16 4.3a3.5 3.5 0 0 1 0 6.9"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    team: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    pulse: '<path d="M2 12h4l3-8 4 16 3-8h6"/>',
    doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L20 3M16 7l3 3M14 9l2 2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  };
  const NAV = [
    { k: 'dash', g: 'grpOverview' }, { k: 'sla' }, { k: 'rtm' },
    { k: 'cap', g: 'grpPlanning' }, { k: 'fc' }, { k: 'hc' },
    { k: 'rep', g: 'grpOutput' }, { k: 'import', perm: () => can('import') || can('import.rtm') },
    { k: 'set', g: 'grpAdmin' }, { k: 'users', perm: () => myRole() === 'admin' }, { k: 'log', perm: () => myRole() === 'admin' },
  ];
  const BOTTOM = ['dash', 'sla', 'rtm', 'rep'];
  const svg = name => raw('<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[name] + '</svg>');
  const app = () => document.getElementById('app');
  let started = false, renderT = null, pending = false, lastView = null, loadTimer = null;

  function currentView() { const h = (location.hash || '').replace('#', ''); const n = NAV.find(x => x.k === h && (!x.perm || x.perm())); return n ? h : 'dash'; }
  function setDir() { const h = document.documentElement; h.lang = S.lang; h.dir = S.lang === 'ar' ? 'rtl' : 'ltr'; }
  function setSync(s) { const el = $('#sync'); if (!el) return; el.className = 'sync ' + (s || ''); el.title = s === 'ok' ? t('synced') : s === 'off' ? t('syncError') : t('syncing'); }

  function shell() {
    const role = myRole(), name = (S.users[S.me.uid] || {}).username || S.me.name || '';
    const items = NAV.filter(n => !n.perm || n.perm());
    app().innerHTML = String(html`
      <header class="top"><button class="ib" id="menuBtn" type="button" aria-label="${t('menu')}">☰</button><img class="logo" src="img/logo.png" alt="Asiacell"><div class="brand"><b>Planner</b><span>${t('appSub')}</span></div><span class="sp"></span>
        <span class="sync" id="sync" role="status"></span><button class="ib" id="langBtn" type="button" aria-label="${t('switchLang')}">${S.lang === 'ar' ? 'EN' : 'ع'}</button><button class="ib uchip" id="acctBtn" type="button" title="${name}">${name || t('you')} · ${t('role.' + role)}</button></header>
      ${Store.mode === 'local' ? html`<div class="alert y" style="border-radius:0;border-width:0 0 1px">${t('trainingBanner')}</div>` : ''}
      <div class="shell"><nav class="side" id="side" aria-label="${t('menu')}">
        ${items.map(n => html`${n.g ? html`<div class="grp">${t(n.g)}</div>` : ''}<a href="#${n.k}" data-nav="${n.k}">${svg(Views[n.k].icon)}<span>${t(Views[n.k].title)}</span></a>`)}
        <div class="grp">${t('signedInAs')}</div><div class="note" style="padding:0 12px">${name || '—'}<br>${t('role.' + role)}</div><div style="padding:8px 4px"><button class="btn sm" id="acctBtn2" type="button" style="width:100%">${t('account')}</button></div>
      </nav><main id="main"></main></div>
      <nav class="bnav" aria-label="${t('menu')}">${BOTTOM.map(k => html`<a href="#${k}" data-nav="${k}">${svg(Views[k].icon)}<span>${t(Views[k].title + '.s')}</span></a>`)}<button type="button" id="moreBtn">${svg('more')}<span>${t('more')}</span></button></nav>`);
    $('#menuBtn').onclick = $('#moreBtn').onclick = () => document.body.classList.toggle('nav');
    $('#langBtn').onclick = toggleLang;
    [$('#acctBtn'), $('#acctBtn2')].forEach(b => { if (b) b.onclick = () => accountMenu(); });
    $('#side').addEventListener('click', e => { if (e.target.closest('a')) document.body.classList.remove('nav'); });
    document.body.addEventListener('click', e => { if (document.body.classList.contains('nav') && !e.target.closest('#side,#menuBtn,#moreBtn')) document.body.classList.remove('nav'); });
    setSync(S.synced ? 'ok' : '');
  }
  function accountMenu() {
    const u = S.users[S.me.uid] || {};
    const m = modal(t('account'), html`<p><b>${u.name || S.me.name || ''}</b><br><span class="muted" dir="ltr">${S.me.email || ''}</span><br>${t('role.' + myRole())}${u.username ? html` · <span dir="ltr">${u.username}</span>` : ''}</p>
      <div class="grid">${canInstall() ? html`<button class="btn pri" data-a="install" type="button">${t('installApp')}</button>` : (!standalone() ? html`<button class="btn" data-a="howInstall" type="button">${t('howInstall')}</button>` : '')}
      ${Store.mode === 'firebase' ? html`<button class="btn" data-a="pwd" type="button">${t('changePassword')}</button><button class="btn" data-a="out" type="button">${t('signOut')}</button>` : ''}</div>
      <p class="note mt">Planner ${(window.PLANNER_CONFIG || {}).version || ''}</p>`, [{ label: t('close') }]);
    m.el.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'install') { m.close(); promptInstall(); }
      if (a === 'howInstall') { m.close(); installHelp(); }
      if (a === 'pwd') { try { await FB.sendPasswordResetEmail(Store.auth, S.me.email); toast(t('resetSent')); } catch (err) { toast(t('authErr.' + String(err.code || '').replace('auth/', '')) || String(err.message), true); } }
      if (a === 'out') { m.close(); signOutNow(); }
    });
  }
  function installHelp() {
    const C = window.PLANNER_CONFIG || {};
    modal(t('howInstall'), html`<h4>${t('inst.iphone')}</h4><ol class="note"><li>${t('inst.i1')}</li><li>${t('inst.i2')}</li><li>${t('inst.i3')}</li></ol>
      <h4>${t('inst.android')}</h4><ol class="note"><li>${t('inst.a1')}</li><li>${t('inst.a2')}</li></ol>${C.apkUrl ? html`<p><a class="btn sm" href="${C.apkUrl}">${t('downloadApk')}</a></p>` : ''}
      <h4>${t('inst.pc')}</h4><ol class="note"><li>${t('inst.p1')}</li><li>${t('inst.p2')}</li></ol>`);
  }
  window.installHelp = installHelp;
  function render(keepScroll) {
    if (!started) return;
    const key = currentView(), main = $('#main'); if (!main) return;
    const y = keepScroll && key === lastView ? window.scrollY : 0;
    destroyCharts(); main.innerHTML = '';
    const el = document.createElement('div'); main.appendChild(el);
    try { Views[key].render(el, rer); } catch (e) { console.error(e); el.innerHTML = String(html`<div class="card"><h2>${t('viewError')}</h2><pre class="note">${String(e && e.stack || e).slice(0, 600)}</pre></div>`); }
    $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === key));
    document.title = 'Planner · ' + t(Views[key].title);
    if (key !== lastView) window.scrollTo(0, 0); else if (keepScroll) window.scrollTo(0, y);
    lastView = key; pending = false;
  }
  function rer() { render(true); }
  function typing() { const a = document.activeElement; return a && $('#main') && $('#main').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'; }
  function dataChanged() {
    if (!started) return;
    clearTimeout(renderT);
    renderT = setTimeout(() => { if (typing() || document.querySelector('.modal')) { pending = true; return; } render(true); }, 300);
  }
  document.addEventListener('focusout', () => setTimeout(() => { if (pending && !typing() && !document.querySelector('.modal')) render(true); }, 150));
  function toggleLang() {
    S.lang = S.lang === 'ar' ? 'en' : 'ar'; try { localStorage.setItem('plnner-lang', S.lang); } catch (e) { /* ignore */ }
    setDir(); chartDefaults();
    if (started) { shell(); render(false); } else gateOrLoad();
  }
  function loading(msg) { app().innerHTML = String(html`<div class="gate"><div class="box"><div class="lg"><img src="img/logo.png" alt="Asiacell"><b style="font-size:22px">Planner</b></div><h2>${t('loadingTitle')}</h2><p class="muted" id="loadMsg">${msg || t('loadingTxt')}</p></div></div>`); }

  /* ---------- startup & authentication ---------- */
  let gateKind = null, coreSubs = [], usersSub = null;
  function stopAll() { coreSubs.forEach(u => { try { u(); } catch (e) { /* ignore */ } }); coreSubs = []; if (usersSub) { usersSub(); usersSub = null; } stopData(); }
  function stopData() { dataSubs.forEach(u => { try { u(); } catch (e) { /* ignore */ } }); dataSubs = []; if (S.noteSub) { S.noteSub.unsub(); S.noteSub = null; } }
  function gate(kind) { gateKind = kind; if (started) { started = false; destroyCharts(); stopData(); } renderGate(app(), kind); }
  function gateOrLoad() { if (gateKind) renderGate(app(), gateKind); else loading(); }
  function onProfile() {
    const role = myRole(), u = S.me && S.users[S.me.uid];
    if (!role) { gate(u && u.status === 'disabled' ? 'disabled' : 'pending'); return; }
    if (role === 'admin' && !usersSub && Store.mode === 'firebase') {
      usersSub = Store.watchQuery(Store.col('users'), list => { const own = S.users[S.me.uid]; S.users = {}; list.forEach(x => { S.users[x._id] = x; }); if (!S.users[S.me.uid] && own) S.users[S.me.uid] = own; dataChanged(); }, e => console.warn('users', e));
    }
    if (!started) start(); else { shell(); render(true); }
  }
  async function bootstrapProfile(d) {
    const uid = S.me.uid, now = new Date().toISOString();
    if (S.isAdminEmail) {
      if (!S.me.verified) { gate('verify'); return true; }
      if (!d || d.role !== 'admin' || d.status !== 'active') {
        if (S.booting) return true; S.booting = true;
        try { await Store.set('users/' + uid, Object.assign({}, d || {}, { email: S.me.email, name: (d && d.name) || S.me.name || '', username: (d && d.username) || S.cfg.adminUser || 'admin', role: 'admin', status: 'active', verified: true, at: (d && d.at) || now })); logAct('role', t('ownerBoot')); }
        catch (e) { console.error(e); S.booting = false; toast(t('bootFailed') + ' (' + errCode(e) + ')', true); gate('pending'); }
        return true;
      }
      return false;
    }
    if (!d) {
      if (S.creating) return true; S.creating = true;
      let un = ''; try { un = localStorage.getItem('planner-pending-username') || ''; } catch (e) { /* ignore */ }
      try { await Store.set('users/' + uid, { email: S.me.email, name: S.me.name || '', username: un, status: 'pending', role: null, verified: S.me.verified, at: now }); }
      catch (e) { console.error(e); S.creating = false; gate('pending'); }
      return true;
    }
    if (d.verified !== S.me.verified && d.status) { Store.update('users/' + uid, { verified: S.me.verified }).catch(() => {}); }
    return false;
  }
  function watchProfile() {
    const uid = S.me.uid;
    coreSubs.push(Store.watchDoc('users/' + uid, async d => {
      if (!S.me || S.me.uid !== uid) return;
      if (d) S.users[uid] = d; else delete S.users[uid];
      if (await bootstrapProfile(d)) return;
      onProfile();
    }, e => { console.warn('profile', e); gate('pending'); }));
  }
  function start() {
    started = true; gateKind = null; clearTimeout(loadTimer);
    shell(); subscribeData(); render(false);
  }
  let dataSubs = [];
  function subscribeData() {
    stopData();
    const cutoff = PC.addDays(PC.todayLocal(), -Math.round((S.cfg.histMonths || 6) * 31) - 7);
    setSync('');
    const syncTimer = setTimeout(() => { if (!S.synced) { setSync('off'); toast(t('slowSync')); } }, 10000);
    dataSubs.push(Store.watchDoc('cfg/main', d => { S.cfg = deepMerge(DEF, d || {}); dataChanged(); }));
    dataSubs.push(Store.watchQuery(Store.col('iv').where('d', '>=', cutoff), (list, snap) => {
      S.days = new Map(); list.forEach(doc => { if (doc && doc.q && doc.d) S.days.set(doc.q + '|' + doc.d, doc); });
      rebuildIndex(); if (!snap || !snap.metadata || !snap.metadata.fromCache) { S.synced = true; clearTimeout(syncTimer); setSync('ok'); }
      dataChanged();
    }, e => { clearTimeout(syncTimer); setSync('off'); toast(t('syncError') + ' (' + errCode(e) + ')', true); }));
    dataSubs.push(Store.watchDoc('hc/main', d => { S.hc = d; dataChanged(); }));
    dataSubs.push(Store.watchQuery(Store.col('imp'), list => { S.imports = list; dataChanged(); }));
  }
  async function boot() {
    setDir(); chartDefaults(); loading();
    try { await Promise.race([Promise.all([document.fonts.load('16px "Sarchia Asiacell"', 'ابc'), document.fonts.load('16px "Plex"', '0123')]), sleep(2500)]); } catch (e) { /* font optional */ }
    loadTimer = setTimeout(() => { const m = $('#loadMsg'); if (m) m.textContent = t('loadingSlow'); }, 10000);
    await Store.init();
    if (Store.mode === 'firebase') {
      FB.onAuthStateChanged(Store.auth, async user => {
        clearTimeout(loadTimer); stopAll(); started = false; S.users = {}; S.booting = false; S.creating = false; S.synced = false;
        if (!user) { S.me = null; gate('login'); return; }
        await initIdentity(user);
        loading(); watchProfile();
      });
    } else {
      await initIdentity(null); clearTimeout(loadTimer);
      const me = { role: 'admin', status: 'active', username: 'training', name: t('trainingUser'), email: 'training@example.com', verified: true, at: new Date().toISOString() };
      S.users[S.me.uid] = me;
      try { if (!(await Store.get('users/' + S.me.uid))) await Store.set('users/' + S.me.uid, me); } catch (e) { /* local only */ }
      usersSub = Store.watchQuery(Store.col('users'), list => { S.users = {}; list.forEach(x => { S.users[x._id] = x; }); if (!S.users[S.me.uid]) S.users[S.me.uid] = me; dataChanged(); });
      start();
    }
  }
  async function signOutNow() { try { stopAll(); await FB.signOut(Store.auth); } catch (e) { toast(String(e.message || e), true); } }
  async function refreshVerification() {
    const u = Store.auth && Store.auth.currentUser; if (!u) return;
    try { await FB.reload(u); await u.getIdToken(true); } catch (e) { /* ignore */ }
    await initIdentity(Store.auth.currentUser); stopAll(); S.users = {}; S.booting = false; S.creating = false; loading(); watchProfile();
  }

  /* ---------- PWA: service worker, update bar, install ---------- */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
  function canInstall() { return !!installEvt; }
  async function promptInstall() { if (!installEvt) return false; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* ignore */ } installEvt = null; return true; }
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function updateBar(reg) {
    if (document.getElementById('updBar')) return;
    const b = document.createElement('div'); b.id = 'updBar'; b.className = 'updbar';
    b.innerHTML = String(html`<span>${t('newVersion')}</span><button class="btn sm pri" type="button">${t('updateNow')}</button>`);
    b.querySelector('button').onclick = () => { const w = reg.waiting; if (w) w.postMessage({ type: 'SKIP_WAITING' }); else location.reload(); };
    document.body.appendChild(b);
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !/[?&]training=1/.test(location.search)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(reg => {
        if (reg.waiting && navigator.serviceWorker.controller) updateBar(reg);
        reg.addEventListener('updatefound', () => { const nw = reg.installing; if (nw) nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) updateBar(reg); }); });
        setInterval(() => reg.update().catch(() => {}), 20 * 60 * 1000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
      }).catch(e => console.warn('sw', e));
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
    });
  }

  /* global handlers */
  window.addEventListener('hashchange', () => render(false));
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act="demo"]'); if (!b) return;
    e.stopPropagation();
    if (await confirmBox(t('loadDemo'), t('loadDemoQ'))) Demo.load();
  }, true);
  setInterval(() => { if (started && currentView() === 'rtm') dataChanged(); }, 60000);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { chartDefaults(); if (started) render(true); });

  window.App = { dataChanged, toggleLang, render, signOutNow, refreshVerification, canInstall, promptInstall, isIOS, standalone, gate, resume: () => { if (Store.mode === 'local') { gateKind = null; start(); } }, updateBar };
  boot();
})();

/* Planner — Headcount breakdown, Real-time management (RTM), Reports */
(function () {
  'use strict';
  const V = window.Views;

  /* ---------- labels for codes ---------- */
  const SITE = { BGD: ['بغداد', 'Baghdad'], EBL: ['أربيل', 'Erbil'], SUL: ['السليمانية', 'Sulaymaniyah'], BSR: ['البصرة', 'Basra'], KRK: ['كركوك', 'Kirkuk'], MSL: ['الموصل', 'Mosul'] };
  const LANGC = { A: ['عربي', 'Arabic'], AE: ['عربي + إنكليزي', 'Arabic + English'], AK: ['عربي + كردي', 'Arabic + Kurdish'], AKE: ['عربي + كردي + إنكليزي', 'Arabic + Kurdish + English'] };
  const CAMP = { AR: ['عربي', 'Arabic'], KU: ['كردي', 'Kurdish'], KR: ['كردي', 'Kurdish'], EN: ['إنكليزي', 'English'] };
  const CH = { Inbound: ['المكالمات الواردة', 'Inbound'], 'Social Media': ['سوشيال ميديا', 'Social media'], Functions: ['وظائف مساندة', 'Functions'] };
  const lbl = (dim, v) => { const L = S.lang === 'ar' ? 0 : 1; const m = dim === 'site' ? SITE : dim === 'lang' ? LANGC : dim === 'camp' ? CAMP : dim === 'ch' ? CH : null; return (m && m[v]) ? m[v][L] + (dim === 'site' || dim === 'camp' || dim === 'lang' ? ' (' + v + ')' : '') : (v === '—' ? t('unknown') : v); };
  window.hcLabel = lbl;
  const DIMS = ['ch', 'site', 'camp', 'lang', 'contract', 'rot', 'team'];

  function sumBy(rows, dim) { const m = {}; rows.forEach(r => { const k = r[dim] || '—'; m[k] = (m[k] || 0) + (+r.n || 0); }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }
  function barsHtml(pairs, total, dim) {
    return html`<div class="bars">${pairs.map(([k, n]) => html`<div class="bar"><span>${lbl(dim, k)}</span><span class="t"><i style="width:${Math.max(1, n / (total || 1) * 100).toFixed(1)}%"></i></span><b>${fmt(n)} <small class="muted">${pct(n / (total || 1) * 100, 0)}</small></b></div>`)}</div>`;
  }

  /* ======================= Headcount ======================= */
  V.hc = {
    icon: 'team', title: 'nav.hc',
    render(el, rer) {
      const st = uiState('hc', { rd: 'site', cd: 'ch', edit: false, draft: null });
      const hc = S.hc;
      if (!hc || !hc.rows || !hc.rows.length) {
        el.innerHTML = String(html`<div class="vh"><div><h1>${t('nav.hc')}</h1><p>${t('hcSub')}</p></div></div>
        <div class="card empty"><h3>${t('noHC')}</h3><p>${t('noHCHint', { n: S.cfg.hcTotal })}</p><div class="tools" style="justify-content:center">${can('hc.edit') ? html`<a class="btn pri" href="#import">${t('importRoster')}</a>` : ''}${S.owner ? html`<button class="btn" data-act="demo" type="button">${t('loadDemo')}</button>` : ''}</div></div>`);
        return;
      }
      const rows = st.edit && st.draft ? st.draft : hc.rows, total = rows.reduce((s, r) => s + (+r.n || 0), 0);
      const today = PC.todayLocal(), m3 = PC.addDays(today, 90).slice(0, 7), endsSoon = Object.entries(hc.ends || {}).filter(([m]) => m <= m3).reduce((s, [, n]) => s + n, 0);
      const pivotR = sumBy(rows, st.rd).map(x => x[0]), pivotC = sumBy(rows, st.cd).map(x => x[0]);
      const cell = (r, c) => rows.filter(x => (x[st.rd] || '—') === r && (x[st.cd] || '—') === c).reduce((s, x) => s + (+x.n || 0), 0);
      const dimSel = (key, cur) => html`<select data-f="${key}">${DIMS.map(d => html`<option value="${d}" ${cur === d ? 'selected' : ''}>${t('dim.' + d)}</option>`)}</select>`;
      const months = []; for (let i = 0; i < 12; i++) { const d = new Date(); d.setMonth(d.getMonth() + i, 1); months.push(d.getFullYear() + '-' + PC.pad(d.getMonth() + 1)); }
      const teams = sumBy(rows, 'team');
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.hc')}</h1><p>${t('hcAsOf', { d: fmtDate(hc.asOf), src: hc.src || '—' })} ${hc.demo ? html`<span class="badge demo">${t('demoData')}</span>` : ''}</p></div><span class="sp"></span>
        <div class="tools">${can('hc.edit') ? html`<button class="btn ${st.edit ? 'pri' : ''}" data-act="edit" type="button">${st.edit ? t('doneEditing') : t('edit')}</button><a class="btn" href="#import">${t('importRoster')}</a>` : ''}${exportBar('hc')}</div></div>
      <div class="kpis">
        ${kpi(t('totalHC'), fmt(total), hc.ended ? t('endedExcluded', { n: hc.ended }) : t('activeContracts'))}
        ${sumBy(rows, 'ch').map(([k, n]) => kpi(lbl('ch', k), fmt(n), pct(n / total * 100, 0)))}
        ${kpi(t('sites'), fmt(sumBy(rows, 'site').length), t('teams') + ' ' + fmt(teams.length))}
        ${kpi(t('endingSoon'), fmt(endsSoon), t('next90'), endsSoon > total * 0.05 ? 'y' : 'g')}
      </div>
      ${st.edit ? html`<div class="card mb"><header><h2>${t('editGroups')}</h2><span class="sp"></span><button class="btn sm" data-act="addRow" type="button">${t('addRow')}</button><button class="btn sm pri" data-act="saveHC" type="button">${t('save')}</button></header>
        <div class="scroll" style="max-height:420px"><table><thead><tr>${DIMS.map(d => html`<th>${t('dim.' + d)}</th>`)}<th class="n">${t('count')}</th><th></th></tr></thead><tbody>
        ${rows.map((r, i) => html`<tr>${DIMS.map(d => d === 'ch' ? html`<td><select data-e="${i}" data-k="ch">${S.cfg.lists.channels.map(c => html`<option ${r.ch === c ? 'selected' : ''}>${c}</option>`)}</select></td>` : html`<td><input type="text" data-e="${i}" data-k="${d}" value="${r[d] || ''}"></td>`)}<td><input type="number" min="0" data-e="${i}" data-k="n" value="${r.n}"></td><td><button class="btn sm" data-del="${i}" type="button" aria-label="${t('delete')}">✕</button></td></tr>`)}</tbody></table></div></div>` : ''}
      <div class="grid g3">
        ${['ch', 'site', 'camp', 'lang', 'contract', 'rot'].map(d => html`<div class="card"><header><h2>${t('by')} ${t('dim.' + d)}</h2></header>${barsHtml(sumBy(rows, d).slice(0, 10), total, d)}</div>`)}
      </div>
      <div class="grid g2 mt">
        <div class="card"><header><h2>${t('pivot')}</h2><span class="sp"></span>${dimSel('rd', st.rd)}<span class="muted">×</span>${dimSel('cd', st.cd)}</header>
          <div class="scroll"><table><thead><tr><th>${t('dim.' + st.rd)}</th>${pivotC.map(c => html`<th class="n">${lbl(st.cd, c)}</th>`)}<th class="n">${t('total')}</th></tr></thead><tbody>
          ${pivotR.map(r => html`<tr><td>${lbl(st.rd, r)}</td>${pivotC.map(c => html`<td class="n">${fmt(cell(r, c)) === '0' ? '·' : fmt(cell(r, c))}</td>`)}<td class="n"><b>${fmt(pivotC.reduce((s, c) => s + cell(r, c), 0))}</b></td></tr>`)}</tbody>
          <tfoot><tr><td>${t('total')}</td>${pivotC.map(c => html`<td class="n">${fmt(pivotR.reduce((s, r) => s + cell(r, c), 0))}</td>`)}<td class="n">${fmt(total)}</td></tr></tfoot></table></div></div>
        ${chartCard('hc1', t('contractEnds'))}
      </div>
      <div class="card mt"><header><h2>${t('teams')}</h2><small>${fmt(teams.length)}</small></header>${table([{ label: t('team'), f: r => r[0] }, { label: t('dim.site'), f: r => lbl('site', (rows.find(x => x.team === r[0]) || {}).site || '—') }, { label: t('count'), n: 1, f: r => fmt(r[1]) }], teams, { h: 380 })}</div>
      <p class="note mt">${t('hcPrivacy')}</p>`);
      const p = pal();
      mkChart('hc1', { type: 'bar', data: { labels: months.map(m => fmtMonth(m)), datasets: [{ label: t('contractEnds'), data: months.map(m => (hc.ends || {})[m] || 0), backgroundColor: p.req, borderRadius: 4 }] }, options: { scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 8 } }, y: { beginAtZero: true, position: 'left', ticks: { precision: 0 } } }, plugins: { legend: { display: false } } } });
      bindFilters(el, st, rer); bindPng(el, 'headcount');
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-act],[data-del]'); if (!b) return;
        if (b.dataset.del != null) { st.draft.splice(+b.dataset.del, 1); rer(); return; }
        const a = b.dataset.act;
        if (a === 'edit') { st.edit = !st.edit; st.draft = st.edit ? clone(hc.rows) : null; rer(); }
        if (a === 'addRow') { st.draft.push({ site: '', team: '', camp: '', lang: '', contract: '', rot: '', ch: 'Inbound', n: 0 }); rer(); }
        if (a === 'saveHC') {
          const clean = st.draft.filter(r => +r.n > 0).map(r => Object.assign({}, r, { n: Math.round(+r.n) }));
          const doc = Object.assign({}, hc, { rows: clean, total: clean.reduce((s, r) => s + r.n, 0), at: new Date().toISOString(), by: S.me.uid });
          try { await Store.set('hc/main', doc); logAct('headcount', t('hcEdited', { n: doc.total })); toast(t('saved')); st.edit = false; st.draft = null; rer(); } catch (err) { toast(t('saveFailed') + ' ' + (err.code || ''), true); }
        }
      });
      $$('[data-e]', el).forEach(inp => inp.addEventListener('change', () => { const r = st.draft[+inp.dataset.e]; r[inp.dataset.k] = inp.dataset.k === 'n' ? +inp.value : inp.value; }));
      bindExport(el, 'hc', {
        xlsx: () => exportXlsx('Planner Headcount ' + stamp(), [{ name: t('pivot'), aoa: [[t('dim.' + st.rd), ...pivotC.map(c => lbl(st.cd, c)), t('total')], ...pivotR.map(r => [lbl(st.rd, r), ...pivotC.map(c => cell(r, c)), pivotC.reduce((s, c) => s + cell(r, c), 0)])] },
          { name: t('groups'), aoa: [DIMS.map(d => t('dim.' + d)).concat(t('count')), ...rows.map(r => DIMS.map(d => r[d]).concat(r.n))] },
          { name: t('contractEnds'), aoa: [[t('month'), t('count')], ...Object.entries(hc.ends || {}).sort()] }]),
        pdf: () => exportPdf($('main'), 'Planner Headcount ' + stamp(), false),
        docx: () => exportDocx('Planner Headcount ' + stamp(), { title: t('nav.hc'), subtitle: t('hcAsOf', { d: fmtDate(hc.asOf), src: hc.src || '—' }), blocks: [{ kpis: [[t('totalHC'), fmt(total)], ...sumBy(rows, 'ch').map(([k, n]) => [lbl('ch', k), fmt(n)]), [t('endingSoon'), fmt(endsSoon)]] }, ...['site', 'camp', 'lang', 'contract'].flatMap(d => [{ h: t('by') + ' ' + t('dim.' + d) }, { table: { head: [t('dim.' + d), t('count'), '%'], rows: sumBy(rows, d).map(([k, n]) => [lbl(d, k), fmt(n), pct(n / total * 100, 0)]) } }]), { h: t('contractEnds') }, { img: 'hc1' }] }),
        share: () => shareBox(t('nav.hc'), [t('nav.hc') + ' · ' + fmtDate(hc.asOf), t('totalHC') + ': ' + fmt(total), ...sumBy(rows, 'ch').map(([k, n]) => lbl('ch', k) + ': ' + fmt(n)), ...sumBy(rows, 'site').map(([k, n]) => lbl('site', k) + ': ' + fmt(n)), t('endingSoon') + ': ' + fmt(endsSoon)].join('\n')),
      });
    },
  };

  /* ======================= Real-time management ======================= */
  let beepCtx = null, lastAlertSig = '';
  function beep() { try { beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)(); const o = beepCtx.createOscillator(), g = beepCtx.createGain(); o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(beepCtx.destination); o.start(); o.stop(beepCtx.currentTime + 0.25); } catch (e) { /* audio blocked */ } }
  function noteSub(d) {
    if (S.noteSub && S.noteSub.d === d) return;
    if (S.noteSub) S.noteSub.unsub();
    S.notes = [];
    const unsub = Store.watchQuery(Store.col('notes/' + d + '/n'), list => { S.notes = list.sort((a, b) => (a.slot - b.slot) || (a.at < b.at ? -1 : 1)); window.App && App.dataChanged(); });
    S.noteSub = { d, unsub };
  }
  async function saveSlots(q, d, entries, src) {
    // entries: [{i, v:{field:value}}]; merges into the day document
    const key = q + '|' + d, cur = S.days.get(key), st = (cur && cur.st) || 15, n = Math.round(1440 / st);
    const doc = cur ? clone(cur) : { q, d, st, c: {} };
    delete doc._id; doc.demo = !!(cur && cur.demo);
    for (const e of entries) for (const k in e.v) { if (!PC.FIELDS.includes(k)) continue; if (!doc.c[k]) doc.c[k] = new Array(n).fill(null); doc.c[k][e.i] = e.v[k] == null ? null : +e.v[k]; }
    doc.at = new Date().toISOString(); doc.by = S.me.uid; doc.src = src || doc.src || 'rtm';
    await Store.set('iv/' + docId(q) + '_' + d, doc);
    logAct('rtm', t('rtmSaved', { n: entries.length, q, d }));
  }
  window.saveSlots = saveSlots;
  V.rtm = {
    icon: 'pulse', title: 'nav.rtm',
    render(el, rer) {
      const today = PC.todayLocal();
      const st = uiState('rtm', { d: today, q: '', paste: '', parsed: null, sound: false });
      const q = st.q || S.queues[0] || Object.keys(S.cfg.queues)[0] || 'Arabic Skill', cfg = S.cfg;
      noteSub(st.d);
      const doc = S.days.get(q + '|' + st.d), stp = (doc && doc.st) || 15, n = Math.round(1440 / stp), c = (doc && doc.c) || {};
      const nowMin = (() => { const x = new Date(); return x.getHours() * 60 + x.getMinutes(); })();
      let lastIdx = -1; if (c.vol) c.vol.forEach((v, i) => { if (v != null) lastIdx = i; });
      const curIdx = st.d === today ? Math.floor(nowMin / stp) : (st.d < today ? n - 1 : -1);
      let plan = c.volF, planAht = c.ahtF, planSrc = 'verint';
      if (!plan || !plan.some(v => v != null)) { const f = PC.forecast(byKey(), q, st.d, st.d, { method: 'shape' }); plan = f ? f.vol : null; planAht = f ? f.aht : null; planSrc = f ? 'plnner' : 'none'; }
      const rows = [];
      const upto = st.d === today ? Math.min(n - 1, Math.max(curIdx + 2, lastIdx)) : n - 1;
      for (let i = 0; i <= upto; i++) {
        const g = k => (c[k] ? c[k][i] : null);
        const r = { i, min: i * stp, plan: plan ? plan[i] : null, planAht: planAht ? planAht[i] : null, vol: g('vol'), hnd: g('hnd'), ab: g('ab'), sl: g('sl'), aht: g('aht'), asa: g('asa'), hcA: g('hcA'), iv: stp * 60 };
        r.dev = (r.vol != null && r.plan) ? (r.vol - r.plan) / r.plan * 100 : null;
        r.abPct = (r.vol > 0 && r.ab != null) ? r.ab / r.vol * 100 : null;
        const qq = PC.required(r.vol != null ? r.vol : r.plan, r.aht || r.planAht, PC.capOpts(cfg, r.iv)); r.req = qq.req || null;
        r.gap = (r.hcA != null && r.req) ? r.hcA - r.req : null;
        r.notes = S.notes.filter(x => x.slot === i && (!x.q || x.q === q));
        r._cls = i === curIdx ? 'now' : '';
        rows.push(r);
      }
      const done = rows.filter(r => r.vol != null);
      const so = PC.agg(done.map(r => ({ vol: r.vol, volF: r.plan, hnd: r.hnd, ab: r.ab, aht: r.aht, sl: r.sl, asa: r.asa, hcA: r.hcA, iv: r.iv })), cfg);
      const last = done[done.length - 1];
      const alerts = [];
      if (last) {
        if (last.sl != null && last.sl < cfg.rtm.slAlert) alerts.push(['r', t('al.sl', { t: PC.hhmm(last.min), v: pct(last.sl, 0), a: cfg.rtm.slAlert })]);
        else if (last.sl != null && last.sl < cfg.slTgt) alerts.push(['y', t('al.slY', { t: PC.hhmm(last.min), v: pct(last.sl, 0), a: cfg.slTgt })]);
        if (last.abPct != null && last.abPct > cfg.rtm.abAlert) alerts.push(['r', t('al.ab', { t: PC.hhmm(last.min), v: pct(last.abPct, 1), a: cfg.rtm.abAlert })]);
        if (last.dev != null && Math.abs(last.dev) > cfg.rtm.dev) alerts.push(['y', t(last.dev > 0 ? 'al.volUp' : 'al.volDown', { t: PC.hhmm(last.min), v: pct(Math.abs(last.dev), 0) })]);
        if (last.gap != null && last.gap < 0) alerts.push([last.gap <= -3 ? 'r' : 'y', t('al.gap', { t: PC.hhmm(last.min), v: Math.abs(last.gap) })]);
      }
      if (so.sl != null && so.sl < cfg.slTgt) alerts.push(['y', t('al.slSoFar', { v: pct(so.sl), a: cfg.slTgt })]);
      if (!alerts.length && last) alerts.push(['g', t('al.ok', { t: PC.hhmm(last.min) })]);
      const sig = alerts.filter(a => a[0] === 'r').map(a => a[1]).join('|');
      if (st.sound && sig && sig !== lastAlertSig) beep();
      lastAlertSig = sig;
      const slotOpts = cur => Array.from({ length: n }, (_, i) => html`<option value="${i}" ${i === cur ? 'selected' : ''}>${PC.hhmm(i * stp)}</option>`);
      const defSlot = Math.max(0, Math.min(n - 1, st.d === today ? curIdx - 1 : (lastIdx + 1 < n ? lastIdx + 1 : lastIdx)));
      const cols = [
        { label: t('interval'), f: r => html`${PC.hhmm(r.min)}${r.notes.length ? html` <span title="${r.notes.map(x => x.text).join(' | ')}">📝</span>` : ''}` },
        { label: t('planVol'), n: 1, f: r => fmt(r.plan) },
        { label: t('offered'), n: 1, f: r => fmt(r.vol) },
        { label: t('deviation'), n: 1, f: r => sgn(r.dev, 0) + (r.dev != null ? '%' : ''), rag: r => PC.rag('dev', r.dev, cfg) },
        { label: t('answered'), n: 1, f: r => fmt(r.hnd) },
        { label: t('abandonPct'), n: 1, f: r => pct(r.abPct, 1), rag: r => PC.rag('ab', r.abPct, cfg) },
        { label: t('sl'), n: 1, f: r => pct(r.sl, 0), rag: r => PC.rag('sl', r.sl, cfg) },
        { label: t('aht'), n: 1, f: r => fmt(r.aht), rag: r => PC.rag('aht', r.aht, cfg) },
        { label: t('actualStaffed'), n: 1, f: r => fmt(r.hcA) },
        { label: t('requiredNet'), n: 1, f: r => fmt(r.req) },
        { label: t('gap'), n: 1, f: r => sgn(r.gap), rag: r => r.gap == null ? '' : r.gap >= 0 ? 'g' : r.gap >= -2 ? 'y' : 'r' },
      ];
      const canEdit = can('rtm.edit');
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.rtm')}</h1><p>${t('rtmSub')} · ${t('planFrom')}: ${t('plan.' + planSrc)} ${doc && doc.demo ? html`<span class="badge demo">${t('demoData')}</span>` : ''}</p></div><span class="sp"></span>
        <div class="tools"><label class="field"><span>${t('date')}</span><input type="date" data-f="d" value="${st.d}"></label>
        <label class="field"><span>${t('queue')}</span><select data-f="q">${(S.queues.length ? S.queues : [q]).map(x => html`<option ${x === q ? 'selected' : ''}>${x}</option>`)}</select></label>
        <button class="btn ${st.sound ? 'pri' : ''}" data-act="sound" type="button" aria-pressed="${st.sound}">${st.sound ? t('soundOn') : t('soundOff')}</button>${exportBar('rtm')}</div></div>
      <div class="alerts" role="status">${alerts.map(a => html`<div class="alert ${a[0]}"><b>${a[0] === 'r' ? '⚠' : a[0] === 'y' ? '●' : '✓'}</b><span>${a[1]}</span></div>`)}</div>
      <div class="kpis">
        ${kpi(t('offeredSoFar'), fmt(so.vol), html`${t('planShort')} ${fmt(so.volF)} · ${so.volF ? sgn((so.vol - so.volF) / so.volF * 100, 1) + '%' : ''}`, PC.rag('dev', so.volF ? (so.vol - so.volF) / so.volF * 100 : null, cfg))}
        ${kpi(t('slSoFar'), pct(so.sl), t('target') + ' ' + cfg.slTgt, PC.rag('sl', so.sl, cfg))}
        ${kpi(t('abandonPct'), pct(so.abPct, 2), fmt(so.ab) + ' ' + t('calls'), PC.rag('ab', so.abPct, cfg))}
        ${kpi(t('aht'), unit(fmt(so.aht), t('secShort')), '', PC.rag('aht', so.aht, cfg))}
        ${kpi(t('lastInterval'), last ? PC.hhmm(last.min) : '—', last ? t('sl') + ' ' + pct(last.sl, 0) + ' · ' + t('offered') + ' ' + fmt(last.vol) : t('noEntries'), last ? PC.rag('sl', last.sl, cfg) : '')}
      </div>
      <div class="grid g21">
        <div class="card"><header><h2>${t('intervalsToday')}</h2><span class="sp"></span><small>${t('rtmLive')}</small></header>${table(cols, rows, { h: 520, all: true })}</div>
        <div class="grid" style="align-content:start">
          ${canEdit ? html`<div class="card"><header><h2>${t('enterInterval')}</h2></header>
            <form id="rtmForm" class="form" style="grid-template-columns:repeat(2,minmax(0,1fr))">
              <label class="field"><span>${t('interval')}</span><select name="i">${slotOpts(defSlot)}</select></label>
              ${['vol', 'hnd', 'ab', 'sl', 'aht', 'asa', 'hcA'].map(k => html`<label class="field"><span>${t('fld.' + k)}</span><input type="number" step="any" min="0" name="${k}" inputmode="decimal"></label>`)}
              <button class="btn pri" type="submit" style="grid-column:1/-1">${t('saveInterval')}</button></form></div>
          <div class="card"><header><h2>${t('pasteUpdate')}</h2></header>
            <textarea id="rtmPaste" rows="5" dir="auto" placeholder="${t('pastePh')}">${st.paste}</textarea>
            <div class="tools mt"><button class="btn" data-act="parse" type="button">${t('extract')}</button><a class="btn" href="#import">${t('uploadFile')}</a></div>
            ${st.parsed ? html`<div class="mt">${st.parsed.length ? html`<div class="scroll"><table><thead><tr><th>${t('interval')}</th>${['vol', 'hnd', 'ab', 'sl', 'aht', 'hcA'].map(k => html`<th class="n">${t('fld.' + k)}</th>`)}</tr></thead><tbody>
              ${st.parsed.map((p, j) => html`<tr><td><select data-pi="${j}">${slotOpts(p.min != null ? Math.floor(p.min / stp) : defSlot)}</select></td>${['vol', 'hnd', 'ab', 'sl', 'aht', 'hcA'].map(k => html`<td><input type="number" step="any" data-pj="${j}" data-pk="${k}" value="${p.v[k] != null ? p.v[k] : ''}"></td>`)}</tr>`)}</tbody></table></div>
              <div class="tools mt"><button class="btn pri" data-act="saveParsed" type="button">${t('saveAll')}</button><button class="btn" data-act="clearParsed" type="button">${t('cancel')}</button></div>` : html`<p class="muted">${t('nothingFound')}</p>`}</div>` : ''}
          </div>` : html`<div class="card"><p class="muted">${t('rtmReadOnly')}</p></div>`}
          <div class="card"><header><h2>${t('notes')}</h2><small>${fmt(S.notes.length)}</small></header>
            ${can('notes') ? html`<form id="noteForm" class="tools"><select name="slot" aria-label="${t('interval')}">${slotOpts(defSlot)}</select><input type="text" name="text" maxlength="300" placeholder="${t('notePh')}" style="flex:1 1 180px" required><button class="btn" type="submit">${t('add')}</button></form>` : ''}
            <div class="mt">${S.notes.length ? html`<ul class="ins">${S.notes.map(x => html`<li><b>${PC.hhmm(x.slot * stp)}</b> — ${x.text} <span class="muted">· ${x.user || ''}</span>${(x.uid === S.me.uid || myRole() === 'admin') ? html` <button class="btn sm" data-note="${x._id}" type="button" aria-label="${t('delete')}">✕</button>` : ''}</li>`)}</ul>` : html`<p class="muted">${t('noNotes')}</p>`}</div></div>
        </div>
      </div>
      <div class="grid g2 mt">${chartCard('rt1', t('cumVsPlan'))}${chartCard('rt2', t('slByInterval'))}</div>`);
      const p = pal(); let ca = 0, cp = 0;
      const cum = rows.map(r => { if (r.vol != null) ca += r.vol; if (r.plan != null) cp += r.plan; return { a: r.vol != null ? ca : null, p: cp }; });
      mkChart('rt1', { type: 'line', data: { labels: rows.map(r => PC.hhmm(r.min)), datasets: [{ label: t('actualCum'), data: cum.map(x => x.a), borderColor: p.act, pointRadius: 0, borderWidth: 2, spanGaps: false }, { label: t('planCum'), data: cum.map(x => x.p), borderColor: p.fc, borderDash: [5, 4], pointRadius: 0 }] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } }, y: { beginAtZero: true, position: 'left' } }, plugins: { legend: { position: 'bottom' } } } });
      mkChart('rt2', { type: 'bar', data: { labels: rows.map(r => PC.hhmm(r.min)), datasets: [{ type: 'line', label: t('target'), data: rows.map(() => cfg.slTgt), borderColor: p.tgt, borderDash: [4, 4], pointRadius: 0, borderWidth: 1.5 }, { label: t('sl'), data: rows.map(r => r.sl), backgroundColor: rows.map(r => r.sl == null ? 'transparent' : r.sl >= cfg.slTgt ? p.g : r.sl >= cfg.slTgt - cfg.rag.sl ? p.y : p.r) }] }, options: { scales: { x: { ticks: { maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } }, y: { min: 0, max: 100, position: 'left' } }, plugins: { legend: { position: 'bottom' } } } });
      bindFilters(el, st, () => { st.parsed = null; rer(); }); bindPng(el, 'RTM');
      const nowRow = $('tr.now', el) || $$('tbody tr', el).filter(tr => tr.closest('.scroll'))[Math.max(0, lastIdx)];
      if (nowRow) { const sc = nowRow.closest('.scroll'); if (sc) sc.scrollTop = Math.max(0, nowRow.offsetTop - sc.clientHeight / 2); }
      const form = $('#rtmForm', el);
      if (form) form.addEventListener('submit', async e => {
        e.preventDefault(); const fd = new FormData(form), v = {}; let any = false;
        ['vol', 'hnd', 'ab', 'sl', 'aht', 'asa', 'hcA'].forEach(k => { const x = fd.get(k); if (x !== '' && x != null) { v[k] = +x; any = true; } });
        if (v.hnd == null && v.vol != null && v.ab != null) v.hnd = v.vol - v.ab;
        if (!any) { toast(t('enterSomething'), true); return; }
        try { await saveSlots(q, st.d, [{ i: +fd.get('i'), v }], 'rtm'); toast(t('saved')); } catch (err) { toast(t('saveFailed') + ' ' + (err.code || ''), true); }
      });
      const nf = $('#noteForm', el);
      if (nf) nf.addEventListener('submit', async e => {
        e.preventDefault(); const fd = new FormData(nf), text = String(fd.get('text') || '').trim(); if (!text) return;
        try { await Store.col('notes/' + st.d + '/n').add({ slot: +fd.get('slot'), text, q, uid: S.me.uid, user: (S.users[S.me.uid] || {}).username || S.me.name || '', at: new Date().toISOString() }); logAct('note', text.slice(0, 80)); } catch (err) { toast(t('saveFailed') + ' ' + (err.code || ''), true); }
      });
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-act],[data-note]'); if (!b) return;
        if (b.dataset.note) { try { await Store.del('notes/' + st.d + '/n/' + b.dataset.note); logAct('delete', t('noteDeleted')); } catch (err) { toast(t('saveFailed'), true); } return; }
        const a = b.dataset.act;
        if (a === 'sound') { st.sound = !st.sound; if (st.sound) beep(); rer(); }
        if (a === 'parse') { st.paste = $('#rtmPaste', el).value; const rowsT = PI.textToRows(st.paste); if (rowsT && PI.detectHeader(rowsT).kind === 'interval') { S.ui.imp = { pendingRows: rowsT, srcName: t('pastedText'), date: st.d, queue: q }; location.hash = '#import'; return; } st.parsed = PI.parseFreeText(st.paste); rer(); }
        if (a === 'clearParsed') { st.parsed = null; rer(); }
        if (a === 'saveParsed') {
          const ent = st.parsed.map((p, j) => { const i = +$('[data-pi="' + j + '"]', el).value, v = {}; $$('[data-pj="' + j + '"]', el).forEach(inp => { if (inp.value !== '') v[inp.dataset.pk] = +inp.value; }); return { i, v }; }).filter(x => Object.keys(x.v).length);
          try { await saveSlots(q, st.d, ent, 'paste'); toast(t('savedN', { n: ent.length })); st.parsed = null; st.paste = ''; rer(); } catch (err) { toast(t('saveFailed') + ' ' + (err.code || ''), true); }
        }
      });
      const title = t('nav.rtm') + ' · ' + q + ' · ' + fmtDate(st.d);
      const summary = [title, t('offeredSoFar') + ': ' + fmt(so.vol) + ' (' + t('planShort') + ' ' + fmt(so.volF) + ')', t('slSoFar') + ': ' + pct(so.sl), t('abandonPct') + ': ' + pct(so.abPct, 2), t('aht') + ': ' + fmt(so.aht) + ' ' + t('secShort'), last ? t('lastInterval') + ' ' + PC.hhmm(last.min) + ': SL ' + pct(last.sl, 0) + ', ' + t('offered') + ' ' + fmt(last.vol) : '', ...alerts.filter(a => a[0] !== 'g').map(a => '⚠ ' + a[1])].filter(Boolean).join('\n');
      const xcols = cols.map(cc => Object.assign({}, cc, { x: r => { const v = cc.f(r); return typeof v === 'string' ? v : String(v); } }));
      bindExport(el, 'rtm', {
        xlsx: () => exportXlsx('Planner RTM ' + st.d, [{ name: 'RTM', aoa: aoaFrom(xcols, rows) }, { name: t('notes'), aoa: [[t('interval'), t('notes'), t('user')], ...S.notes.map(x => [PC.hhmm(x.slot * stp), x.text, x.user || ''])] }]),
        pdf: () => exportPdf($('main'), 'Planner RTM ' + st.d, true),
        docx: () => exportDocx('Planner RTM ' + st.d, { title, blocks: [{ list: alerts.map(a => a[1]) }, { kpis: [[t('offeredSoFar'), fmt(so.vol)], [t('slSoFar'), pct(so.sl), PC.rag('sl', so.sl, cfg)], [t('abandonPct'), pct(so.abPct, 2), PC.rag('ab', so.abPct, cfg)]] }, { img: 'rt1' }, { img: 'rt2' }, { table: { head: cols.map(cc => cc.label), rows: done.map(r => cols.map(cc => String(cc.f(r)).replace(/<[^>]+>/g, ''))) } }, { h: t('notes') }, { list: S.notes.map(x => PC.hhmm(x.slot * stp) + ' — ' + x.text) }] }),
        share: () => shareBox(title, summary),
      });
    },
  };

  /* ======================= Reports ======================= */
  function insights(R, A, cfg, kind, cap, fcAcc) {
    const out = [];
    if (A.sl != null) out.push(t(A.sl >= cfg.slTgt ? 'in.slMet' : 'in.slMiss', { v: pct(A.sl), tg: cfg.slTgt }));
    if (A.slCnt) out.push(t('in.ivHit', { h: fmt(A.slHit), n: fmt(A.slCnt), p: pct(A.slHit / A.slCnt * 100, 0) }));
    // worst window: hour of day with lowest weighted SL
    const hod = PC.group(R, 'hod', cfg).filter(g => g.a.sl != null);
    if (hod.length) { const w = hod.slice().sort((a, b) => a.a.sl - b.a.sl)[0]; if (w.a.sl < cfg.slTgt) out.push(t('in.worstHour', { h: w.key, v: pct(w.a.sl) })); const pk = hod.slice().sort((a, b) => b.a.vol - a.a.vol)[0]; out.push(t('in.peakHour', { h: pk.key, v: fmt(pk.a.vol) })); }
    if (A.abPct != null) out.push(t(A.abPct <= cfg.abTgt ? 'in.abOk' : 'in.abHigh', { v: pct(A.abPct, 2), tg: cfg.abTgt }));
    if (A.aht != null) out.push(t(A.aht <= cfg.ahtTgt ? 'in.ahtOk' : 'in.ahtHigh', { v: fmt(A.aht), tg: cfg.ahtTgt }));
    if (A.accIv != null) out.push(t('in.fcAcc', { v: pct(A.accIv), d: pct(A.accDay) }));
    if (cap) {
      if (cap.underIv) out.push(t('in.under', { n: fmt(cap.underIv), h: fmt(cap.shortHrs, 1) }));
      if (kind !== 'daily' && cap.gapHC != null) out.push(t(cap.gapHC >= 0 ? 'in.capOk' : 'in.capShort', { r: fmt(cap.reqHC, 1), a: fmt(cap.availHC), g: fmt(Math.abs(cap.gapHC), 1) }));
    }
    if (fcAcc != null) out.push(t('in.ourFc', { v: pct(fcAcc) }));
    return out;
  }
  window.insights = insights;
  V.rep = {
    icon: 'doc', title: 'nav.rep',
    render(el, rer) {
      const st = uiState('rep', { type: 'daily', d: null, q: '', camp: '', lang: '', notes: {} });
      if (!S.lastDate) { el.innerHTML = String(html`<div class="vh"><div><h1>${t('nav.rep')}</h1></div></div>${emptyData()}`); return; }
      if (!st.d || st.d > S.lastDate) st.d = S.lastDate;
      const cfg = S.cfg, kind = st.type;
      const [a, b] = kind === 'daily' ? [st.d, st.d] : kind === 'weekly' ? weekRange(st.d) : periodRange('month', st.d);
      const R = recs({ from: a, to: b, q: st.q, camp: st.camp, lang: st.lang }), A = PC.agg(R, cfg);
      const rq = PC.withReq(R, cfg), cap = PC.capSummary(rq, cfg, (S.hc && S.hc.total) || cfg.hcTotal);
      const gran = kind === 'daily' ? 'h' : kind === 'exec' ? 'w' : 'd';
      const G = PC.group(R, gran, cfg), Gc = PC.group(R, kind === 'daily' ? '15' : 'd', cfg);
      if (kind === 'daily' && st.notes[a] === undefined) { st.notes[a] = null; Store.list('notes/' + a + '/n').then(l => { st.notes[a] = l; rer(); }).catch(() => { st.notes[a] = []; }); }
      const notes = (kind === 'daily' && st.notes[a]) || [];
      const ins = insights(R, A, cfg, kind, cap);
      const kp = [[t('offered'), fmt(A.vol), ''], [t('answered'), fmt(A.hnd), ''], [t('abandonPct'), pct(A.abPct, 2), PC.rag('ab', A.abPct, cfg)], [t('sl'), pct(A.sl), PC.rag('sl', A.sl, cfg)], [t('aht'), fmt(A.aht) + ' ' + t('secShort'), PC.rag('aht', A.aht, cfg)], [t('asa'), fmt(A.asa, 1) + ' ' + t('secShort'), PC.rag('asa', A.asa, cfg)], [t('fcAccuracy'), pct(A.accIv), PC.rag('acc', A.accIv, cfg)]];
      if (kind !== 'daily') kp.push([t('reqHC'), fmt(cap.reqHC, 1) + ' / ' + fmt(cap.availHC), PC.rag('gapPct', cap.gapPct, cfg)]);
      const cols = [
        { label: kind === 'daily' ? t('hour') : kind === 'exec' ? t('week') : t('date'), f: r => kind === 'daily' ? r.key.slice(11) : kind === 'exec' ? fmtDate(r.key) : fmtDate(r.key, true), x: r => r.key },
        { label: t('offered'), n: 1, f: r => fmt(r.a.vol), x: r => r.a.vol }, { label: t('forecastShort'), n: 1, f: r => fmt(r.a.volF), x: r => r.a.volF },
        { label: t('abandonPct'), n: 1, f: r => pct(r.a.abPct, 2), x: r => r.a.abPct, rag: r => PC.rag('ab', r.a.abPct, cfg) },
        { label: t('aht'), n: 1, f: r => fmt(r.a.aht), x: r => r.a.aht }, { label: t('sl'), n: 1, f: r => pct(r.a.sl), x: r => r.a.sl, rag: r => PC.rag('sl', r.a.sl, cfg) },
        { label: t('staffedAvg'), n: 1, f: r => fmt(r.a.hcAvg, 1), x: r => r.a.hcAvg },
      ];
      const title = t('rt.' + kind), period = a === b ? fmtDate(a, true) : fmtDate(a) + ' — ' + fmtDate(b);
      const scope = [st.camp, st.lang, st.q].filter(Boolean).join(' · ') || t('allQueues');
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.rep')}</h1><p>${t('repSub')}</p></div><span class="sp"></span>${exportBar('rep')}</div>
      <div class="card mb"><div class="tools">${seg('type', st.type, [['daily', t('rt.daily')], ['weekly', t('rt.weekly')], ['monthly', t('rt.monthly')], ['exec', t('rt.exec')]])}
        <label class="field"><span>${t('refDate')}</span><input type="date" data-f="d" value="${st.d}" min="${S.firstDate}" max="${S.lastDate}"></label>${queueFilters(st)}</div></div>
      <div class="sheet" id="sheet" dir="${S.lang === 'ar' ? 'rtl' : 'ltr'}">
        <div class="rh"><img src="img/logo.png" alt="Asiacell"><div><h2>${title}</h2><span>Planner · ${t('appSub')} · ${period} · ${scope}</span></div></div>
        ${S.hasDemo ? html`<p><span class="badge demo">${t('demoData')}</span></p>` : ''}
        <div class="kgrid">${kp.map(k => html`<div class="k"><div class="l">${k[0]}</div><div class="v">${k[1]}</div>${k[2] ? ragChip(k[2]) : ''}</div>`)}</div>
        <h3>${t('keyInsights')}</h3><ul class="ins">${ins.map(x => html`<li>${x}</li>`)}</ul>
        <h3>${kind === 'daily' ? t('intradayCalls') : t('dailyCalls')}</h3><div class="fig"><canvas id="rc1"></canvas></div>
        ${kind === 'exec' ? '' : html`<h3>${t('slAbandon')}</h3><div class="fig sm"><canvas id="rc2"></canvas></div>`}
        <h3>${kind === 'daily' ? t('byHour') : kind === 'exec' ? t('byWeek') : t('byDay')}</h3>
        <div class="tscroll"><table><thead><tr>${cols.map(c => html`<th class="${c.n ? 'n' : ''}">${c.label}</th>`)}</tr></thead><tbody>${G.map(r => html`<tr>${cols.map(c => html`<td class="${c.n ? 'n' : ''} ${c.rag ? c.rag(r) : ''}">${c.f(r)}</td>`)}</tr>`)}</tbody>
          <tfoot><tr>${cols.map((c, i) => html`<td class="${c.n ? 'n' : ''}">${i ? c.f({ a: A }) : t('total')}</td>`)}</tr></tfoot></table></div>
        ${kind !== 'daily' ? html`<h3>${t('capacity')}</h3><table><tbody>
          <tr><td>${t('reqNetHrs')}</td><td class="n">${fmt(cap.netHrs)}</td></tr><tr><td>${t('reqGrossHrs')}</td><td class="n">${fmt(cap.grossHrs)}</td></tr>
          <tr><td>${t('reqHC')}</td><td class="n">${fmt(cap.reqHC, 1)}</td></tr><tr><td>${t('availHC')}</td><td class="n">${fmt(cap.availHC)}</td></tr>
          <tr><td>${t('gapHC')}</td><td class="n ${PC.rag('gapPct', cap.gapPct, cfg)}">${sgn(cap.gapHC, 1)}</td></tr><tr><td>${t('staffedHrs')}</td><td class="n">${fmt(cap.staffedHrs)}</td></tr></tbody></table>` : ''}
        ${kind === 'daily' ? html`<h3>${t('notes')}</h3>${notes.length ? html`<ul class="ins">${notes.map(x => html`<li>${PC.hhmm(x.slot * 15)} — ${x.text}</li>`)}</ul>` : html`<p class="muted">${t('noNotes')}</p>`}` : ''}
        <div class="foot">${t('generatedBy', { who: userLabel(S.me.uid), at: new Date().toLocaleString('en-GB') })} · ${t('assumptionLine', { sl: cfg.slTgt, t: cfg.slT, o: cfg.occ, s: cfg.shrink, h: cfg.netHrs })}</div>
      </div>`);
      volumeChart('rc1', Gc, { white: true }); if (kind !== 'exec') slChart('rc2', Gc, { white: true });
      bindFilters(el, st, rer);
      const fname = 'Planner ' + title + ' ' + a;
      const summary = [title + ' — ' + period, scope, ...kp.map(k => k[0] + ': ' + k[1] + (k[2] ? ' (' + t('rag.' + k[2]) + ')' : '')), '', t('keyInsights') + ':', ...ins.map(x => '• ' + x)].join('\n');
      bindExport(el, 'rep', {
        xlsx: () => exportXlsx(fname, [{ name: t('summary'), aoa: [[t('kpi'), t('value'), t('status')], ...kp.map(k => [k[0], k[1], k[2] ? t('rag.' + k[2]) : '']), [], [t('keyInsights')], ...ins.map(x => [x])] }, { name: t('detailTable'), aoa: aoaFrom(cols, [...G, { key: t('total'), a: A }]) }]),
        pdf: () => exportPdf($('#sheet'), fname, false),
        docx: () => exportDocx(fname, { title, subtitle: period + ' · ' + scope, blocks: [{ kpis: kp }, { h: t('keyInsights') }, { list: ins }, { h: kind === 'daily' ? t('intradayCalls') : t('dailyCalls') }, { img: 'rc1' }, ...(kind === 'exec' ? [] : [{ h: t('slAbandon') }, { img: 'rc2' }]), { h: t('detailTable') }, { table: { head: cols.map(c => c.label), rows: G.map(r => cols.map(c => String(c.f(r)))) } }, ...(kind === 'daily' && notes.length ? [{ h: t('notes') }, { list: notes.map(x => PC.hhmm(x.slot * 15) + ' — ' + x.text) }] : [])] }),
        share: () => shareBox(title + ' ' + period, summary),
      });
    },
  };
})();

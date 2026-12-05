/* Planner — Import, Settings, Users & roles, Activity log, access gate */
(function () {
  'use strict';
  const V = window.Views;

  /* ======================= Import ======================= */
  const FIELD_KEYS = ['queue', 'date', 'time', 'datetime', 'step', 'vol', 'volF', 'hnd', 'ab', 'aht', 'ahtF', 'sl', 'slF', 'ansIn', 'asa', 'asaF', 'hcA', 'hcF', 'fteA', 'fteF', 'fteR', 'occA', 'occF'];
  async function readFile(file, st, rer) {
    const name = file.name, ext = (name.split('.').pop() || '').toLowerCase();
    st.srcName = name; st.busy = t('reading'); rer();
    try {
      if (['xlsx', 'xls', 'xlsm', 'csv', 'txt', 'tsv'].includes(ext)) {
        await loadScript('vendor/xlsx.full.min.js');
        let wb;
        if (ext === 'csv' || ext === 'txt' || ext === 'tsv') wb = XLSX.read(await file.text(), { type: 'string', raw: true });
        else wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
        let picked = null;
        for (const sn of wb.SheetNames) { const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null }); const h = PI.detectHeader(rows); if (h.kind) { picked = { rows, h, sheet: sn }; break; } if (!picked) picked = { rows, h, sheet: sn }; }
        return gotRows(picked.rows, st, rer, picked.h);
      }
      if (ext === 'docx') {
        await loadScript('vendor/mammoth.browser.min.js');
        const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
        const rows = PI.htmlTablesToRows(r.value);
        if (rows) return gotRows(rows, st, rer);
        const txt = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value; return gotText(txt, st, rer);
      }
      if (ext === 'pdf') {
        await loadScript('vendor/pdf.min.js');
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; let rows = [], text = '';
        for (let p = 1; p <= Math.min(pdf.numPages, 30); p++) { const pg = await pdf.getPage(p); const tc = await pg.getTextContent(); rows = rows.concat(PI.pdfItemsToRows(tc.items)); text += tc.items.map(i => i.str).join(' ') + '\n'; }
        const h = PI.detectHeader(rows); if (h.kind) return gotRows(rows, st, rer, h);
        return gotText(rows.map(r => r.join('  ')).join('\n') || text, st, rer);
      }
      if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(ext) || /^image\//.test(file.type)) return ocr(file, st, rer);
      st.busy = null; toast(t('unsupported'), true); rer();
    } catch (e) { console.error(e); st.busy = null; toast(t('readFailed') + ' ' + (e.message || ''), true); rer(); }
  }
  function gotRows(rows, st, rer, h) {
    h = h || PI.detectHeader(rows); st.busy = null;
    if (h.kind === 'roster') { st.stage = 'roster'; st.roster = PI.rosterToHC(rows, h.row, PC.todayLocal()); rer(); return; }
    if (h.kind === 'interval') {
      st.stage = 'map'; st.rows = rows; st.header = h.row; st.map = PI.autoMap(rows[h.row]);
      st.order = /^DD/i.test(h.fmt || '') ? 'DMY' : (S.cfg.dateOrder || 'MDY'); rebuild(st); rer(); return;
    }
    return gotText(rows.map(r => (r || []).join('  ')).join('\n'), st, rer);
  }
  function gotText(text, st, rer) {
    st.busy = null;
    const rows = PI.textToRows(text);
    if (rows && PI.detectHeader(rows).kind) return gotRows(rows, st, rer);
    st.stage = 'free'; st.text = text; st.free = PI.parseFreeText(text); rer();
  }
  async function ocr(file, st, rer) {
    st.busy = t('ocrLoading'); rer();
    try {
      await loadScript('ocr/tesseract.min.js');
      const base = new URL('ocr/', location.href).href;
      const worker = await Tesseract.createWorker(['eng', 'ara'], 1, { workerPath: base + 'worker-wrap.js', corePath: base, langPath: base + 'lang', workerBlobURL: false, cacheMethod: 'none', logger: m => { if (m.status === 'recognizing text') { const el = $('#ocrProg'); if (el) el.textContent = t('ocrRunning') + ' ' + Math.round(m.progress * 100) + '%'; } } });
      st.busy = t('ocrRunning'); rer();
      const r = await worker.recognize(file); await worker.terminate();
      st.ocrText = r.data.text; gotText(r.data.text, st, rer);
    } catch (e) { console.error(e); st.busy = null; st.stage = 'free'; st.text = ''; st.free = []; st.ocrFail = true; rer(); }
  }
  function rebuild(st) {
    st.res = PI.rowsToDays(st.rows, { map: st.map, headerRow: st.header, order: st.order, queue: st.queue || null, date: (st.map.date == null && st.map.datetime == null) ? (st.date || PC.todayLocal()) : null });
  }
  async function doImport(st, rer) {
    const res = st.res; if (!res || !res.days.length) return;
    if (st.importing) return;
    if (!S.hasReal && !st.confirmReal) { toast(t('confirmRealFirst'), true); return; }
    if (myRole() === 'rta' && res.days.some(d => Math.abs(PC.diffDays(d.d, PC.todayLocal())) > 1)) { toast(t('rtaTodayOnly'), true); return; }
    st.importing = true;
    st.busy = t('importing') + ' 0/' + res.days.length; rer();
    const n0 = Date.now(); let i = 0, failed = 0;
    for (const d of res.days) {
      const key = d.q + '|' + d.d, cur = S.days.get(key);
      let doc;
      if (cur && !cur.demo && st.merge && (cur.st || 15) === d.st) {
        doc = clone(cur); delete doc._id;
        for (const f in d.c) { if (!doc.c[f]) doc.c[f] = new Array(d.c[f].length).fill(null); d.c[f].forEach((v, j) => { if (v != null) doc.c[f][j] = v; }); }
      } else doc = clone(d);
      Object.assign(doc, { demo: false, src: st.srcName || 'file', by: S.me.uid, at: new Date().toISOString() });
      try { await Store.set('iv/' + docId(d.q) + '_' + d.d, doc); } catch (e) { failed++; console.warn(e); if (e && e.code === 'quota_exceeded') { toast(t('quotaFull'), true); break; } }
      i++; const b = $('#impBusy'); if (b) b.textContent = t('importing') + ' ' + i + '/' + res.days.length; await sleep(40);
    }
    const newQ = res.queues.filter(q => !S.cfg.queues[q]);
    if (newQ.length && can('settings')) { const c = clone(S.cfg); newQ.forEach(q => { c.queues[q] = { camp: /arab/i.test(q) ? 'Arabic' : /kurd/i.test(q) ? 'Kurdish' : /eng/i.test(q) ? 'English' : '', lang: /arab/i.test(q) ? 'Arabic' : /kurd/i.test(q) ? 'Kurdish' : /eng/i.test(q) ? 'English' : '', ch: 'Inbound' }; }); try { await Store.set('cfg/main', c); } catch (e) { /* settings not writable */ } }
    try { await Store.col('imp').add({ at: new Date().toISOString(), by: S.me.uid, user: (S.users[S.me.uid] || {}).username || S.me.name || '', file: st.srcName || '', rows: res.rows, days: res.days.length - failed, from: res.from, to: res.to, queues: res.queues, ms: Date.now() - n0 }); } catch (e) { /* history optional */ }
    logAct('import', t('importLog', { f: st.srcName || '', n: res.rows, d: res.days.length - failed, from: res.from, to: res.to }));
    toast(failed ? t('importPartial', { ok: res.days.length - failed, bad: failed }) : t('importDone', { n: res.days.length }), !!failed);
    st.importing = false; S.ui.imp = { stage: 'pick' }; S.ui.dash = Object.assign({}, S.ui.dash || {}, { d: res.to }); location.hash = '#dash';
  }
  V.import = {
    icon: 'upload', title: 'nav.import',
    render(el, rer) {
      const st = uiState('imp', { stage: 'pick', merge: true });
      if (st.pendingRows) { const r = st.pendingRows; delete st.pendingRows; st.queue = st.queue || ''; gotRows(r, st, rer); return; }
      const canImp = can('import') || can('import.rtm');
      if (!canImp) { el.innerHTML = String(html`<div class="vh"><h1>${t('nav.import')}</h1></div><div class="card"><p>${t('noPermission')}</p></div>`); return; }
      const head = html`<div class="vh"><div><h1>${t('nav.import')}</h1><p>${t('impSub')}</p></div><span class="sp"></span>${st.stage !== 'pick' ? html`<button class="btn" data-act="restart" type="button">${t('startOver')}</button>` : ''}</div>`;
      const busy = st.busy ? html`<div class="alert i mb"><span id="impBusy">${st.busy}</span><span id="ocrProg"></span></div>` : '';
      let body = '';
      if (st.stage === 'pick') {
        body = html`<div class="grid g2">
          <div class="card"><header><h2>${t('fromFile')}</h2></header>
            <label class="drop" id="drop"><input type="file" id="file" hidden accept=".xlsx,.xls,.xlsm,.csv,.txt,.docx,.pdf,.png,.jpg,.jpeg,.webp"><b>${t('dropHere')}</b><span class="muted">${t('dropTypes')}</span></label>
            <p class="note mt">${t('impVerint')}</p></div>
          <div class="card"><header><h2>${t('fromText')}</h2></header>
            <textarea id="pasteBox" rows="8" dir="auto" placeholder="${t('pasteAnyPh')}"></textarea>
            <div class="tools mt"><button class="btn pri" data-act="pasteGo" type="button">${t('extract')}</button></div>
            <p class="note">${t('pasteNote')}</p></div></div>
          <div class="card mt"><header><h2>${t('impHistory')}</h2></header>${S.imports.length ? table([
            { label: t('when'), f: r => new Date(r.at).toLocaleString('en-GB') }, { label: t('user'), f: r => r.user || userLabel(r.by) }, { label: t('file'), f: r => r.file },
            { label: t('rows'), n: 1, f: r => fmt(r.rows) }, { label: t('days'), n: 1, f: r => fmt(r.days) }, { label: t('range'), f: r => fmtDate(r.from) + ' — ' + fmtDate(r.to) }, { label: t('queue'), f: r => (r.queues || []).join(', ') }],
          S.imports.slice().sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 30)) : html`<p class="muted">${t('noImports')}</p>`}</div>`;
      } else if (st.stage === 'map') {
        const H = st.rows[st.header] || [], res = st.res || { days: [] };
        const prev = PC.flatten(res.days.slice(0, 2), {}).slice(0, 8);
        body = html`<div class="kpis">${kpi(t('file'), html`<span style="font-size:16px">${st.srcName || ''}</span>`)}${kpi(t('rows'), fmt(res.rows))}${kpi(t('days'), fmt(res.days.length), res.from ? fmtDate(res.from) + ' — ' + fmtDate(res.to) : '')}${kpi(t('interval'), (res.step || '—') + ' ' + t('minShort'))}${kpi(t('queue'), fmt((res.queues || []).length), (res.queues || []).join(', '))}</div>
          ${(res.warnings || []).map(w => html`<div class="alert y mb">${t('warn.' + w.k, { n: w.n })}</div>`)}
          <div class="grid g2">
            <div class="card"><header><h2>${t('columnMap')}</h2><span class="sp"></span><small>${t('autoDetected')}</small></header>
              <div class="scroll" style="max-height:480px"><table><thead><tr><th>${t('field')}</th><th>${t('column')}</th></tr></thead><tbody>
              ${FIELD_KEYS.map(k => html`<tr><td>${t('fld.' + k)}</td><td><select data-map="${k}"><option value="">—</option>${H.map((h, i) => html`<option value="${i}" ${st.map[k] === i ? 'selected' : ''}>${h == null ? '#' + (i + 1) : String(h)}</option>`)}</select></td></tr>`)}</tbody></table></div></div>
            <div class="card"><header><h2>${t('options')}</h2></header>
              <div class="form" style="grid-template-columns:1fr">
                <label class="field"><span>${t('dateOrder')}</span><select data-o="order"><option value="MDY" ${st.order === 'MDY' ? 'selected' : ''}>MM/DD/YYYY</option><option value="DMY" ${st.order === 'DMY' ? 'selected' : ''}>DD/MM/YYYY</option></select></label>
                ${st.map.date == null && st.map.datetime == null ? html`<label class="field"><span>${t('defaultDate')}</span><input type="date" data-o="date" value="${st.date || PC.todayLocal()}"></label>` : ''}
                <label class="field"><span>${t('defaultQueue')}</span><input type="text" data-o="queue" value="${st.queue || ''}" placeholder="${S.queues[0] || 'Arabic Skill'}"></label>
                <label class="field" style="flex-direction:row;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" data-o="merge" ${st.merge ? 'checked' : ''}> ${t('mergeMode')}</label>
                ${!S.hasReal ? html`<label class="field alert y" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" data-o="confirmReal" ${st.confirmReal ? 'checked' : ''}> ${t('confirmReal')}</label>` : ''}
              </div>
              <h3 style="font-size:15px">${t('preview')}</h3>
              <div class="scroll"><table><thead><tr><th>${t('date')}</th><th>${t('interval')}</th><th>${t('queue')}</th><th class="n">${t('fld.vol')}</th><th class="n">${t('fld.hnd')}</th><th class="n">${t('fld.ab')}</th><th class="n">${t('fld.aht')}</th><th class="n">${t('fld.sl')}</th><th class="n">${t('fld.hcA')}</th></tr></thead>
              <tbody>${prev.map(r => html`<tr><td>${fmtDate(r.d)}</td><td>${PC.hhmm(r.min)}</td><td>${r.q}</td><td class="n">${fmt(r.vol)}</td><td class="n">${fmt(r.hnd)}</td><td class="n">${fmt(r.ab)}</td><td class="n">${fmt(r.aht)}</td><td class="n">${pct(r.sl, 0)}</td><td class="n">${fmt(r.hcA)}</td></tr>`)}</tbody></table></div>
              <div class="tools mt"><button class="btn pri" data-act="import" type="button" ${res.days.length && !st.busy ? '' : 'disabled'}>${t('importN', { n: fmt(res.days.length) })}</button></div>
              <p class="note">${t('importNote')}</p></div></div>`;
      } else if (st.stage === 'roster') {
        const R = st.roster, by = d => { const m = {}; R.rows.forEach(r => m[r[d]] = (m[r[d]] || 0) + r.n); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
        body = html`<div class="alert i mb">${t('rosterFound')}</div>
          <div class="kpis">${kpi(t('totalHC'), fmt(R.total), R.ended ? t('endedExcluded', { n: R.ended }) : '')}${kpi(t('groups'), fmt(R.rows.length))}</div>
          <div class="grid g3">${['site', 'ch', 'lang'].map(d => html`<div class="card"><header><h2>${t('by')} ${t('dim.' + d)}</h2></header><div class="bars">${by(d).map(([k, n]) => html`<div class="bar"><span>${hcLabel(d, k)}</span><span class="t"><i style="width:${(n / R.total * 100).toFixed(1)}%"></i></span><b>${fmt(n)}</b></div>`)}</div></div>`)}</div>
          <div class="card mt"><p class="note">${t('hcPrivacy')}</p>${!S.hc || S.hc.demo ? html`<label class="field alert y" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" data-o="confirmReal" ${st.confirmReal ? 'checked' : ''}> ${t('confirmReal')}</label>` : ''}
          <div class="tools mt"><button class="btn pri" data-act="saveRoster" type="button" ${can('hc.edit') ? '' : 'disabled'}>${t('saveHC')}</button></div></div>`;
      } else if (st.stage === 'free') {
        const q = st.queue || S.queues[0] || 'Arabic Skill', d = st.date || PC.todayLocal();
        body = html`${st.ocrFail ? html`<div class="alert y mb">${t('ocrFailed')}</div>` : ''}
          <div class="grid g2"><div class="card"><header><h2>${t('extractedText')}</h2></header><textarea id="freeTxt" rows="12" dir="auto">${st.text || ''}</textarea><div class="tools mt"><button class="btn" data-act="reparse" type="button">${t('extractAgain')}</button></div></div>
          <div class="card"><header><h2>${t('foundValues')}</h2></header>
            <div class="tools mb"><label class="field"><span>${t('date')}</span><input type="date" data-o="date" value="${d}"></label><label class="field"><span>${t('queue')}</span><input type="text" data-o="queue" value="${q}"></label></div>
            ${st.free && st.free.length ? html`<div class="scroll"><table><thead><tr><th>${t('interval')}</th>${['vol', 'hnd', 'ab', 'sl', 'aht', 'asa', 'hcA'].map(k => html`<th class="n">${t('fld.' + k)}</th>`)}</tr></thead><tbody>
              ${st.free.map((p, j) => html`<tr><td><input type="text" data-ft="${j}" value="${p.min != null ? PC.hhmm(p.min) : ''}" placeholder="HH:MM" style="min-width:80px"></td>${['vol', 'hnd', 'ab', 'sl', 'aht', 'asa', 'hcA'].map(k => html`<td><input type="number" step="any" data-fj="${j}" data-fk="${k}" value="${p.v[k] != null ? p.v[k] : ''}"></td>`)}</tr>`)}</tbody></table></div>
              <div class="tools mt"><button class="btn pri" data-act="saveFree" type="button" ${can('rtm.edit') || can('import') ? '' : 'disabled'}>${t('saveAll')}</button></div><p class="note">${t('freeNote')}</p>` : html`<p class="muted">${t('nothingFound')}</p>`}</div></div>`;
      }
      el.innerHTML = String(html`${head}${busy}${body}`);
      // bindings
      const file = $('#file', el), drop = $('#drop', el);
      if (file) file.addEventListener('change', () => { if (file.files[0]) readFile(file.files[0], st, rer); });
      if (drop) { ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('on'); })); ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('on'); })); drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) readFile(f, st, rer); }); }
      $$('[data-map]', el).forEach(s => s.addEventListener('change', () => { const k = s.dataset.map; if (s.value === '') delete st.map[k]; else { for (const x in st.map) if (st.map[x] === +s.value) delete st.map[x]; st.map[k] = +s.value; } rebuild(st); rer(); }));
      $$('[data-o]', el).forEach(i => i.addEventListener('change', () => { const k = i.dataset.o; st[k] = i.type === 'checkbox' ? i.checked : i.value; if (st.stage === 'map' && (k === 'order' || k === 'queue' || k === 'date')) { rebuild(st); rer(); } }));
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act;
        if (a === 'restart') { S.ui.imp = { stage: 'pick' }; rer(); }
        if (a === 'pasteGo') { const v = $('#pasteBox', el).value; if (!v.trim()) return; st.srcName = t('pastedText'); gotText(v, st, rer); }
        if (a === 'reparse') { st.text = $('#freeTxt', el).value; st.free = PI.parseFreeText(st.text); rer(); }
        if (a === 'import') doImport(st, rer);
        if (a === 'saveRoster') {
          if ((!S.hc || S.hc.demo) && !st.confirmReal) { toast(t('confirmRealFirst'), true); return; }
          const R = st.roster, doc = { total: R.total, ended: R.ended, rows: R.rows, ends: R.ends, tenure: R.tenure, asOf: R.asOf, src: st.srcName || '', demo: false, at: new Date().toISOString(), by: S.me.uid };
          try { await Store.set('hc/main', doc); logAct('import', t('rosterLog', { n: R.total, f: st.srcName || '' })); toast(t('saved')); S.ui.imp = { stage: 'pick' }; location.hash = '#hc'; } catch (err) { toast(t('saveFailed') + ' ' + (err.code || ''), true); }
        }
        if (a === 'saveFree') {
          const q = st.queue || S.queues[0] || 'Arabic Skill', d = st.date || PC.todayLocal(), stp = ((S.days.get(q + '|' + d) || {}).st) || 15;
          const ent = st.free.map((p, j) => { const tm = PI.parseTime($('[data-ft="' + j + '"]', el).value); const v = {}; $$('[data-fj="' + j + '"]', el).forEach(i => { if (i.value !== '') v[i.dataset.fk] = +i.value; }); return tm == null ? null : { i: Math.floor(tm / stp), v }; }).filter(x => x && Object.keys(x.v).length);
          if (!ent.length) { toast(t('needTime'), true); return; }
          try { await saveSlots(q, d, ent, st.srcName || 'text'); toast(t('savedN', { n: ent.length })); S.ui.imp = { stage: 'pick' }; S.ui.rtm = Object.assign({}, S.ui.rtm || {}, { d, q }); location.hash = '#rtm'; } catch (err) { toast(t('saveFailed') + ' ' + (err.code || ''), true); }
        }
      });
    },
  };

  /* ======================= Settings ======================= */
  V.set = {
    icon: 'gear', title: 'nav.set',
    render(el, rer) {
      const st = uiState('set', { draft: null, dirty: false });
      if (!st.draft || !st.dirty) st.draft = clone(S.cfg);
      const c = st.draft, edit = can('settings'), dis = edit ? '' : 'disabled';
      const nf = (path, label, step) => { const v = path.split('.').reduce((o, k) => o && o[k], c); return html`<label class="field"><span>${label}</span><input type="number" step="${step || 'any'}" data-p="${path}" value="${v}" ${dis}></label>`; };
      const listBox = k => html`<div class="field"><span>${t('list.' + k)}</span><div class="chips">${c.lists[k].map((v, i) => html`<span class="chip">${v}${edit ? html`<button type="button" data-rm="${k}:${i}" aria-label="${t('delete')}">✕</button>` : ''}</span>`)}</div>${edit ? html`<div class="tools mt"><input type="text" data-add-in="${k}" placeholder="${t('addItem')}" style="flex:1"><button class="btn sm" type="button" data-add="${k}">${t('add')}</button></div>` : ''}</div>`;
      const qs = [...new Set([...Object.keys(c.queues || {}), ...S.queues])];
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.set')}</h1><p>${t('setSub')}</p></div><span class="sp"></span>${edit ? html`<div class="tools"><button class="btn" data-act="revert" type="button" ${st.dirty ? '' : 'disabled'}>${t('revert')}</button><button class="btn pri" data-act="save" type="button" ${st.dirty ? '' : 'disabled'}>${t('saveSettings')}</button></div>` : html`<span class="badge">${t('readOnly')}</span>`}</div>
      <div class="grid g2">
        <div class="card"><h2>${t('sec.targets')}</h2><div class="form mt">${nf('slTgt', t('as.slTgt'))}${nf('slT', t('as.slT'))}${nf('abTgt', t('as.abTgt'))}${nf('ahtTgt', t('as.ahtTgt'))}${nf('asaTgt', t('as.asaTgt'))}${nf('accTgt', t('as.accTgt'))}</div></div>
        <div class="card"><h2>${t('sec.capacity')}</h2><div class="form mt">${nf('occ', t('as.occ'))}${nf('shrink', t('as.shrink'))}${nf('netHrs', t('as.netHrs'))}${nf('shiftHrs', t('as.shiftHrs'))}${nf('breakN', t('as.breakN'), 1)}${nf('breakMin', t('as.breakMin'))}${nf('hcTotal', t('as.hcTotal'), 1)}
          <label class="field"><span>${t('as.weekStart')}</span><select data-p="weekStart" ${dis}>${[0, 1, 2, 3, 4, 5, 6].map(d => html`<option value="${d}" ${+c.weekStart === d ? 'selected' : ''}>${I18N.days[S.lang][d]}</option>`)}</select></label></div></div>
        <div class="card"><h2>${t('sec.rag')}</h2><p class="note">${t('ragNote')}</p><div class="form">${nf('rag.sl', t('rg.sl'))}${nf('rag.ab', t('rg.ab'))}${nf('rag.aht', t('rg.aht'))}${nf('rag.acc', t('rg.acc'))}${nf('rag.gap', t('rg.gap'))}</div></div>
        <div class="card"><h2>${t('sec.rtm')}</h2><div class="form mt">${nf('rtm.slAlert', t('as.slAlert'))}${nf('rtm.abAlert', t('as.abAlert'))}${nf('rtm.dev', t('as.dev'))}</div></div>
      </div>
      <div class="card mt"><h2>${t('sec.queues')}</h2><p class="note">${t('queuesNote')}</p>
        <div class="scroll"><table><thead><tr><th>${t('queue')}</th><th>${t('campaign')}</th><th>${t('language')}</th><th>${t('channel')}</th></tr></thead><tbody>
        ${qs.map(q => { const m = c.queues[q] || {}; const sel = (k, list) => html`<select data-q="${q}" data-qk="${k}" ${dis}><option value="">—</option>${list.map(v => html`<option ${m[k] === v ? 'selected' : ''}>${v}</option>`)}</select>`; return html`<tr><td>${q}</td><td>${sel('camp', c.lists.campaigns)}</td><td>${sel('lang', c.lists.languages)}</td><td>${sel('ch', c.lists.channels)}</td></tr>`; })}</tbody></table></div></div>
      <div class="card mt"><h2>${t('sec.lists')}</h2><div class="grid g2 mt">${listBox('campaigns')}${listBox('languages')}${listBox('regions')}${listBox('channels')}</div></div>
      <div class="card mt"><h2>${t('sec.general')}</h2><div class="form mt">
        <label class="field" style="grid-column:1/-1"><span>${t('as.appUrl')}</span><input type="text" data-p="appUrl" value="${c.appUrl || ''}" placeholder="https://claude.ai/…" ${dis} dir="ltr"></label>
        <label class="field"><span>${t('as.dateOrder')}</span><select data-p="dateOrder" ${dis}><option value="MDY" ${c.dateOrder === 'MDY' ? 'selected' : ''}>MM/DD/YYYY (Verint)</option><option value="DMY" ${c.dateOrder === 'DMY' ? 'selected' : ''}>DD/MM/YYYY</option></select></label>
        ${nf('histMonths', t('as.histMonths'), 1)}
        <label class="field"><span>${t('as.adminUser')}</span><input type="text" data-p="adminUser" value="${c.adminUser || ''}" ${dis} dir="ltr"></label></div></div>
      ${myRole() === 'admin' ? html`<div class="card mt"><h2>${t('sec.data')}</h2><p class="note">${t('dataNote')}</p>
        <div class="tools mt">${S.owner ? html`<button class="btn" data-act="demo" type="button">${t('loadDemo')}</button>` : ''}<button class="btn" data-act="delDemo" type="button" ${S.hasDemo || (S.hc && S.hc.demo) ? '' : 'disabled'}>${t('deleteDemo')}</button></div>
        <div class="tools mt"><label class="field"><span>${t('from')}</span><input type="date" id="delFrom" value="${S.firstDate || ''}"></label><label class="field"><span>${t('to')}</span><input type="date" id="delTo" value="${S.lastDate || ''}"></label>
          <label class="field"><span>${t('queue')}</span><select id="delQ"><option value="">${t('all')}</option>${S.queues.map(q => html`<option>${q}</option>`)}</select></label><button class="btn" data-act="delRange" type="button" style="align-self:end">${t('deleteRange')}</button></div>
        <p class="note">${t('storedDays', { n: fmt(S.days.size) })}</p>
        <h3 style="font-size:15px;margin-top:18px">${t('backupTitle')}</h3><p class="note">${t('backupNote')}</p>
        <div class="tools"><button class="btn pri" data-act="backup" type="button">${t('backupNow')}</button><label class="btn" style="cursor:pointer">${t('restoreFile')}<input type="file" id="rsFile" accept=".json,application/json" hidden></label></div></div>` : ''}`);
      const rf = $('#rsFile', el); if (rf) rf.addEventListener('change', () => { if (rf.files[0]) Backup.restoreDialog(rf.files[0]); rf.value = ''; });
      const setPath = (path, v) => { const ks = path.split('.'); let o = c; for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]]; o[ks[ks.length - 1]] = v; st.dirty = true; };
      $$('[data-p]', el).forEach(i => i.addEventListener('change', () => { const v = i.type === 'number' ? (i.value === '' ? null : +i.value) : (i.dataset.p === 'weekStart' ? +i.value : i.value); setPath(i.dataset.p, v); rer(); }));
      $$('[data-q]', el).forEach(s => s.addEventListener('change', () => { c.queues[s.dataset.q] = Object.assign({}, c.queues[s.dataset.q] || {}, { [s.dataset.qk]: s.value }); st.dirty = true; rer(); }));
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-act],[data-rm],[data-add]'); if (!b) return;
        if (b.dataset.rm) { const [k, i] = b.dataset.rm.split(':'); c.lists[k].splice(+i, 1); st.dirty = true; rer(); return; }
        if (b.dataset.add) { const k = b.dataset.add, inp = $('[data-add-in="' + k + '"]', el), v = inp.value.trim(); if (v && !c.lists[k].includes(v)) { c.lists[k].push(v); st.dirty = true; rer(); } return; }
        const a = b.dataset.act;
        if (a === 'revert') { st.dirty = false; st.draft = null; rer(); }
        if (a === 'save') {
          const bad = ['slTgt', 'slT', 'occ', 'shrink', 'netHrs'].filter(k => !(c[k] > 0)) .concat(c.shrink >= 100 ? ['shrink'] : []).concat(c.occ > 100 ? ['occ'] : []);
          if (bad.length) { toast(t('invalidValues') + ': ' + bad.map(k => t('as.' + k)).join(', '), true); return; }
          const changed = Object.keys(c).filter(k => JSON.stringify(c[k]) !== JSON.stringify(S.cfg[k]));
          try { await Store.set('cfg/main', c); logAct('settings', t('settingsChanged') + ': ' + changed.join(', ')); toast(t('saved')); st.dirty = false; st.draft = null; rer(); } catch (err) { toast(t('saveFailed') + ' ' + (err.code || ''), true); }
        }
        if (a === 'backup') { try { await Backup.download(); } catch (err) { toast(t('backupFailed') + ' (' + (errCode(err) || err.message) + ')', true); } }
        if (a === 'delDemo') { if (await confirmBox(t('deleteDemo'), t('deleteDemoQ'))) Demo.remove(); }
        if (a === 'delRange') {
          const f = $('#delFrom', el).value, to = $('#delTo', el).value, q = $('#delQ', el).value;
          const list = [...S.days.values()].filter(d => d.d >= f && d.d <= to && (!q || d.q === q));
          if (!list.length) { toast(t('nothingToDelete')); return; }
          if (!await confirmBox(t('deleteRange'), t('deleteRangeQ', { n: list.length, f: fmtDate(f), to: fmtDate(to) }), t('delete'))) return;
          let n = 0; for (const d of list) { try { await Store.del('iv/' + docId(d.q) + '_' + d.d); n++; } catch (err) { console.warn(err); } }
          logAct('delete', t('deletedDays', { n, f, to, q: q || t('all') })); toast(t('deletedN', { n }));
        }
      });
    },
  };

  /* ======================= Users & roles ======================= */
  V.users = {
    icon: 'key', title: 'nav.users',
    render(el, rer) {
      const st = uiState('users', { q: '' });
      const all = Object.entries(S.users).map(([id, u]) => Object.assign({ id }, u));
      const pend = all.filter(u => u.status === 'pending').sort((a, b) => (a.at < b.at ? 1 : -1));
      const users = all.filter(u => u.status !== 'pending').filter(u => !st.q || (u.name + ' ' + u.username + ' ' + u.email).toLowerCase().includes(st.q.toLowerCase())).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
      const roleSel = (id, cur, d) => html`<select data-role="${id}" ${d ? 'disabled' : ''}>${ROLES.map(r => html`<option value="${r}" ${cur === r ? 'selected' : ''}>${t('role.' + r)}</option>`)}</select>`;
      const ver = u => u.verified ? html`<span class="rag g">${t('verified')}</span>` : html`<span class="rag y">${t('notVerified')}</span>`;
      const appUrl = (window.PLANNER_CONFIG || {}).appUrl || '';
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.users')}</h1><p>${t('usersSub')}</p></div></div>
      <div class="card mb"><h2>${t('howAccess')}</h2><ol class="note"><li>${t('ha.1', { url: appUrl })}</li><li>${t('ha.2')}</li><li>${t('ha.3')}</li><li>${t('ha.4')}</li></ol>
        <div class="tools"><button class="btn sm" data-act="share" type="button">${t('shareLink')}</button></div>
        <div class="scroll mt"><table class="stack"><thead><tr><th>${t('role')}</th><th>${t('canDo')}</th></tr></thead><tbody>${ROLES.map(r => html`<tr><td><b>${t('role.' + r)}</b></td><td style="white-space:normal">${t('rd.' + r)}</td></tr>`)}</tbody></table></div></div>
      <div class="card mb"><header><h2>${t('pending')}</h2><small>${fmt(pend.length)}</small></header>
        ${pend.length ? html`<div class="scroll"><table class="stack"><thead><tr><th>${t('name')}</th><th>${t('username')}</th><th>${t('email')}</th><th>${t('emailCheck')}</th><th>${t('when')}</th><th>${t('role')}</th><th></th></tr></thead><tbody>
        ${pend.map(u => html`<tr><td>${u.name || '—'}</td><td dir="ltr">${u.username || ''}</td><td dir="ltr">${u.email || ''}</td><td>${ver(u)}</td><td>${u.at ? new Date(u.at).toLocaleString('en-GB') : ''}</td><td>${roleSel('p:' + u.id, 'exec')}</td><td class="tools"><button class="btn sm pri" data-ok="${u.id}" type="button">${t('approve')}</button><button class="btn sm" data-no="${u.id}" type="button">${t('reject')}</button></td></tr>`)}</tbody></table></div>` : html`<p class="muted">${t('noPending')}</p>`}</div>
      <div class="card"><header><h2>${t('activeUsers')}</h2><small>${fmt(users.length)}</small><span class="sp"></span><input type="search" data-f="q" value="${st.q}" placeholder="${t('search')}" style="max-width:220px"></header>
        <div class="scroll"><table class="stack"><thead><tr><th>${t('name')}</th><th>${t('username')}</th><th>${t('email')}</th><th>${t('role')}</th><th>${t('status')}</th><th></th></tr></thead><tbody>
        ${users.map(u => { const self = u.id === S.me.uid; return html`<tr><td>${u.name || '—'} ${self ? html`<span class="badge">${t('you')}</span>` : ''}</td><td dir="ltr"><input type="text" data-un="${u.id}" value="${u.username || ''}" style="min-width:140px"></td><td dir="ltr">${u.email || ''}</td><td>${roleSel(u.id, u.role, self)}</td><td>${u.status === 'disabled' ? html`<span class="rag r">${t('disabled')}</span>` : html`<span class="rag g">${t('active')}</span>`}</td><td class="tools">${self ? '' : html`<button class="btn sm" data-tog="${u.id}" type="button">${u.status === 'disabled' ? t('enable') : t('disable')}</button><button class="btn sm" data-rmu="${u.id}" type="button">${t('remove')}</button>`}</td></tr>`; })}</tbody></table></div>
        <p class="note mt">${t('usersNote')}</p></div>`);
      const write = async (id, patch, what) => { try { await Store.update('users/' + id, patch); logAct('role', what); toast(t('saved')); } catch (err) { toast(t('saveFailed') + ' (' + errCode(err) + ')', true); } };
      const nm = id => { const u = S.users[id] || {}; return u.username || u.name || u.email || id; };
      bindFilters(el, st, rer);
      $$('[data-role]', el).forEach(s2 => s2.addEventListener('change', () => { const id = s2.dataset.role; if (id.includes(':')) return; write(id, { role: s2.value }, t('roleChanged', { u: nm(id), r: t('role.' + s2.value) })); }));
      $$('[data-un]', el).forEach(i => i.addEventListener('change', () => { write(i.dataset.un, { username: i.value.trim() }, t('usernameChanged', { u: i.value.trim() })); }));
      el.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.act === 'share') shareBox('Planner', t('inviteText', { url: appUrl }));
        if (b.dataset.ok) { const id = b.dataset.ok, role = $('[data-role="p:' + id + '"]', el).value; await write(id, { role, status: 'active', approvedBy: S.me.uid, approvedAt: new Date().toISOString() }, t('approvedLog', { u: nm(id), r: t('role.' + role) })); }
        if (b.dataset.no) { const id = b.dataset.no; if (!await confirmBox(t('reject'), t('rejectQ'))) return; await write(id, { status: 'disabled', role: null }, t('rejectedLog', { u: nm(id) })); }
        if (b.dataset.tog) { const id = b.dataset.tog, u = S.users[id]; await write(id, { status: u.status === 'disabled' ? 'active' : 'disabled' }, t(u.status === 'disabled' ? 'enabledLog' : 'disabledLog', { u: nm(id) })); }
        if (b.dataset.rmu) { const id = b.dataset.rmu; if (!await confirmBox(t('remove'), t('removeQ'))) return; try { await Store.del('users/' + id); logAct('role', t('removedLog', { u: nm(id) })); } catch (err) { toast(t('saveFailed') + ' (' + errCode(err) + ')', true); } }
      });
    },
  };

  /* ======================= Activity log ======================= */
  V.log = {
    icon: 'list', title: 'nav.log',
    render(el, rer) {
      const st = uiState('log', { data: null, loading: false, u: '', a: '', s: '' });
      if (!st.data && !st.loading) {
        st.loading = true;
        const ids = [...new Set([...Object.keys(S.users), S.me.uid, 'legacy-artifact'])];
        Promise.all(ids.map(id => Store.list('log/' + id + '/d').catch(() => []))).then(all => { st.data = all.flat().flatMap(d => (d.e || []).map(e => Object.assign({ uid: d.uid }, e))).sort((a, b) => a.at < b.at ? 1 : -1); st.loading = false; rer(); });
      }
      const data = (st.data || []).filter(e => (!st.u || e.uid === st.u) && (!st.a || e.act === st.a) && (!st.s || (e.what + ' ' + e.user).toLowerCase().includes(st.s.toLowerCase())));
      const acts = [...new Set((st.data || []).map(e => e.act))];
      const cols = [{ label: t('when'), f: r => new Date(r.at).toLocaleString('en-GB'), x: r => r.at }, { label: t('user'), f: r => r.user || userLabel(r.uid), x: r => r.user || r.uid }, { label: t('action'), f: r => t('act.' + r.act), x: r => r.act }, { label: t('details'), f: r => r.what, x: r => r.what }];
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.log')}</h1><p>${t('logSub')}</p></div><span class="sp"></span><div class="tools"><button class="btn" data-act="reload" type="button">${t('refresh')}</button>${can('export') ? html`<button class="btn" data-act="xlsx" type="button">Excel</button>` : ''}</div></div>
      <div class="card mb"><div class="tools">
        <label class="field"><span>${t('user')}</span><select data-f="u"><option value="">${t('all')}</option>${[...new Set((st.data || []).map(e => e.uid))].map(id => html`<option value="${id}" ${st.u === id ? 'selected' : ''}>${userLabel(id)}</option>`)}</select></label>
        <label class="field"><span>${t('action')}</span><select data-f="a"><option value="">${t('all')}</option>${acts.map(a => html`<option value="${a}" ${st.a === a ? 'selected' : ''}>${t('act.' + a)}</option>`)}</select></label>
        <label class="field" style="flex:1 1 200px"><span>${t('search')}</span><input type="search" data-f="s" value="${st.s}"></label></div></div>
      <div class="card">${st.loading ? html`<p class="muted">${t('loading')}</p>` : table(cols, data, { h: 620, stack: true })}<p class="note mt">${t('logNote')}</p></div>`);
      bindFilters(el, st, rer);
      el.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; if (b.dataset.act === 'reload') { st.data = null; rer(); } if (b.dataset.act === 'xlsx') exportXlsx('Planner Activity ' + stamp(), [{ name: t('nav.log'), aoa: aoaFrom(cols, data) }]); });
    },
  };

  /* ======================= Sign-in, registration and approval gate ======================= */
  const authMsg = e => { const c = String((e && e.code) || '').replace('auth/', ''); const k = 'authErr.' + c; const m = t(k); return m === k ? (t('authErr.generic') + (c ? ' (' + c + ')' : '')) : m; };
  window.renderGate = function (root, kind) {
    S.me = S.me || { uid: '', name: '', email: '' };
    const st = uiState('gate', { tab: 'in', msg: '', err: '' });
    const u = S.users[S.me.uid] || {};
    const head = html`<div class="lg"><img src="img/logo.png" alt="Asiacell"><div><b style="font-size:22px">Planner</b><div style="font-size:12px;opacity:.9">${t('appSub')}</div></div><span style="flex:1"></span><button class="btn sm" data-act="lang" type="button" style="background:rgb(255 255 255/.15);color:#fff;border:0">${S.lang === 'ar' ? 'English' : 'العربية'}</button></div>`;
    const msg = html`${st.err ? html`<div class="alert r mt">${st.err}</div>` : ''}${st.msg ? html`<div class="alert g mt">${st.msg}</div>` : ''}`;
    const install = html`<div class="tools mt" style="justify-content:center">${App.canInstall() ? html`<button class="btn sm" data-act="install" type="button">${t('installApp')}</button>` : (!App.standalone() ? html`<button class="btn sm" data-act="howInstall" type="button">${t('howInstall')}</button>` : '')}</div>`;
    let body;
    if (kind === 'login') {
      const tabs = html`<div class="seg" style="width:100%;margin-bottom:12px"><button type="button" data-tab="in" class="${st.tab === 'in' ? 'on' : ''}" style="flex:1">${t('signIn')}</button><button type="button" data-tab="up" class="${st.tab === 'up' ? 'on' : ''}" style="flex:1">${t('createAccount')}</button></div>`;
      if (st.tab === 'up') body = html`${tabs}<form id="upForm" class="grid">
          <label class="field"><span>${t('fullName')}</span><input type="text" name="name" required autocomplete="name"></label>
          <label class="field"><span>${t('username')} (${t('domainUser')})</span><input type="text" name="username" required dir="ltr" placeholder="name.surname" autocomplete="username"></label>
          <label class="field"><span>${t('email')}</span><input type="email" name="email" required dir="ltr" autocomplete="email"></label>
          <label class="field"><span>${t('password')}</span><input type="password" name="password" required minlength="8" autocomplete="new-password" dir="ltr"></label>
          <label class="field"><span>${t('confirmPassword')}</span><input type="password" name="password2" required minlength="8" autocomplete="new-password" dir="ltr"></label>
          <p class="note" style="margin:0">${t('pwdAdvice')}</p>
          <button class="btn pri" type="submit">${t('createAccount')}</button></form>${msg}`;
      else if (st.tab === 'forgot') body = html`<h2>${t('forgotTitle')}</h2><p class="muted">${t('forgotTxt')}</p><form id="fgForm" class="grid"><label class="field"><span>${t('email')}</span><input type="email" name="email" required dir="ltr" autocomplete="email"></label><button class="btn pri" type="submit">${t('sendReset')}</button></form>${msg}<p class="mt"><button class="btn sm" data-tab="in" type="button">${t('backToSignIn')}</button></p>`;
      else body = html`${tabs}<form id="inForm" class="grid">
          <label class="field"><span>${t('email')}</span><input type="email" name="email" required dir="ltr" autocomplete="email"></label>
          <label class="field"><span>${t('password')}</span><input type="password" name="password" required autocomplete="current-password" dir="ltr"></label>
          <button class="btn pri" type="submit">${t('signIn')}</button></form>${msg}
          <p class="mt" style="text-align:center"><button class="btn sm" data-tab="forgot" type="button">${t('forgotPassword')}</button></p>`;
    } else if (kind === 'verify') {
      body = html`<h2>${t('verifyTitle')}</h2><p class="muted">${t('verifyTxt', { e: S.me.email })}</p>${msg}
        <div class="grid mt"><button class="btn pri" data-act="verified" type="button">${t('iVerified')}</button><button class="btn" data-act="resend" type="button">${t('resendVerify')}</button><button class="btn" data-act="out" type="button">${t('signOut')}</button></div>`;
    } else if (kind === 'disabled') {
      body = html`<h2>${t('gate.disabled')}</h2><p class="muted">${t('gate.disabledTxt')}</p><div class="grid mt"><button class="btn" data-act="out" type="button">${t('signOut')}</button></div>`;
    } else {
      body = html`<h2>${t('gate.pending')}</h2><p class="muted">${t('gate.pendingTxt')}</p>
        <div class="alert i mt"><div><b>${u.name || S.me.name || ''}</b><br><span dir="ltr">${S.me.email || ''}</span>${u.username ? html`<br><span dir="ltr">${u.username}</span>` : ''}</div></div>
        ${S.me.verified ? html`<div class="alert g mt">${t('emailVerifiedOk')}</div>` : html`<div class="alert y mt">${t('emailNotVerified')}</div>`}${msg}
        <div class="grid mt">${S.me.verified ? '' : html`<button class="btn" data-act="verified" type="button">${t('iVerified')}</button><button class="btn" data-act="resend" type="button">${t('resendVerify')}</button>`}<button class="btn" data-act="out" type="button">${t('signOut')}</button></div>`;
    }
    root.innerHTML = String(html`<div class="gate"><div class="box">${head}${body}${install}</div></div>`);
    const busy = (f, on) => { const b = f && f.querySelector('button[type=submit]'); if (b) { b.disabled = on; b.textContent = on ? t('pleaseWait') : b.dataset.l || b.textContent; } };
    const fin = $('#inForm', root), fup = $('#upForm', root), ffg = $('#fgForm', root);
    if (fin) fin.addEventListener('submit', async e => {
      e.preventDefault(); const fd = new FormData(fin); st.err = ''; st.msg = ''; busy(fin, true);
      try { await FB.signInWithEmailAndPassword(Store.auth, String(fd.get('email')).trim(), String(fd.get('password'))); }
      catch (err) { st.err = authMsg(err); busy(fin, false); renderGate(root, kind); }
    });
    if (fup) fup.addEventListener('submit', async e => {
      e.preventDefault(); const fd = new FormData(fup); st.err = ''; st.msg = '';
      const name = String(fd.get('name')).trim(), username = String(fd.get('username')).trim(), email = String(fd.get('email')).trim(), pw = String(fd.get('password'));
      if (pw !== String(fd.get('password2'))) { st.err = t('pwdMismatch'); renderGate(root, kind); return; }
      busy(fup, true);
      try {
        try { localStorage.setItem('planner-pending-username', username); } catch (x) { /* ignore */ }
        const cred = await FB.createUserWithEmailAndPassword(Store.auth, email, pw);
        await FB.updateProfile(cred.user, { displayName: name });
        try { Store.auth.languageCode = S.lang; await FB.sendEmailVerification(cred.user, { url: (window.PLANNER_CONFIG || {}).appUrl || location.href }); } catch (x) { console.warn(x); }
        S.me = Object.assign({}, S.me || {}, { uid: cred.user.uid, name, email, verified: false });
        const isAdm = email.toLowerCase() === String((window.PLANNER_CONFIG || {}).adminEmail || '').toLowerCase();
        if (!isAdm) { try { await Store.set('users/' + cred.user.uid, { email, name, username, status: 'pending', role: null, verified: false, at: new Date().toISOString() }); } catch (x) { console.warn(x); } }
      } catch (err) { st.err = authMsg(err); busy(fup, false); renderGate(root, kind); }
    });
    if (ffg) ffg.addEventListener('submit', async e => {
      e.preventDefault(); const fd = new FormData(ffg); st.err = ''; st.msg = '';
      try { Store.auth.languageCode = S.lang; await FB.sendPasswordResetEmail(Store.auth, String(fd.get('email')).trim()); st.msg = t('resetSentGeneric'); } catch (err) { st.err = authMsg(err); }
      renderGate(root, kind);
    });
    root.onclick = async e => {
      const tb = e.target.closest('[data-tab]'); if (tb) { st.tab = tb.dataset.tab; st.err = ''; st.msg = ''; renderGate(root, kind); return; }
      const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act;
      if (a === 'lang') App.toggleLang();
      if (a === 'install') App.promptInstall();
      if (a === 'howInstall') installHelp();
      if (a === 'out') { st.tab = 'in'; st.msg = ''; st.err = ''; App.signOutNow(); }
      if (a === 'resend') { try { Store.auth.languageCode = S.lang; await FB.sendEmailVerification(Store.auth.currentUser, { url: (window.PLANNER_CONFIG || {}).appUrl || location.href }); st.msg = t('verifySent'); st.err = ''; } catch (err) { st.err = authMsg(err); } renderGate(root, kind); }
      if (a === 'verified') { b.disabled = true; await App.refreshVerification(); if (!(Store.auth.currentUser || {}).emailVerified) { st.err = t('notYetVerified'); renderGate(root, kind); } }
    };
  };
})();

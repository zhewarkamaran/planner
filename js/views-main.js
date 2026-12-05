/* Planner — shared view helpers + Dashboard, SLA analytics, Capacity planning, Forecast */
(function () {
  'use strict';
  const V = window.Views = window.Views || {};

  /* ---------- shared helpers ---------- */
  const ragChip = r => r ? html`<span class="rag ${r}">${t('rag.' + r)}</span>` : '';
  function kpi(label, value, sub, r, cls) { return html`<div class="kpi ${r || ''} ${cls || ''}"><div class="l">${label}</div><div class="v">${value}</div>${sub ? html`<div class="s">${sub}</div>` : ''}</div>`; }
  function unit(v, u) { return html`${v}<small>${u}</small>`; }
  /** cols: [{k,label,n,f(row)->display,x(row)->export value,rag(row)}] */
  function table(cols, rows, o) {
    o = o || {}; const lim = o.limit || 400, more = rows.length > lim && !o.all;
    const shown = more ? rows.slice(0, lim) : rows;
    return html`<div class="scroll" ${o.h ? raw('style="max-height:' + o.h + 'px"') : ''}><table class="${o.stack ? 'stack' : ''}"><thead><tr>${cols.map(c => html`<th class="${c.n ? 'n' : ''}">${c.label}</th>`)}</tr></thead>
      <tbody>${shown.map(r => html`<tr class="${r._cls || ''}">${cols.map(c => { const v = c.f ? c.f(r) : r[c.k]; const g = c.rag ? c.rag(r) : ''; return html`<td class="${c.n ? 'n' : ''} ${g || ''}">${v == null ? '—' : v}</td>`; })}</tr>`)}</tbody>
      ${o.foot ? html`<tfoot><tr>${cols.map(c => { const v = c.f ? c.f(o.foot) : o.foot[c.k]; const g = c.rag ? c.rag(o.foot) : ''; return html`<td class="${c.n ? 'n' : ''} ${g || ''}">${v == null ? '' : v}</td>`; })}</tr></tfoot>` : ''}</table></div>
      ${more ? html`<div class="mt"><button class="btn sm" data-more="${o.id || ''}" type="button">${t('showAll', { n: fmt(rows.length) })}</button></div>` : ''}`;
  }
  function queueFilters(st) {
    const camps = [...new Set(S.queues.map(q => qmeta(q).camp).filter(Boolean))], langs = [...new Set(S.queues.map(q => qmeta(q).lang).filter(Boolean))];
    return html`
      <label class="field"><span>${t('campaign')}</span><select data-f="camp"><option value="">${t('all')}</option>${camps.map(c => html`<option ${st.camp === c ? 'selected' : ''}>${c}</option>`)}</select></label>
      <label class="field"><span>${t('language')}</span><select data-f="lang"><option value="">${t('all')}</option>${langs.map(c => html`<option ${st.lang === c ? 'selected' : ''}>${c}</option>`)}</select></label>
      <label class="field"><span>${t('queue')}</span><select data-f="q"><option value="">${t('all')}</option>${S.queues.map(q => html`<option ${st.q === q ? 'selected' : ''}>${q}</option>`)}</select></label>`;
  }
  /** bind [data-f] inputs to a state object; rerender on change */
  function bindFilters(root, st, rer) {
    $$('[data-f]', root).forEach(el => el.addEventListener('change', () => { const k = el.dataset.f; let v = el.value; if (el.type === 'number') v = v === '' ? null : +v; st[k] = v; rer(); }));
    $$('[data-seg]', root).forEach(el => el.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; st[el.dataset.seg] = b.dataset.v; rer(); }));
  }
  const seg = (key, cur, opts) => html`<div class="seg" data-seg="${key}" role="group">${opts.map(([v, l]) => html`<button type="button" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}" aria-pressed="${String(cur) === String(v)}">${l}</button>`)}</div>`;
  function emptyData() {
    return html`<div class="card empty"><h3>${t('noData')}</h3><p>${t('noDataHint')}</p><div class="tools" style="justify-content:center">
      ${can('import') ? html`<a class="btn pri" href="#import">${t('nav.import')}</a>` : ''}
      ${S.owner ? html`<button class="btn" data-act="demo" type="button">${t('loadDemo')}</button>` : ''}</div></div>`;
  }
  const demoBadge = () => S.hasDemo ? html`<span class="badge demo" title="${t('demoTip')}">${t('demoData')}</span>` : '';
  const periodLabel = (k, short) => (short && /^\d{4}-\d{2}-\d{2} /.test(k)) ? k.slice(11) : /^\d{4}-\d{2}-\d{2} /.test(k) ? fmtDate(k.slice(0, 10)).slice(0, 5) + ' ' + k.slice(11) : /^\d{4}-\d{2}-\d{2}$/.test(k) ? fmtDate(k, true) : /^\d{4}-\d{2}$/.test(k) ? fmtMonth(k) : /^\d$/.test(k) ? I18N.days[S.lang][+k] : k;
  function weekRange(d) { const a = PC.weekStartOf(d, S.cfg.weekStart); return [a, PC.addDays(a, 6)]; }
  function periodRange(kind, d) {
    if (kind === 'day') return [d, d];
    if (kind === 'week') return weekRange(d);
    const m = d.slice(0, 7); const last = PC.addDays(PC.ymd(+m.slice(0, 4) + (m.slice(5) === '12' ? 1 : 0), m.slice(5) === '12' ? 1 : +m.slice(5) + 1, 1), -1);
    return [m + '-01', last];
  }
  function prevRange(kind, a, b) { if (kind === 'day') return [PC.addDays(a, -1), PC.addDays(a, -1)]; if (kind === 'week') return [PC.addDays(a, -7), PC.addDays(b, -7)]; const pm = PC.addDays(a, -1); return periodRange('month', pm); }
  const delta = (cur, prev, d, goodUp) => { if (!ok(cur) || !ok(prev)) return ''; const x = cur - prev; if (Math.abs(x) < Math.pow(10, -d) / 2) return html`<span class="muted">= ${t('vsPrev')}</span>`; const good = goodUp ? x > 0 : x < 0; return html`<span style="color:var(${good ? '--g' : '--r'})">${x > 0 ? '▲' : '▼'} ${fmt(Math.abs(x), d)}</span> <span class="muted">${t('vsPrev')}</span>`; };

  /* chart builders */
  const oneDay = groups => groups.length > 0 && groups.every(g => /^\d{4}-\d{2}-\d{2} /.test(g.key) && g.key.slice(0, 10) === groups[0].key.slice(0, 10));
  const labelsOf = groups => { const sd = oneDay(groups); return groups.map(g => periodLabel(g.key, sd)); };
  function volumeChart(id, groups, o) {
    const p = pal(), labels = labelsOf(groups);
    return mkChart(id, { type: 'bar', data: { labels, datasets: [
      { type: 'bar', label: t('answered'), data: groups.map(g => g.a.hnd), backgroundColor: p.act, stack: 's', order: 2, borderRadius: 2 },
      { type: 'bar', label: t('abandoned'), data: groups.map(g => g.a.ab), backgroundColor: p.ab, stack: 's', order: 2, borderRadius: 2 },
      { type: 'line', label: t('forecastVol'), data: groups.map(g => g.a.volF), borderColor: p.fc, borderDash: [5, 4], pointRadius: 0, borderWidth: 2, order: 1, tension: .25 },
    ] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { stacked: true, ticks: { maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } }, y: { stacked: true, beginAtZero: true, position: 'left' } }, plugins: { legend: { position: 'bottom' }, whiteBg: { on: !!(o && o.white) } } }, plugins: [whiteBg] });
  }
  function slChart(id, groups, o) {
    const p = pal(), labels = labelsOf(groups), cfg = S.cfg;
    return mkChart(id, { type: 'line', data: { labels, datasets: [
      { label: t('sl') + ' %', data: groups.map(g => g.a.sl), borderColor: p.sl, backgroundColor: p.sl, pointRadius: groups.length > 60 ? 0 : 2, tension: .25, yAxisID: 'y' },
      { label: t('target'), data: groups.map(() => cfg.slTgt), borderColor: p.tgt, borderDash: [4, 4], pointRadius: 0, borderWidth: 1.5, yAxisID: 'y' },
      { label: t('abandonPct'), data: groups.map(g => g.a.abPct), borderColor: p.ab, backgroundColor: p.ab, pointRadius: groups.length > 60 ? 0 : 2, tension: .25, yAxisID: 'y2' },
    ] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } }, y: { min: 0, max: 100, position: 'left', title: { display: true, text: t('sl') + ' %' } }, y2: { min: 0, suggestedMax: Math.max(10, cfg.abTgt * 2), position: 'right', grid: { display: false }, title: { display: true, text: t('abandonPct') } } }, plugins: { legend: { position: 'bottom' }, whiteBg: { on: !!(o && o.white) } } }, plugins: [whiteBg] });
  }
  function ahtChart(id, groups) {
    const p = pal(), labels = labelsOf(groups);
    return mkChart(id, { type: 'line', data: { labels, datasets: [
      { label: t('aht'), data: groups.map(g => g.a.aht), borderColor: p.act, pointRadius: groups.length > 60 ? 0 : 2, tension: .25, yAxisID: 'y' },
      { label: t('ahtTarget'), data: groups.map(() => S.cfg.ahtTgt), borderColor: p.tgt, borderDash: [4, 4], pointRadius: 0, borderWidth: 1.5, yAxisID: 'y' },
      { label: t('asa'), data: groups.map(g => g.a.asa), borderColor: p.sl, pointRadius: groups.length > 60 ? 0 : 2, tension: .25, yAxisID: 'y2' },
    ] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } }, y: { beginAtZero: false, position: 'left', title: { display: true, text: t('aht') + ' (' + t('secShort') + ')' } }, y2: { beginAtZero: true, position: 'right', grid: { display: false }, title: { display: true, text: t('asa') } } }, plugins: { legend: { position: 'bottom' } } } });
  }
  const chartCard = (id, title, cls, extra) => html`<div class="card"><header><h2>${title}</h2><span class="sp"></span>${extra || ''}<button class="btn sm noprint" data-png="${id}" title="${t('downloadPng')}" type="button">PNG</button></header><div class="fig ${cls || ''}"><canvas id="${id}" role="img" aria-label="${title}"></canvas></div></div>`;
  function bindPng(root, name) { $$('[data-png]', root).forEach(b => b.addEventListener('click', () => chartPng(b.dataset.png, 'Planner ' + name + ' ' + stamp()))); }
  function bindMore(root, st, rer) { $$('[data-more]', root).forEach(b => b.addEventListener('click', () => { st.all = true; rer(); })); }

  Object.assign(window, { labelsOf, ragChip, kpi, unit, table, queueFilters, bindFilters, seg, emptyData, demoBadge, periodLabel, periodRange, prevRange, weekRange, delta, volumeChart, slChart, ahtChart, chartCard, bindPng, bindMore });

  /* ======================= Dashboard ======================= */
  V.dash = {
    icon: 'grid', title: 'nav.dash',
    render(el, rer) {
      const st = uiState('dash', { per: 'day', d: null, q: '', camp: '', lang: '' });
      if (!S.lastDate) { el.innerHTML = String(html`<div class="vh"><div><h1>${t('nav.dash')}</h1></div></div>${emptyData()}`); return; }
      if (!st.d || st.d > S.lastDate) st.d = S.lastDate;
      const cfg = S.cfg, [a, b] = periodRange(st.per, st.d), [pa, pb] = prevRange(st.per, a, b);
      const R = recs({ from: a, to: b, q: st.q, camp: st.camp, lang: st.lang }), A = PC.agg(R, cfg), P = PC.agg(recs({ from: pa, to: pb, q: st.q, camp: st.camp, lang: st.lang }), cfg);
      const rq = PC.withReq(R, cfg), cap = PC.capSummary(rq, cfg, (S.hc && S.hc.total) || cfg.hcTotal);
      const gran = st.per === 'day' ? '15' : 'd';
      const groups = PC.group(R, gran, cfg);
      const worst = st.per === 'day' ? R.filter(r => r.sl != null && r.vol > 0).sort((x, y) => x.sl - y.sl).slice(0, 5) : PC.group(R, 'd', cfg).filter(g => g.a.sl != null).sort((x, y) => x.a.sl - y.a.sl).slice(0, 5);
      const under = rq.filter(r => r.gap != null && r.gap < 0);
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.dash')}</h1><p>${fmtDate(a, true)}${a !== b ? ' — ' + fmtDate(b, true) : ''} ${demoBadge()}</p></div><span class="sp"></span>
        <div class="tools">${seg('per', st.per, [['day', t('today')], ['week', t('week')], ['month', t('month')]])}
          <label class="field"><span>${t('refDate')}</span><input type="date" data-f="d" value="${st.d}" min="${S.firstDate}" max="${S.lastDate}"></label>${queueFilters(st)}</div></div>
      <div class="kpis">
        ${kpi(t('sl'), pct(A.sl), html`${t('target')} ${cfg.slTgt}/${cfg.slT} · ${delta(A.sl, P.sl, 1, true)}`, PC.rag('sl', A.sl, cfg))}
        ${kpi(t('abandonPct'), pct(A.abPct, 2), html`${fmt(A.ab)} ${t('calls')} · ${delta(A.abPct, P.abPct, 2, false)}`, PC.rag('ab', A.abPct, cfg))}
        ${kpi(t('offered'), fmt(A.vol), html`${t('forecastShort')} ${fmt(A.volF)} · ${delta(A.vol, P.vol, 0, true)}`)}
        ${kpi(t('answered'), fmt(A.hnd), A.vol ? pct(A.hnd / A.vol * 100) + ' ' + t('ofOffered') : '')}
        ${kpi(t('aht'), unit(fmt(A.aht), t('secShort')), html`${t('target')} ${cfg.ahtTgt} · ${delta(A.aht, P.aht, 0, false)}`, PC.rag('aht', A.aht, cfg))}
        ${kpi(t('asa'), unit(fmt(A.asa), t('secShort')), t('target') + ' ' + cfg.asaTgt, PC.rag('asa', A.asa, cfg))}
        ${kpi(t('fcAccuracy'), pct(A.accDay), t('intervalAcc') + ' ' + pct(A.accIv), PC.rag('acc', A.accIv, cfg))}
        ${kpi(t('slIntervals'), html`${fmt(A.slHit)}<small>/ ${fmt(A.slCnt)}</small>`, A.slCnt ? pct(A.slHit / A.slCnt * 100) + ' ' + t('metTarget') : '', A.slCnt ? PC.rag('sl', A.slHit / A.slCnt * 100, cfg) : '')}
        ${kpi(t('staffing'), fmt(A.hcAvg, 1), html`${t('understaffedIv')}: ${fmt(under.length)} · ${t('shortHrs')} ${fmt(cap.shortHrs, 1)}`, under.length ? (under.length > rq.length * 0.1 ? 'r' : 'y') : 'g')}
        ${st.per !== 'day' ? kpi(t('capHC'), html`${fmt(cap.reqHC, 0)}<small>/ ${fmt(cap.availHC)}</small>`, html`${t('gap')} ${sgn(cap.gapHC, 0)} ${t('heads')}`, PC.rag('gapPct', cap.gapPct, cfg)) : ''}
      </div>
      <div class="grid g21">
        ${chartCard('dc1', st.per === 'day' ? t('intradayCalls') : t('dailyCalls'), 'lg')}
        <div class="card"><header><h2>${t('attention')}</h2></header>
          ${worst.length ? html`<table><thead><tr><th>${st.per === 'day' ? t('interval') : t('date')}</th><th class="n">${t('offered')}</th><th class="n">${t('sl')}</th></tr></thead><tbody>
            ${worst.map(w => st.per === 'day' ? html`<tr><td>${PC.hhmm(w.min)}</td><td class="n">${fmt(w.vol)}</td><td class="n ${PC.rag('sl', w.sl, cfg)}">${pct(w.sl, 0)}</td></tr>` : html`<tr><td>${fmtDate(w.key, true)}</td><td class="n">${fmt(w.a.vol)}</td><td class="n ${PC.rag('sl', w.a.sl, cfg)}">${pct(w.a.sl)}</td></tr>`)}</tbody></table>` : html`<p class="muted">${t('nothingToFlag')}</p>`}
          <p class="note mt">${t('attentionNote')}</p></div>
      </div>
      <div class="grid g2 mt">${chartCard('dc2', t('slAbandon'))}${chartCard('dc3', t('staffVsReq'))}</div>`);
      volumeChart('dc1', groups); slChart('dc2', groups);
      const p = pal(), gq = st.per === 'day' ? rq : null;
      const sg = st.per === 'day' ? gq.map(r => ({ key: r.d + ' ' + PC.hhmm(r.min), req: r.req, reqG: r.reqG, hc: r.hcA })) : PC.group(rq, 'd', cfg).map(g => ({ key: g.key, req: g.recs.reduce((s, r) => s + (r.req || 0) * r.iv / 3600, 0), reqG: g.recs.reduce((s, r) => s + (r.reqG || 0) * r.iv / 3600, 0), hc: g.a.hcHrs }));
      mkChart('dc3', { type: 'line', data: { labels: labelsOf(sg), datasets: [
        { label: st.per === 'day' ? t('actualStaffed') : t('staffedHrs'), data: sg.map(x => x.hc), borderColor: p.staff, backgroundColor: p.fill, fill: true, pointRadius: 0, tension: .2 },
        { label: st.per === 'day' ? t('requiredNet') : t('reqNetHrs'), data: sg.map(x => x.req), borderColor: p.req, pointRadius: 0, tension: .2, borderWidth: 2 },
        { label: st.per === 'day' ? t('requiredGross') : t('reqGrossHrs'), data: sg.map(x => x.reqG), borderColor: p.reqG, borderDash: [5, 4], pointRadius: 0, tension: .2 },
      ] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } }, y: { beginAtZero: true, position: 'left' } }, plugins: { legend: { position: 'bottom' } } } });
      bindFilters(el, st, rer); bindPng(el, 'dashboard');
    },
  };

  /* ======================= SLA analytics ======================= */
  V.sla = {
    icon: 'chart', title: 'nav.sla',
    render(el, rer) {
      const st = uiState('sla', { g: 'd', from: null, to: null, h0: 0, h1: 24, q: '', camp: '', lang: '', all: false });
      if (!S.lastDate) { el.innerHTML = String(html`<div class="vh"><div><h1>${t('nav.sla')}</h1></div></div>${emptyData()}`); return; }
      if (!st.to || st.to > S.lastDate) st.to = S.lastDate;
      if (!st.from) st.from = PC.addDays(st.to, -13) < S.firstDate ? S.firstDate : PC.addDays(st.to, -13);
      const cfg = S.cfg, R = recs({ from: st.from, to: st.to, q: st.q, camp: st.camp, lang: st.lang, h0: st.h0, h1: st.h1 }), A = PC.agg(R, cfg), G = PC.group(R, st.g, cfg);
      const cols = [
        { k: 'key', label: t('period'), f: r => periodLabel(r.key), x: r => r.key },
        { label: t('offered'), n: 1, f: r => fmt(r.a.vol), x: r => r.a.vol },
        { label: t('forecastShort'), n: 1, f: r => fmt(r.a.volF), x: r => r.a.volF },
        { label: t('accShort'), n: 1, f: r => pct(r.a.accIv), x: r => r.a.accIv, rag: r => PC.rag('acc', r.a.accIv, cfg) },
        { label: t('answered'), n: 1, f: r => fmt(r.a.hnd), x: r => r.a.hnd },
        { label: t('abandoned'), n: 1, f: r => fmt(r.a.ab), x: r => r.a.ab },
        { label: t('abandonPct'), n: 1, f: r => pct(r.a.abPct, 2), x: r => r.a.abPct, rag: r => PC.rag('ab', r.a.abPct, cfg) },
        { label: t('aht'), n: 1, f: r => fmt(r.a.aht), x: r => r.a.aht, rag: r => PC.rag('aht', r.a.aht, cfg) },
        { label: t('asa'), n: 1, f: r => fmt(r.a.asa, 1), x: r => r.a.asa },
        { label: t('sl'), n: 1, f: r => pct(r.a.sl), x: r => r.a.sl, rag: r => PC.rag('sl', r.a.sl, cfg) },
        { label: t('staffedAvg'), n: 1, f: r => fmt(r.a.hcAvg, 1), x: r => r.a.hcAvg },
      ];
      const foot = { key: t('total'), a: A };
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.sla')}</h1><p>${t('slaSub')} ${demoBadge()}</p></div><span class="sp"></span>${exportBar('sla')}</div>
      <div class="card mb"><div class="tools">
        <label class="field"><span>${t('from')}</span><input type="date" data-f="from" value="${st.from}" min="${S.firstDate}" max="${S.lastDate}"></label>
        <label class="field"><span>${t('to')}</span><input type="date" data-f="to" value="${st.to}" min="${S.firstDate}" max="${S.lastDate}"></label>
        <label class="field"><span>${t('hourFrom')}</span><select data-f="h0">${Array.from({ length: 24 }, (_, h) => html`<option value="${h}" ${+st.h0 === h ? 'selected' : ''}>${PC.hhmm(h * 60)}</option>`)}</select></label>
        <label class="field"><span>${t('hourTo')}</span><select data-f="h1">${Array.from({ length: 24 }, (_, h) => html`<option value="${h + 1}" ${+st.h1 === h + 1 ? 'selected' : ''}>${h + 1 === 24 ? '24:00' : PC.hhmm((h + 1) * 60)}</option>`)}</select></label>
        ${queueFilters(st)}</div>
        <div class="tools mt">${seg('g', st.g, [['15', t('g15')], ['h', t('gH')], ['d', t('gD')], ['w', t('gW')], ['m', t('gM')], ['tod', t('gTod')], ['dow', t('gDow')]])}</div></div>
      <div class="kpis">
        ${kpi(t('offered'), fmt(A.vol), t('forecastShort') + ' ' + fmt(A.volF))}
        ${kpi(t('answered'), fmt(A.hnd))}
        ${kpi(t('abandoned'), fmt(A.ab), pct(A.abPct, 2), PC.rag('ab', A.abPct, cfg))}
        ${kpi(t('aht'), unit(fmt(A.aht), t('secShort')), '', PC.rag('aht', A.aht, cfg))}
        ${kpi(t('sl'), pct(A.sl), t('target') + ' ' + cfg.slTgt + '/' + cfg.slT, PC.rag('sl', A.sl, cfg))}
        ${kpi(t('asa'), unit(fmt(A.asa, 1), t('secShort')), '', PC.rag('asa', A.asa, cfg))}
        ${kpi(t('fcAccuracy'), pct(A.accIv), t('dayAcc') + ' ' + pct(A.accDay), PC.rag('acc', A.accIv, cfg))}
      </div>
      <div id="slaCharts">
      ${chartCard('sc1', t('callsVolume'), 'lg')}
      <div class="grid g2 mt">${chartCard('sc2', t('slAbandon'))}${chartCard('sc3', t('ahtAsa'))}</div></div>
      <div class="card mt"><header><h2>${t('detailTable')}</h2><span class="sp"></span><small>${t('rowsN', { n: fmt(G.length) })}</small></header>
        ${table(cols, G, { foot, id: 'sla', all: st.all })}
        <p class="note">${t('slaMethod')}</p></div>`);
      volumeChart('sc1', G); slChart('sc2', G); ahtChart('sc3', G);
      bindFilters(el, st, rer); bindPng(el, 'SLA'); bindMore(el, st, rer);
      const title = t('nav.sla') + ' ' + fmtDate(st.from) + ' - ' + fmtDate(st.to);
      bindExport(el, 'sla', {
        xlsx: () => exportXlsx('Planner SLA ' + st.from + ' ' + st.to, [{ name: t('detailTable'), aoa: aoaFrom(cols, [...G, foot]) }]),
        pdf: () => exportPdf($('main'), 'Planner SLA ' + st.from + ' ' + st.to, true),
        docx: () => exportDocx('Planner SLA ' + st.from + ' ' + st.to, { title, subtitle: [st.camp, st.lang, st.q].filter(Boolean).join(' · ') || t('allQueues'), blocks: [
          { kpis: [[t('offered'), fmt(A.vol)], [t('answered'), fmt(A.hnd)], [t('abandonPct'), pct(A.abPct, 2), PC.rag('ab', A.abPct, cfg)], [t('aht'), fmt(A.aht) + ' ' + t('secShort'), PC.rag('aht', A.aht, cfg)], [t('sl'), pct(A.sl), PC.rag('sl', A.sl, cfg)], [t('fcAccuracy'), pct(A.accIv), PC.rag('acc', A.accIv, cfg)]] },
          { h: t('callsVolume') }, { img: 'sc1' }, { h: t('slAbandon') }, { img: 'sc2' },
          { h: t('detailTable') }, { table: { head: cols.map(c => c.label), rows: G.slice(0, 400).map(r => cols.map(c => String(c.f(r)))) } }] }),
        share: () => shareBox(title, [title, t('offered') + ': ' + fmt(A.vol), t('answered') + ': ' + fmt(A.hnd), t('abandonPct') + ': ' + pct(A.abPct, 2), t('sl') + ': ' + pct(A.sl) + ' (' + t('target') + ' ' + cfg.slTgt + '%)', t('aht') + ': ' + fmt(A.aht) + ' ' + t('secShort'), t('fcAccuracy') + ': ' + pct(A.accIv)].join('\n')),
      });
    },
  };

  /* ======================= Capacity planning ======================= */
  function forecastRecs(st, days) {
    const bk = byKey(), asOf = PC.addDays(S.lastDate, 1), qs = [...(queueSet(st) || new Set(S.queues))], out = [];
    for (const q of qs) {
      const m = (st.method && st.method !== 'auto') ? st.method : PC.chooseMethod(bk, q, asOf, 14).best;
      for (const d of days) {
        const f = PC.forecast(bk, q, d, asOf, { method: m }); if (!f) continue;
        for (let i = 0; i < f.vol.length; i++) if (f.vol[i] != null) out.push({ q, d, i, min: i * f.st, st: f.st, iv: f.st * 60, volF: f.vol[i], ahtF: f.aht[i], vol: null, aht: null, hcA: null, fteR: null });
      }
    }
    return out;
  }
  window.forecastRecs = forecastRecs;
  V.cap = {
    icon: 'users', title: 'nav.cap',
    render(el, rer) {
      const st = uiState('cap', { mode: 'hist', wk: null, day: null, q: '', camp: '', lang: '', wi: null, all: false });
      if (!S.lastDate) { el.innerHTML = String(html`<div class="vh"><div><h1>${t('nav.cap')}</h1></div></div>${emptyData()}`); return; }
      const base = S.cfg, w = Object.assign({}, base, st.wi || {}); // what-if overrides
      const avail = st.wi && st.wi.hcTotal != null ? st.wi.hcTotal : ((S.hc && S.hc.total) || base.hcTotal);
      let days, R, fcMode = st.mode === 'fc';
      const weeks = []; for (let d = PC.weekStartOf(S.firstDate, base.weekStart); d <= S.lastDate; d = PC.addDays(d, 7)) weeks.push(d);
      if (fcMode) { const s = PC.addDays(S.lastDate, 1); days = PC.range(s, PC.addDays(s, 6)); R = PC.withReq(forecastRecs(st, days), w, true); }
      else {
        if (!st.wk || !weeks.includes(st.wk)) { const full = weeks.filter(x => PC.addDays(x, 6) <= S.lastDate && PC.addDays(x, 6) < PC.todayLocal() && x >= S.firstDate); st.wk = full.length ? full[full.length - 1] : weeks[weeks.length - 1]; }
        days = PC.range(st.wk, PC.addDays(st.wk, 6)).filter(d => d <= S.lastDate && d >= S.firstDate);
        R = PC.withReq(recs({ from: days[0], to: days[days.length - 1], q: st.q, camp: st.camp, lang: st.lang }), w, false);
      }
      if (!st.day || !days.includes(st.day)) st.day = days[0];
      const C = PC.capSummary(R, w, avail);
      const daily = days.map(d => { const rs = R.filter(r => r.d === d); const s = PC.capSummary(rs, w, null); return { d, rs, s, calls: rs.reduce((a, r) => a + (r.calls || 0), 0), aht: (() => { let x = 0, y = 0; rs.forEach(r => { if (r.ahtU && r.calls) { x += r.ahtU * r.calls; y += r.calls; } }); return y ? x / y : null; })() }; });
      const iv = R.filter(r => r.d === st.day);
      const dcols = [
        { label: t('date'), f: r => fmtDate(r.d, true), x: r => r.d },
        { label: fcMode ? t('fcCalls') : t('offered'), n: 1, f: r => fmt(r.calls), x: r => r.calls },
        { label: t('aht'), n: 1, f: r => fmt(r.aht), x: r => r.aht },
        { label: t('workloadHrs'), n: 1, f: r => fmt(r.s.workloadHrs, 1), x: r => r.s.workloadHrs },
        { label: t('reqNetHrs'), n: 1, f: r => fmt(r.s.netHrs, 1), x: r => r.s.netHrs },
        { label: t('reqGrossHrs'), n: 1, f: r => fmt(r.s.grossHrs, 1), x: r => r.s.grossHrs },
        { label: t('reqShifts'), n: 1, f: r => fmt(r.s.shifts, 0), x: r => r.s.shifts },
        { label: t('peakAgents'), n: 1, f: r => fmt(r.s.peak), x: r => r.s.peak },
        ...(fcMode ? [] : [{ label: t('staffedHrs'), n: 1, f: r => fmt(r.s.staffedHrs, 1), x: r => r.s.staffedHrs },
          { label: t('gapHrs'), n: 1, f: r => sgn(r.s.staffedHrs != null ? r.s.staffedHrs - r.s.netHrs : null, 1), x: r => r.s.staffedHrs != null ? r.s.staffedHrs - r.s.netHrs : null, rag: r => r.s.staffedHrs == null ? '' : PC.rag('gapPct', (r.s.staffedHrs - r.s.netHrs) / (r.s.netHrs || 1) * 100, w) },
          { label: t('underIv'), n: 1, f: r => fmt(r.s.underIv), x: r => r.s.underIv }]),
      ];
      const icols = [
        { label: t('interval'), f: r => PC.hhmm(r.min), x: r => PC.hhmm(r.min) },
        { label: fcMode ? t('fcCalls') : t('offered'), n: 1, f: r => fmt(r.calls, fcMode ? 1 : 0), x: r => r.calls },
        { label: t('aht'), n: 1, f: r => fmt(r.ahtU), x: r => r.ahtU },
        { label: t('erlangs'), n: 1, f: r => fmt(r.A, 2), x: r => r.A },
        { label: t('erlangN'), n: 1, f: r => fmt(r.N), x: r => r.N },
        { label: t('requiredNet'), n: 1, f: r => fmt(r.req), x: r => r.req },
        { label: t('requiredGross'), n: 1, f: r => fmt(r.reqG, 1), x: r => r.reqG },
        ...(fcMode ? [] : [{ label: t('actualStaffed'), n: 1, f: r => fmt(r.hcA), x: r => r.hcA },
          { label: t('gap'), n: 1, f: r => sgn(r.gap), x: r => r.gap, rag: r => r.gap == null ? '' : r.gap >= 0 ? 'g' : r.gap >= -2 ? 'y' : 'r' },
          { label: t('slExpected'), n: 1, f: r => pct(r.slExp, 0), x: r => r.slExp },
          { label: t('slActual'), n: 1, f: r => pct(r.sl, 0), x: r => r.sl, rag: r => PC.rag('sl', r.sl, w) },
          { label: t('verintReq'), n: 1, f: r => fmt(r.fteR), x: r => r.fteR }]),
      ];
      const gapR = PC.rag('gapPct', C.gapPct, w);
      const wiv = (k, v) => html`<label class="field"><span>${t('as.' + k)}</span><input type="number" step="any" data-wi="${k}" value="${v}"></label>`;
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.cap')}</h1><p>${t('capSub')} ${demoBadge()}</p></div><span class="sp"></span>${exportBar('cap')}</div>
      <div class="card mb"><div class="tools">${seg('mode', st.mode, [['hist', t('capHist')], ['fc', t('capFc')]])}
        ${fcMode ? html`<span class="badge">${fmtDate(days[0])} — ${fmtDate(days[6])}</span>` : html`<label class="field"><span>${t('week')}</span><select data-f="wk">${weeks.map(x => html`<option value="${x}" ${x === st.wk ? 'selected' : ''}>${fmtDate(x)} — ${fmtDate(PC.addDays(x, 6))}</option>`)}</select></label>`}
        ${queueFilters(st)}</div>
        <details class="sum mt" ${st.wi ? 'open' : ''}><summary>${t('assumptions')} ${st.wi ? html`<span class="badge demo">${t('whatIf')}</span>` : ''}</summary>
          <div class="form mt">${wiv('slTgt', w.slTgt)}${wiv('slT', w.slT)}${wiv('occ', w.occ)}${wiv('shrink', w.shrink)}${wiv('netHrs', w.netHrs)}${wiv('hcTotal', avail)}</div>
          <div class="tools mt"><button class="btn sm" data-act="wiReset" type="button">${t('reset')}</button>${can('cap.save') ? html`<button class="btn sm pri" data-act="wiSave" type="button" ${st.wi ? '' : 'disabled'}>${t('saveDefaults')}</button>` : ''}</div>
          <p class="note">${t('shiftNote', { s: w.shiftHrs, b: w.breakN, m: w.breakMin, n: fmt(C.shiftNet, 2) })}</p></details></div>
      <div class="kpis">
        ${kpi(t('workloadHrs'), fmt(C.workloadHrs, 0), t('callsXaht'))}
        ${kpi(t('reqNetHrs'), fmt(C.netHrs, 0), t('erlangOcc', { sl: w.slTgt, t: w.slT, o: w.occ }))}
        ${kpi(t('reqGrossHrs'), fmt(C.grossHrs, 0), t('withShrink', { s: w.shrink }))}
        ${kpi(t('reqHC'), fmt(C.reqHC, 1), t('perWeekHrs', { h: w.netHrs }))}
        ${kpi(t('availHC'), fmt(avail), S.hc && !(st.wi && st.wi.hcTotal != null) ? t('fromHC') : t('fromSettings'))}
        ${kpi(t('gapHC'), sgn(C.gapHC, 1), C.gapHC >= 0 ? t('surplus') : t('shortage'), gapR)}
        ${fcMode ? '' : kpi(t('staffedHrs'), fmt(C.staffedHrs, 0), C.staffedHrs ? t('vsReqNet') + ' ' + sgn(C.staffedHrs - C.netHrs, 0) : '')}
        ${kpi(t('reqShifts'), fmt(C.shifts, 0), t('availShifts') + ' ' + fmt(C.availShifts, 0))}
      </div>
      <div class="card"><header><h2>${t('dailyPlan')}</h2></header>${table(dcols, daily)}</div>
      <div class="card mt"><header><h2>${t('intraday')}</h2><span class="sp"></span><label class="field"><span>${t('day')}</span><select data-f="day">${days.map(d => html`<option value="${d}" ${d === st.day ? 'selected' : ''}>${fmtDate(d, true)}</option>`)}</select></label><button class="btn sm noprint" data-png="cp1" type="button">PNG</button></header>
        <div class="fig lg"><canvas id="cp1" role="img" aria-label="${t('intraday')}"></canvas></div>
        <div class="mt">${table(icols, iv, { h: 460, id: 'cap', all: true })}</div></div>
      <div class="card mt"><h2>${t('method')}</h2><ul class="ins note">
        <li>${t('m.workload')}</li><li>${t('m.erlang', { sl: w.slTgt, t: w.slT })}</li><li>${t('m.occ', { o: w.occ })}</li><li>${t('m.shrink', { s: w.shrink })}</li><li>${t('m.hc', { h: w.netHrs })}</li>${fcMode ? html`<li>${t('m.fc')}</li>` : html`<li>${t('m.verint')}</li>`}</ul></div>`);
      const p = pal();
      mkChart('cp1', { type: 'bar', data: { labels: iv.map(r => PC.hhmm(r.min)), datasets: [
        ...(fcMode ? [] : [{ type: 'bar', label: t('gap'), data: iv.map(r => r.gap), backgroundColor: iv.map(r => r.gap >= 0 ? 'rgba(31,157,85,.45)' : 'rgba(211,47,47,.55)'), yAxisID: 'y2', order: 3 }]),
        ...(fcMode ? [] : [{ type: 'line', label: t('actualStaffed'), data: iv.map(r => r.hcA), borderColor: p.staff, backgroundColor: p.fill, fill: true, pointRadius: 0, tension: .2, order: 2 }]),
        { type: 'line', label: t('requiredNet'), data: iv.map(r => r.req), borderColor: p.req, pointRadius: 0, borderWidth: 2, tension: .2, order: 1 },
        { type: 'line', label: t('requiredGross'), data: iv.map(r => r.reqG), borderColor: p.reqG, borderDash: [5, 4], pointRadius: 0, tension: .2, order: 1 },
      ] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxRotation: 0, autoSkipPadding: 10 }, grid: { display: false } }, y: { beginAtZero: true, position: 'left', title: { display: true, text: t('agents') } }, y2: { display: !fcMode, position: 'right', grid: { display: false }, title: { display: true, text: t('gap') } } }, plugins: { legend: { position: 'bottom' } } } });
      bindFilters(el, st, rer); bindPng(el, 'capacity');
      $$('[data-wi]', el).forEach(inp => inp.addEventListener('change', () => { st.wi = Object.assign({}, st.wi || {}); const v = inp.value === '' ? null : +inp.value; if (v == null || !Number.isFinite(v)) delete st.wi[inp.dataset.wi]; else st.wi[inp.dataset.wi] = v; if (!Object.keys(st.wi).length) st.wi = null; rer(); }));
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        if (b.dataset.act === 'wiReset') { st.wi = null; rer(); }
        if (b.dataset.act === 'wiSave' && st.wi) { const ch = Object.assign({}, st.wi); const nc = deepMerge(S.cfg, ch); try { await Store.set('cfg/main', nc); logAct('settings', t('capDefaultsSaved') + ': ' + JSON.stringify(ch)); toast(t('saved')); st.wi = null; } catch (err) { toast(t('saveFailed'), true); } }
      });
      const title = t('nav.cap') + ' · ' + (fcMode ? t('capFc') : fmtDate(days[0]) + ' — ' + fmtDate(days[days.length - 1]));
      const sumAoa = [[t('item'), t('value')], [t('workloadHrs'), Math.round(C.workloadHrs)], [t('reqNetHrs'), Math.round(C.netHrs)], [t('reqGrossHrs'), Math.round(C.grossHrs)], [t('reqHC'), Math.round(C.reqHC * 10) / 10], [t('availHC'), avail], [t('gapHC'), Math.round(C.gapHC * 10) / 10], [t('as.slTgt'), w.slTgt], [t('as.slT'), w.slT], [t('as.occ'), w.occ], [t('as.shrink'), w.shrink], [t('as.netHrs'), w.netHrs]];
      bindExport(el, 'cap', {
        xlsx: () => exportXlsx('Planner Capacity ' + days[0], [{ name: t('summary'), aoa: sumAoa }, { name: t('dailyPlan'), aoa: aoaFrom(dcols, daily) }, { name: t('intraday'), aoa: aoaFrom(icols, R) }]),
        pdf: () => exportPdf($('main'), 'Planner Capacity ' + days[0], true),
        docx: () => exportDocx('Planner Capacity ' + days[0], { title, subtitle: t('capSub'), blocks: [{ kpis: [[t('reqNetHrs'), fmt(C.netHrs)], [t('reqGrossHrs'), fmt(C.grossHrs)], [t('reqHC'), fmt(C.reqHC, 1)], [t('availHC'), fmt(avail)], [t('gapHC'), sgn(C.gapHC, 1), gapR]] }, { h: t('dailyPlan') }, { table: { head: dcols.map(c => c.label), rows: daily.map(r => dcols.map(c => String(c.f(r)))) } }, { h: t('intraday') + ' ' + fmtDate(st.day) }, { img: 'cp1' }, { h: t('method') }, { list: [t('m.workload'), t('m.erlang', { sl: w.slTgt, t: w.slT }), t('m.occ', { o: w.occ }), t('m.shrink', { s: w.shrink }), t('m.hc', { h: w.netHrs })] }] }),
        share: () => shareBox(title, [title, t('reqHC') + ': ' + fmt(C.reqHC, 1), t('availHC') + ': ' + fmt(avail), t('gapHC') + ': ' + sgn(C.gapHC, 1) + ' (' + (C.gapHC >= 0 ? t('surplus') : t('shortage')) + ')', t('reqNetHrs') + ': ' + fmt(C.netHrs), t('assumptions') + ': SL ' + w.slTgt + '/' + w.slT + ', ' + t('as.occ') + ' ' + w.occ + '%, ' + t('as.shrink') + ' ' + w.shrink + '%'].join('\n')),
      });
    },
  };

  /* ======================= Forecast ======================= */
  V.fc = {
    icon: 'trend', title: 'nav.fc',
    render(el, rer) {
      const st = uiState('fc', { q: '', method: 'auto', day: null, camp: '', lang: '' });
      if (!S.lastDate) { el.innerHTML = String(html`<div class="vh"><div><h1>${t('nav.fc')}</h1></div></div>${emptyData()}`); return; }
      const q = st.q || S.queues[0], bk = byKey(), asOf = PC.addDays(S.lastDate, 1);
      const choice = PC.chooseMethod(bk, q, asOf, 14), method = st.method === 'auto' ? choice.best : st.method;
      const days = PC.range(asOf, PC.addDays(asOf, 6));
      const fcs = days.map(d => ({ d, f: PC.forecast(bk, q, d, asOf, { method }) })).filter(x => x.f);
      if (!st.day || !days.includes(st.day)) st.day = days[0];
      const btDates = PC.range(PC.addDays(S.lastDate, -13) < S.firstDate ? S.firstDate : PC.addDays(S.lastDate, -13), S.lastDate);
      const bt = PC.backtest(bk, q, btDates, { method });
      const avg = k => { const v = bt.filter(b => b[k] != null); return v.length ? v.reduce((s, b) => s + b[k], 0) / v.length : null; };
      const histDays = [...S.days.values()].filter(x => x.q === q).length;
      const sel = fcs.find(x => x.d === st.day), lastWk = S.days.get(q + '|' + PC.addDays(st.day, -7)) || null;
      const fcols = [
        { label: t('date'), f: r => fmtDate(r.d, true), x: r => r.d },
        { label: t('fcCalls'), n: 1, f: r => fmt(PC.sumArr(r.f.vol)), x: r => Math.round(PC.sumArr(r.f.vol)) },
        { label: t('aht'), n: 1, f: r => { let a = 0, b = 0; r.f.vol.forEach((v, i) => { if (v && r.f.aht[i]) { a += v * r.f.aht[i]; b += v; } }); return fmt(b ? a / b : null); } },
        { label: t('peakIv'), f: r => { let m = 0, mi = 0; r.f.vol.forEach((v, i) => { if (v > m) { m = v; mi = i; } }); return PC.hhmm(mi * r.f.st) + ' (' + fmt(m) + ')'; } },
        { label: t('weeksUsed'), n: 1, f: r => fmt(r.f.basis) },
      ];
      const bcols = [
        { label: t('date'), f: r => fmtDate(r.d, true), x: r => r.d },
        { label: t('actual'), n: 1, f: r => fmt(r.act), x: r => r.act },
        { label: t('ourFc'), n: 1, f: r => fmt(r.fc), x: r => Math.round(r.fc) },
        { label: t('dayAcc'), n: 1, f: r => pct(r.accDay), x: r => r.accDay, rag: r => PC.rag('acc', r.accDay, S.cfg) },
        { label: t('intervalAcc'), n: 1, f: r => pct(r.accIv), x: r => r.accIv, rag: r => PC.rag('acc', r.accIv, S.cfg) },
        { label: t('verintFc'), n: 1, f: r => fmt(r.vf), x: r => r.vf },
        { label: t('verintDayAcc'), n: 1, f: r => pct(r.vAccDay), x: r => r.vAccDay, rag: r => PC.rag('acc', r.vAccDay, S.cfg) },
        { label: t('verintIvAcc'), n: 1, f: r => pct(r.vAccIv), x: r => r.vAccIv, rag: r => PC.rag('acc', r.vAccIv, S.cfg) },
      ];
      el.innerHTML = String(html`
      <div class="vh"><div><h1>${t('nav.fc')}</h1><p>${t('fcSub')} ${demoBadge()}</p></div><span class="sp"></span>${exportBar('fc')}</div>
      <div class="card mb"><div class="tools">
        <label class="field"><span>${t('queue')}</span><select data-f="q">${S.queues.map(x => html`<option ${x === q ? 'selected' : ''}>${x}</option>`)}</select></label>
        <label class="field"><span>${t('method')}</span><select data-f="method"><option value="auto" ${st.method === 'auto' ? 'selected' : ''}>${t('fm.auto')} (${t('fm.' + choice.best)})</option>${PC.METHODS.map(m => html`<option value="${m}" ${st.method === m ? 'selected' : ''}>${t('fm.' + m)}</option>`)}</select></label>
        <a class="btn" href="#cap" data-act="toCap">${t('useInCap')}</a></div>
        <p class="note mt">${t('fcExplain', { d: fmt(histDays), from: fmtDate(S.firstDate), to: fmtDate(S.lastDate) })}</p></div>
      <div class="kpis">
        ${kpi(t('next7'), fmt(fcs.reduce((s, x) => s + PC.sumArr(x.f.vol), 0)), fmtDate(days[0]) + ' — ' + fmtDate(days[6]))}
        ${kpi(t('ourAcc'), pct(avg('accIv')), t('dayAcc') + ' ' + pct(avg('accDay')), PC.rag('acc', avg('accIv'), S.cfg))}
        ${kpi(t('verintAcc'), pct(avg('vAccIv')), t('dayAcc') + ' ' + pct(avg('vAccDay')), PC.rag('acc', avg('vAccIv'), S.cfg))}
        ${kpi(t('chosenMethod'), t('fm.' + method), choice.scores.map(s => t('fm.' + s.m) + ' ' + pct(s.acc)).join(' · '))}
      </div>
      <div class="grid g2">
        ${chartCard('fc1', t('next7Daily'))}
        <div class="card"><header><h2>${t('intradayFc')}</h2><span class="sp"></span><select data-f="day" aria-label="${t('day')}">${days.map(d => html`<option value="${d}" ${d === st.day ? 'selected' : ''}>${fmtDate(d, true)}</option>`)}</select><button class="btn sm noprint" data-png="fc2" type="button">PNG</button></header><div class="fig"><canvas id="fc2" role="img" aria-label="${t('intradayFc')}"></canvas></div></div>
      </div>
      <div class="card mt"><header><h2>${t('next7')}</h2></header>${table(fcols, fcs)}</div>
      <div class="card mt"><header><h2>${t('backtest')}</h2><span class="sp"></span><small>${t('backtestSub')}</small></header>
        <div class="fig sm mb"><canvas id="fc3" role="img" aria-label="${t('backtest')}"></canvas></div>${table(bcols, bt)}</div>`);
      const p = pal();
      mkChart('fc1', { type: 'bar', data: { labels: fcs.map(x => fmtDate(x.d, true)), datasets: [{ label: t('fcCalls'), data: fcs.map(x => Math.round(PC.sumArr(x.f.vol))), backgroundColor: p.req, borderRadius: 4 }] }, options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true, position: 'left' } }, plugins: { legend: { display: false } } } });
      if (sel) mkChart('fc2', { type: 'line', data: { labels: sel.f.vol.map((_, i) => PC.hhmm(i * sel.f.st)), datasets: [
        { label: t('forecastVol'), data: sel.f.vol, borderColor: p.req, pointRadius: 0, borderWidth: 2, tension: .25 },
        ...(lastWk && lastWk.c.vol ? [{ label: t('sameDayLastWeek'), data: lastWk.c.vol, borderColor: p.fc, borderDash: [5, 4], pointRadius: 0, tension: .25 }] : []),
      ] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } }, y: { beginAtZero: true, position: 'left' } }, plugins: { legend: { position: 'bottom' } } } });
      mkChart('fc3', { type: 'line', data: { labels: bt.map(b => fmtDate(b.d).slice(0, 5)), datasets: [
        { label: t('ourAcc'), data: bt.map(b => b.accIv), borderColor: p.req, tension: .25 },
        { label: t('verintAcc'), data: bt.map(b => b.vAccIv), borderColor: p.fc, borderDash: [5, 4], tension: .25 },
        { label: t('target'), data: bt.map(() => S.cfg.accTgt), borderColor: p.tgt, borderDash: [2, 3], pointRadius: 0, borderWidth: 1 },
      ] }, options: { scales: { x: { grid: { display: false } }, y: { suggestedMin: 70, max: 100, position: 'left' } }, plugins: { legend: { position: 'bottom' } } } });
      bindFilters(el, st, rer); bindPng(el, 'forecast');
      const toCap = $('[data-act="toCap"]', el); if (toCap) toCap.addEventListener('click', () => { S.ui.cap = Object.assign({}, S.ui.cap || {}, { mode: 'fc', method: st.method, q: st.q }); });
      const title = t('nav.fc') + ' · ' + q;
      bindExport(el, 'fc', {
        xlsx: () => exportXlsx('Planner Forecast ' + days[0], [{ name: t('next7'), aoa: aoaFrom(fcols.map(c => Object.assign({}, c, { x: c.x || (r => String(c.f(r))) })), fcs) },
          { name: t('intradayFc'), aoa: [[t('interval'), ...fcs.map(x => x.d)], ...((fcs[0] && fcs[0].f.vol) || []).map((_, i) => [PC.hhmm(i * fcs[0].f.st), ...fcs.map(x => x.f.vol[i] == null ? '' : Math.round(x.f.vol[i] * 10) / 10)])] },
          { name: t('backtest'), aoa: aoaFrom(bcols, bt) }]),
        pdf: () => exportPdf($('main'), 'Planner Forecast ' + days[0], true),
        docx: () => exportDocx('Planner Forecast ' + days[0], { title, subtitle: t('fcSub'), blocks: [{ kpis: [[t('ourAcc'), pct(avg('accIv')), PC.rag('acc', avg('accIv'), S.cfg)], [t('verintAcc'), pct(avg('vAccIv')), PC.rag('acc', avg('vAccIv'), S.cfg)], [t('chosenMethod'), t('fm.' + method)]] }, { h: t('next7') }, { table: { head: fcols.map(c => c.label), rows: fcs.map(r => fcols.map(c => String(c.f(r)))) } }, { img: 'fc1' }, { h: t('backtest') }, { img: 'fc3' }] }),
        share: () => shareBox(title, [title, ...fcs.map(x => fmtDate(x.d, true) + ': ' + fmt(PC.sumArr(x.f.vol))), t('ourAcc') + ': ' + pct(avg('accIv'))].join('\n')),
      });
    },
  };
})();

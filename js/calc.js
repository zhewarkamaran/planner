/* Planner — calculation engine (pure functions, no DOM). Works in browser (window.PC) and Node (module.exports). */
(function (root) {
  'use strict';
  // Canonical interval fields stored per slot
  const FIELDS = ['vol', 'volF', 'hnd', 'ab', 'aht', 'ahtF', 'sl', 'slF', 'asa', 'asaF', 'hcA', 'hcF', 'fteA', 'fteF', 'fteR', 'occA', 'occF'];

  /* ---------- dates (strings YYYY-MM-DD, calendar math in UTC to avoid DST issues) ---------- */
  const pad = n => (n < 10 ? '0' : '') + n;
  function ymd(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }
  function fromUtc(t) { const x = new Date(t); return ymd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()); }
  function addDays(s, n) { return fromUtc(parseYmd(s) + n * 86400000); }
  function dow(s) { return new Date(parseYmd(s)).getUTCDay(); } // 0=Sun
  function diffDays(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
  function weekStartOf(s, ws) { const k = (dow(s) - ws + 7) % 7; return addDays(s, -k); }
  function monthOf(s) { return s.slice(0, 7); }
  function todayLocal() { const x = new Date(); return ymd(x.getFullYear(), x.getMonth() + 1, x.getDate()); }
  function hhmm(min) { return pad(Math.floor(min / 60) % 24) + ':' + pad(min % 60); }
  function range(a, b) { const out = []; if (!a || !b) return out; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }

  /* ---------- Erlang C ---------- */
  function erlangB(A, N) { let B = 1; for (let n = 1; n <= N; n++) B = A * B / (n + A * B); return B; }
  function erlangC(A, N) { if (A <= 0) return 0; if (N <= A) return 1; const B = erlangB(A, N); return N * B / (N - A * (1 - B)); }
  /** probability a call is answered within T seconds with N agents */
  function slAt(A, N, T, aht) { if (A <= 0) return 1; if (N <= A) return 0; return 1 - erlangC(A, N) * Math.exp(-(N - A) * T / aht); }
  function asaAt(A, N, aht) { if (A <= 0) return 0; if (N <= A) return Infinity; return erlangC(A, N) * aht / (N - A); }
  /**
   * Required agents for one interval.
   * o = {T: threshold sec, tgt: SL target 0-1, occ: max occupancy 0-1, iv: interval length sec}
   * Returns workload A (Erlangs), N (Erlang C agents for SL), Nocc (agents for occupancy cap), req = max of both.
   */
  function required(calls, aht, o) {
    if (!(calls > 0) || !(aht > 0)) return { A: 0, N: 0, Nocc: 0, req: 0, sl: null, occ: null, asa: null };
    const A = calls * aht / o.iv, T = o.T, tgt = o.tgt;
    let N = Math.floor(A) + 1, B = 1;
    for (let n = 1; n <= N; n++) B = A * B / (n + A * B);
    const slOf = (N, B) => { const C = N * B / (N - A * (1 - B)); return 1 - C * Math.exp(-(N - A) * T / aht); };
    let s = slOf(N, B), guard = 0;
    while (s < tgt && guard++ < 5000) { N++; B = A * B / (N + A * B); s = slOf(N, B); }
    const Nocc = o.occ > 0 ? Math.ceil(A / o.occ - 1e-9) : 0;
    const req = Math.max(N, Nocc, 1);
    return { A, N, Nocc, req, sl: slAt(A, req, T, aht), occ: A / req, asa: asaAt(A, req, aht) };
  }

  /* ---------- records ---------- */
  /**
   * Flatten day documents into interval records.
   * days: iterable of {q, d, st, c:{field:[...]}}; f: {from, to, queues:Set|null, h0, h1}
   */
  function flatten(days, f) {
    const out = [];
    for (const doc of days) {
      if (f.from && doc.d < f.from) continue;
      if (f.to && doc.d > f.to) continue;
      if (f.queues && !f.queues.has(doc.q)) continue;
      const st = doc.st || 15, n = Math.round(1440 / st), c = doc.c || {};
      for (let i = 0; i < n; i++) {
        const min = i * st;
        if (f.h0 != null && min < f.h0 * 60) continue;
        if (f.h1 != null && min >= f.h1 * 60) continue;
        let any = false; const r = { q: doc.q, d: doc.d, i, min, st, iv: st * 60, demo: !!doc.demo };
        for (const k of FIELDS) { const a = c[k]; const v = a ? a[i] : null; r[k] = (v == null || v === '' || Number.isNaN(v)) ? null : v; if (r[k] != null) any = true; }
        if (any) out.push(r);
      }
    }
    return out;
  }

  /** Aggregate interval records into KPIs. SL is weighted by offered volume, AHT/ASA by handled. */
  function agg(recs, cfg) {
    const t = { n: 0, vol: 0, volF: 0, volFn: 0, hnd: 0, ab: 0, ahtW: 0, ahtN: 0, ahtFW: 0, ahtFN: 0, slW: 0, slN: 0, slFW: 0, slFN: 0, asaW: 0, asaN: 0,
      hcHrs: 0, hcN: 0, hcSum: 0, hcFHrs: 0, fteRHrs: 0, slHit: 0, slCnt: 0, absErr: 0, absBase: 0, volN: 0 };
    const tgt = cfg ? cfg.slTgt : 90;
    for (const r of recs) {
      t.n++;
      if (r.vol != null) { t.vol += r.vol; t.volN++; }
      if (r.volF != null) { t.volF += r.volF; t.volFn++; if (r.vol != null) { t.absErr += Math.abs(r.vol - r.volF); t.absBase += r.vol; } }
      if (r.hnd != null) t.hnd += r.hnd;
      if (r.ab != null) t.ab += r.ab;
      const hw = r.hnd != null ? r.hnd : (r.vol != null ? r.vol - (r.ab || 0) : 0);
      if (r.aht != null && hw > 0) { t.ahtW += r.aht * hw; t.ahtN += hw; }
      if (r.ahtF != null && r.volF > 0) { t.ahtFW += r.ahtF * r.volF; t.ahtFN += r.volF; }
      if (r.sl != null) { const w = r.vol > 0 ? r.vol : 0; t.slW += r.sl * w; t.slN += w; t.slCnt++; if (r.sl >= tgt) t.slHit++; }
      if (r.slF != null) { const w = r.volF > 0 ? r.volF : 0; t.slFW += r.slF * w; t.slFN += w; }
      if (r.asa != null && hw > 0) { t.asaW += r.asa * hw; t.asaN += hw; }
      if (r.hcA != null) { t.hcHrs += r.hcA * r.iv / 3600; t.hcN++; t.hcSum += r.hcA; }
      if (r.hcF != null) t.hcFHrs += r.hcF * r.iv / 3600;
      if (r.fteR != null) t.fteRHrs += r.fteR * r.iv / 3600;
    }
    const hasHnd = recs.some(r => r.hnd != null);
    return {
      n: t.n,
      vol: t.volN ? t.vol : null,
      volF: t.volFn ? t.volF : null,
      hnd: hasHnd ? t.hnd : (t.volN ? t.vol - t.ab : null),
      ab: t.volN ? t.ab : null,
      abPct: t.vol > 0 ? t.ab / t.vol * 100 : null,
      aht: t.ahtN ? t.ahtW / t.ahtN : null,
      ahtF: t.ahtFN ? t.ahtFW / t.ahtFN : null,
      sl: t.slN ? t.slW / t.slN : (t.slCnt ? null : null),
      slF: t.slFN ? t.slFW / t.slFN : null,
      asa: t.asaN ? t.asaW / t.asaN : null,
      hcAvg: t.hcN ? t.hcSum / t.hcN : null,
      hcHrs: t.hcN ? t.hcHrs : null,
      hcFHrs: t.hcFHrs || null,
      fteRHrs: t.fteRHrs || null,
      slHit: t.slHit, slCnt: t.slCnt,
      // forecast accuracy: total-level and interval-level (1 - WAPE)
      accDay: (t.vol > 0 && t.volFn) ? Math.max(0, 1 - Math.abs(t.vol - t.volF) / t.vol) * 100 : null,
      accIv: t.absBase > 0 ? Math.max(0, 1 - t.absErr / t.absBase) * 100 : null,
    };
  }

  /** group records by granularity: '15' | 'h' | 'd' | 'w' | 'm' | 'tod' | 'hod' | 'dow' */
  function groupKey(r, g, ws) {
    switch (g) {
      case '15': return r.d + ' ' + hhmm(r.min);
      case 'h': return r.d + ' ' + hhmm(Math.floor(r.min / 60) * 60);
      case 'd': return r.d;
      case 'w': return weekStartOf(r.d, ws || 0);
      case 'm': return monthOf(r.d);
      case 'tod': return hhmm(r.min);
      case 'hod': return hhmm(Math.floor(r.min / 60) * 60);
      case 'dow': return String(dow(r.d));
      default: return r.d;
    }
  }
  function group(recs, g, cfg) {
    const m = new Map();
    for (const r of recs) { const k = groupKey(r, g, cfg && cfg.weekStart); let a = m.get(k); if (!a) { a = []; m.set(k, a); } a.push(r); }
    const keys = [...m.keys()].sort((a, b) => (g === 'dow' ? ((+a - (cfg.weekStart || 0) + 7) % 7) - ((+b - (cfg.weekStart || 0) + 7) % 7) : (a < b ? -1 : a > b ? 1 : 0)));
    // profile groupings average over days so totals stay per-day comparable
    return keys.map(k => {
      const rs = m.get(k), a = agg(rs, cfg);
      if (g === 'tod' || g === 'hod' || g === 'dow') {
        const nd = new Set(rs.map(r => r.d)).size || 1;
        a.days = nd; ['vol', 'volF', 'hnd', 'ab', 'hcHrs', 'fteRHrs'].forEach(f => { if (a[f] != null) a[f] = a[f] / nd; });
      }
      return { key: k, recs: rs, a };
    });
  }

  /* ---------- RAG ---------- */
  function rag(kind, v, cfg) {
    if (v == null || Number.isNaN(v) || !Number.isFinite(v)) return '';
    const R = cfg.rag;
    switch (kind) {
      case 'sl': return v >= cfg.slTgt ? 'g' : v >= cfg.slTgt - R.sl ? 'y' : 'r';
      case 'ab': return v <= cfg.abTgt ? 'g' : v <= cfg.abTgt + R.ab ? 'y' : 'r';
      case 'aht': return v <= cfg.ahtTgt ? 'g' : v <= cfg.ahtTgt * (1 + R.aht / 100) ? 'y' : 'r';
      case 'asa': return v <= cfg.asaTgt ? 'g' : v <= cfg.asaTgt * (1 + R.aht / 100) ? 'y' : 'r';
      case 'acc': return v >= cfg.accTgt ? 'g' : v >= cfg.accTgt - R.acc ? 'y' : 'r';
      case 'occ': return (v <= cfg.occ && v >= cfg.occ - 10) ? 'g' : (v <= cfg.occ + 5 && v >= cfg.occ - 15) ? 'y' : 'r';
      case 'gapPct': return v >= 0 ? 'g' : v >= -R.gap ? 'y' : 'r';
      case 'dev': { const a = Math.abs(v); return a <= cfg.rtm.dev / 2 ? 'g' : a <= cfg.rtm.dev ? 'y' : 'r'; }
      default: return '';
    }
  }

  /* ---------- capacity ---------- */
  function capOpts(cfg, ivSec) { return { T: cfg.slT, tgt: cfg.slTgt / 100, occ: cfg.occ / 100, iv: ivSec }; }
  /** add Erlang requirement to each record (uses vol & aht; falls back to ahtF) */
  function withReq(recs, cfg, useForecast) {
    const shrink = cfg.shrink / 100;
    return recs.map(r => {
      const calls = useForecast ? r.volF : r.vol;
      const aht = useForecast ? (r.ahtF || r.aht) : (r.aht || r.ahtF);
      const q = required(calls, aht, capOpts(cfg, r.iv));
      const reqG = q.req ? q.req / (1 - shrink) : 0;
      const gap = r.hcA != null ? r.hcA - q.req : null;
      const slAct = (r.hcA != null && q.A > 0) ? slAt(q.A, r.hcA, cfg.slT, aht) * 100 : null;
      return Object.assign({}, r, { calls: calls == null ? null : calls, ahtU: aht || null, A: q.A, N: q.N, Nocc: q.Nocc, req: q.req, reqG, gap, slExp: slAct });
    });
  }
  /** weekly / period capacity summary from records that already carry req */
  function capSummary(rq, cfg, availHC) {
    let wl = 0, net = 0, staffed = 0, staffedN = 0, verint = 0, calls = 0, under = 0, over = 0, ivs = 0, peak = 0, short = 0;
    for (const r of rq) {
      const h = r.iv / 3600; ivs++;
      wl += (r.A || 0) * h; net += (r.req || 0) * h; calls += r.calls || 0; peak = Math.max(peak, r.req || 0);
      if (r.hcA != null) { staffed += r.hcA * h; staffedN++; if (r.req) { if (r.hcA < r.req) { under++; short += (r.req - r.hcA) * h; } else over++; } }
      if (r.fteR != null) verint += r.fteR * h;
    }
    const days = new Set(rq.map(r => r.d)).size || 1;
    const ivSec = rq.reduce((s, r) => s + ((r.calls != null) ? r.iv : 0), 0);
    const weeks = ivSec > 0 ? ivSec / 604800 : days / 7;
    const gross = net / (1 - cfg.shrink / 100);
    const reqHC = gross / (cfg.netHrs * weeks);
    const shiftNet = cfg.shiftHrs - (cfg.breakN * cfg.breakMin) / 60;
    return {
      days, weeks, calls, workloadHrs: wl, netHrs: net, grossHrs: gross, reqHC, availHC,
      gapHC: availHC != null ? availHC - reqHC : null,
      gapPct: (availHC != null && reqHC > 0) ? (availHC - reqHC) / reqHC * 100 : null,
      staffedHrs: staffedN ? staffed : null, verintHrs: verint || null,
      shifts: shiftNet > 0 ? gross / shiftNet : null, shiftNet,
      availShifts: (availHC != null && shiftNet > 0) ? availHC * cfg.netHrs / shiftNet * weeks : null,
      underIv: under, overIv: over, shortHrs: short, peak, occAvg: net > 0 ? wl / net * 100 : null,
    };
  }

  /* ---------- forecast (auto-learning): three methods, the one with the best recent backtest is chosen ---------- */
  // wavg  : same weekday, last 6 weeks, linear weights, damped level correction
  // exp   : same weekday, exponential weights (recent weeks count more), full level correction
  // trend : exp + week-over-week growth carried forward
  // shape : daily total from 'exp', intraday shape blended with the last 7 days of any weekday (robust with short history)
  const METHODS = ['wavg', 'exp', 'trend', 'shape'];
  function dayDoc(byKey, q, d) { const doc = byKey.get(q + '|' + d); return (doc && doc.c && doc.c.vol && doc.c.vol.some(v => v != null)) ? doc : null; }
  function forecastDay(byKey, q, date, asOf, opt) {
    opt = opt || {};
    const method = opt.method || 'wavg', weeks = opt.weeks || 6, W = [];
    let st = 15;
    for (let k = 1; k <= weeks + 4 && W.length < weeks; k++) {
      const d = addDays(date, -7 * k);
      if (d >= asOf) continue;
      const doc = dayDoc(byKey, q, d);
      if (doc) { const j = W.length; W.push({ doc, w: method === 'wavg' ? (weeks - j) : Math.pow(0.55, j) }); st = doc.st || 15; }
    }
    if (!W.length) return null;
    const n = Math.round(1440 / st), vol = new Array(n).fill(null), aht = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      const vals = W.map(x => ({ v: x.doc.c.vol[i], a: x.doc.c.aht ? x.doc.c.aht[i] : null, h: x.doc.c.hnd ? x.doc.c.hnd[i] : null, w: x.w })).filter(x => x.v != null);
      if (!vals.length) continue;
      const sorted = vals.map(x => x.v).sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
      let sw = 0, sv = 0, aw = 0, av = 0;
      for (const x of vals) {
        const v = (vals.length >= 3 && med > 0 && x.v > med * 2.2) ? med * 1.5 : x.v; // damp outage spikes
        sw += x.w; sv += x.w * v;
        if (x.a != null) { const hw = (x.h != null ? x.h : x.v) * x.w; aw += hw; av += hw * x.a; }
      }
      vol[i] = sv / sw; aht[i] = aw > 0 ? av / aw : null;
    }
    return { vol, aht, st, basis: W.length };
  }
  function sumArr(a) { let s = 0; for (const v of a) if (v != null) s += v; return s; }
  function levelFactor(byKey, q, asOf, opt) {
    let act = 0, fc = 0;
    for (let k = 1; k <= 7; k++) {
      const d = addDays(asOf, -k), doc = dayDoc(byKey, q, d); if (!doc) continue;
      const f = forecastDay(byKey, q, d, d, opt); if (!f) continue;
      for (let i = 0; i < f.vol.length; i++) { const a = doc.c.vol[i]; if (a != null && f.vol[i] != null) { act += a; fc += f.vol[i]; } }
    }
    if (fc <= 0) return 1;
    const raw = act / fc;
    if (opt && opt.method === 'shape') opt = Object.assign({}, opt, { method: 'exp' });
    if ((opt && opt.method) === 'wavg') return Math.min(1.12, Math.max(0.88, 1 + (raw - 1) * 0.5));
    return Math.min(1.25, Math.max(0.8, raw));
  }
  function growth(byKey, q, asOf) {
    let a = 0, b = 0;
    for (let k = 1; k <= 7; k++) { const d1 = dayDoc(byKey, q, addDays(asOf, -k)), d2 = dayDoc(byKey, q, addDays(asOf, -k - 7)); if (d1 && d2) { a += sumArr(d1.c.vol); b += sumArr(d2.c.vol); } }
    return b > 0 ? Math.min(1.15, Math.max(0.9, a / b)) : 1;
  }
  function recentShape(byKey, q, asOf, n) {
    const prof = new Array(n).fill(0); let days = 0;
    for (let k = 1; k <= 7; k++) { const doc = dayDoc(byKey, q, addDays(asOf, -k)); if (!doc || doc.c.vol.length !== n) continue; const t = sumArr(doc.c.vol); if (t <= 0) continue; doc.c.vol.forEach((v, i) => { if (v != null) prof[i] += v / t; }); days++; }
    return days ? prof.map(v => v / days) : null;
  }
  function forecast(byKey, q, date, asOf, opt) {
    opt = opt || {};
    const f = forecastDay(byKey, q, date, asOf, opt.method === 'shape' ? Object.assign({}, opt, { method: 'exp' }) : opt); if (!f) return null;
    if (opt.method === 'shape') {
      const sh = recentShape(byKey, q, asOf, f.vol.length), tot = sumArr(f.vol);
      if (sh && tot > 0) f.vol = f.vol.map((v, i) => (v == null && !sh[i]) ? null : 0.5 * (v || 0) + 0.5 * sh[i] * tot);
    }
    let L = levelFactor(byKey, q, asOf, opt);
    if (opt.method === 'trend') { const g = growth(byKey, q, asOf), h = Math.max(1, diffDays(asOf, date) + 1); L *= Math.pow(g, h / 7); }
    f.vol = f.vol.map(v => v == null ? null : Math.round(v * L * 10) / 10); f.level = L; f.method = opt.method || 'wavg'; return f;
  }
  /** rolling-origin backtest: each day forecast only from data before it */
  function backtest(byKey, q, dates, opt) {
    return dates.map(d => {
      const doc = dayDoc(byKey, q, d); if (!doc) return null;
      const f = forecast(byKey, q, d, d, opt); if (!f) return null;
      let A = 0, F = 0, E = 0, V = 0, VE = 0, Vn = 0;
      for (let i = 0; i < f.vol.length; i++) {
        const a = doc.c.vol[i]; if (a == null) continue;
        if (f.vol[i] != null) { A += a; F += f.vol[i]; E += Math.abs(a - f.vol[i]); }
        const vf = doc.c.volF ? doc.c.volF[i] : null; if (vf != null) { V += vf; VE += Math.abs(a - vf); Vn += a; }
      }
      if (A <= 0) return null;
      return { d, act: A, fc: F, accDay: Math.max(0, 1 - Math.abs(A - F) / A) * 100, accIv: Math.max(0, 1 - E / A) * 100,
        vf: Vn ? V : null, vAccDay: Vn ? Math.max(0, 1 - Math.abs(Vn - V) / Vn) * 100 : null, vAccIv: Vn ? Math.max(0, 1 - VE / Vn) * 100 : null };
    }).filter(Boolean);
  }
  /** pick the method with the best interval accuracy over the last `days` days before asOf */
  function chooseMethod(byKey, q, asOf, days) {
    const dates = range(addDays(asOf, -(days || 14)), addDays(asOf, -1));
    const scores = METHODS.map(m => { const bt = backtest(byKey, q, dates, { method: m }); const A = bt.reduce((s, b) => s + b.act, 0); const E = bt.reduce((s, b) => s + (1 - b.accIv / 100) * b.act, 0); return { m, n: bt.length, acc: A > 0 ? (1 - E / A) * 100 : null, bt }; });
    const ok = scores.filter(s => s.acc != null).sort((a, b) => b.acc - a.acc);
    return { best: ok.length ? ok[0].m : 'wavg', scores };
  }

  const api = { FIELDS, pad, ymd, parseYmd, addDays, dow, diffDays, weekStartOf, monthOf, todayLocal, hhmm, range,
    erlangB, erlangC, slAt, asaAt, required, flatten, agg, group, groupKey, rag, capOpts, withReq, capSummary,
    forecastDay, forecast, levelFactor, backtest, chooseMethod, METHODS, sumArr };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PC = api;
})(typeof window !== 'undefined' ? window : globalThis);

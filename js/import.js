/* Planner — import & parsing (Excel/CSV rows, Word/PDF tables, OCR text, pasted text). Pure logic; works in Node for tests. */
(function (root) {
  'use strict';
  const PC = root.PC || (typeof require !== 'undefined' ? require('./calc.js') : null);

  const SYN = {
    queue: ['queue name', 'queue', 'skill', 'skill name', 'skill group', 'campaign', 'call type', 'application', 'split', 'service', 'اسم الطابور', 'الكامبين', 'الحملة'],
    date: ['date', 'day', 'interval date', 'report date', 'start date', 'التاريخ', 'اليوم'],
    time: ['time', 'interval start', 'start time', 'interval', 'half hour', 'period', 'الوقت', 'الفترة'],
    datetime: ['date time', 'datetime', 'timestamp', 'interval start time', 'start date time', 'date/time', 'interval start date time'],
    step: ['time interval', 'interval length', 'interval duration'],
    vol: ['volume (absolute act)', 'offered', 'calls offered', 'contacts offered', 'offered calls', 'noffered', 'incoming', 'incoming calls', 'inbound calls', 'calls', 'volume', 'total calls', 'received', 'المكالمات الواردة', 'الوارد', 'الواردة'],
    volF: ['volume (absolute for)', 'forecast volume', 'forecasted volume', 'volume forecast', 'fcst volume', 'forecast calls', 'forecast'],
    hnd: ['volume handled (absolute act)', 'handled', 'answered', 'calls handled', 'calls answered', 'answered calls', 'nhandled', 'handled calls', 'contacts handled', 'المستلمة', 'المجابة', 'المستلم'],
    ab: ['abandons (absolute act)', 'abandoned', 'abandons', 'abandoned calls', 'calls abandoned', 'nabandon', 'abandon', 'المهجورة', 'المهجور'],
    aht: ['activity handling time (absolute act)', 'aht', 'average handle time', 'avg handle time', 'average handling time', 'avg handling time', 'aht (sec)', 'متوسط مدة المكالمة'],
    ahtF: ['activity handling time (absolute for)', 'forecast aht', 'aht forecast', 'fcst aht'],
    sl: ['service level (absolute act)', 'service level', 'sl', 'service level %', 'sl %', 'sla', 'service level (%)', 'مستوى الخدمة'],
    slF: ['service level (absolute for)', 'forecast service level'],
    ansIn: ['answered within sl', 'answered within threshold', 'calls answered within sl', 'nansweredwithinsl', 'answered in sl', 'ans in sl', 'servicelevelcalls', 'service level calls'],
    asa: ['average speed to answer (absolute act)', 'asa', 'average speed of answer', 'avg speed of answer', 'average speed to answer', 'avg speed to answer'],
    asaF: ['average speed to answer (absolute for)'],
    hcA: ['headcount staffing (absolute act)', 'staffed', 'agents staffed', 'logged in', 'logged in agents', 'avg agents', 'staffed agents', 'agents', 'headcount', 'الموظفين'],
    hcF: ['headcount staffing (absolute for)', 'scheduled', 'scheduled agents', 'forecast staffing'],
    fteA: ['full time equivalents (absolute act)', 'fte', 'fte actual'],
    fteF: ['full time equivalents (absolute for)', 'fte forecast', 'scheduled fte'],
    fteR: ['full time equivalents (absolute req)', 'required', 'required fte', 'fte required', 'req fte', 'required agents'],
    occA: ['occupancy (absolute act)', 'occupancy', 'occ'],
    occF: ['occupancy (absolute for)'],
  };
  const ROSTER_HINTS = ['organization', 'employee number', 'username', 'first name', 'last name', 'job title', 'contract type', 'language skills', '#internal id'];
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[‏‎]/g, '').replace(/\s+/g, ' ').trim();

  /* ---------- numbers / dates ---------- */
  const AR_DIG = /[٠-٩۰-۹]/g;
  function latinDigits(s) { return String(s).replace(AR_DIG, c => String((c.charCodeAt(0) & 0xf) % 10)).replace(/٫/g, '.').replace(/٬/g, ','); }
  function num(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'boolean') return null;
    const s = latinDigits(v).replace(/[,%\s]/g, '').replace(/^\((.*)\)$/, '-$1');
    if (s === '' || s === '-' || /^n\/?a$/i.test(s)) return null;
    if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(s)) return durationSec(s);
    const n = parseFloat(s); return Number.isFinite(n) ? n : null;
  }
  function durationSec(s) { const p = String(s).split(':').map(Number); if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2]; if (p.length === 2) return p[0] * 60 + p[1]; return Number(s); }
  function serialToYmd(serial) { const days = Math.floor(serial); const t = Date.UTC(1899, 11, 30) + days * 86400000; const x = new Date(t); return PC.ymd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()); }
  function parseDate(v, order) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return PC.ymd(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number') return v > 20000 && v < 80000 ? serialToYmd(v) : null;
    const s = latinDigits(v).trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return PC.ymd(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (m) {
      let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
      let mo, d;
      if (a > 12) { d = a; mo = b; } else if (b > 12) { mo = a; d = b; } else if (order === 'DMY') { d = a; mo = b; } else { mo = a; d = b; }
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      return PC.ymd(y, mo, d);
    }
    m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s](\d{2,4})/);
    if (m) { const mi = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase()); if (mi >= 0) { let y = +m[3]; if (y < 100) y += 2000; return PC.ymd(y, mi + 1, +m[1]); } }
    return null;
  }
  /** minutes of day */
  function parseTime(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return v.getHours() * 60 + v.getMinutes();
    if (typeof v === 'number') { const f = v >= 1 ? v - Math.floor(v) : v; return Math.round(f * 1440) % 1440; }
    const s = latinDigits(v).trim();
    const m = s.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?[Mm]\.?|ص|م)?/);
    if (!m) { const m2 = s.match(/^(\d{3,4})$/); if (m2) { const x = +m2[1]; return (Math.floor(x / 100) % 24) * 60 + (x % 100); } return null; }
    let h = +m[1]; const mi = +m[2]; const ap = m[4] ? m[4].toLowerCase() : '';
    if (ap.startsWith('p') || ap === 'م') { if (h < 12) h += 12; } else if ((ap.startsWith('a') || ap === 'ص') && h === 12) h = 0;
    if (h > 23 || mi > 59) return null; return h * 60 + mi;
  }
  function parseDateTime(v, order) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return { d: parseDate(v), min: parseTime(v) };
    if (typeof v === 'number') return { d: serialToYmd(v), min: parseTime(v) };
    const s = latinDigits(v).trim(); const parts = s.split(/[ T]+/);
    return { d: parseDate(parts[0], order), min: parseTime(parts.slice(1).join(' ')) };
  }

  /* ---------- header detection & mapping ---------- */
  function detectHeader(rows) {
    let best = -1, bestScore = 0, fmt = null;
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const row = rows[r] || [];
      for (let c = 0; c < row.length; c++) if (norm(row[c]) === 'date_time_format' && rows[r + 1]) fmt = String(rows[r + 1][c] || '');
      let score = 0;
      for (const cell of row) { const h = norm(cell); if (!h) continue; for (const k in SYN) if (SYN[k].includes(h)) { score++; break; } }
      const roster = row.filter(cell => ROSTER_HINTS.includes(norm(cell))).length;
      if (roster >= 3) return { row: r, kind: 'roster', fmt };
      if (score > bestScore) { bestScore = score; best = r; }
    }
    return bestScore >= 2 ? { row: best, kind: 'interval', fmt } : { row: -1, kind: null, fmt };
  }
  function autoMap(headers) {
    const H = headers.map(norm), map = {}, used = new Set();
    for (const k in SYN) { const i = H.findIndex((h, j) => !used.has(j) && SYN[k].includes(h)); if (i >= 0) { map[k] = i; used.add(i); } }
    for (const k in SYN) {
      if (map[k] != null) continue;
      const i = H.findIndex((h, j) => !used.has(j) && h && SYN[k].some(s => s.length >= 4 && (h.includes(s) || (h.length >= 4 && s.includes(h)))));
      if (i >= 0) { map[k] = i; used.add(i); }
    }
    return map;
  }

  /**
   * Convert table rows (array of arrays) into day documents.
   * opts: {map, headerRow, order:'MDY'|'DMY', queue: default queue name, step}
   */
  function rowsToDays(rows, opts) {
    const map = opts.map, start = (opts.headerRow == null ? 0 : opts.headerRow) + 1, warnings = [];
    const get = (row, k) => (map[k] == null ? null : row[map[k]]);
    const recs = [];
    let bad = 0;
    for (let r = start; r < rows.length; r++) {
      const row = rows[r]; if (!row || row.every(c => c == null || c === '')) continue;
      let d = null, min = null;
      if (map.datetime != null) { const x = parseDateTime(get(row, 'datetime'), opts.order); if (x) { d = x.d; min = x.min; } }
      if (map.date != null) { const dv = get(row, 'date'); const x = parseDate(dv, opts.order); if (x) d = x; if (min == null && typeof dv === 'string' && /\d[:.]\d\d/.test(dv)) min = parseDateTime(dv, opts.order).min; }
      if (map.time != null) { const tm = parseTime(get(row, 'time')); if (tm != null) min = tm; }
      if (!d && opts.date) d = opts.date;
      if (!d || min == null) { bad++; continue; }
      const rec = { d, min, q: (map.queue != null && get(row, 'queue') != null && String(get(row, 'queue')).trim()) || opts.queue || 'Default' };
      for (const k of PC.FIELDS) rec[k] = num(get(row, k));
      rec.ansIn = num(get(row, 'ansIn'));
      if (map.step != null) { const sv = get(row, 'step'); const sm = typeof sv === 'number' ? Math.round((sv < 1 ? sv : sv - Math.floor(sv)) * 1440) : parseTime(sv); if (sm) rec.step = sm; }
      recs.push(rec);
    }
    if (bad) warnings.push({ k: 'rowsSkipped', n: bad });
    if (!recs.length) return { days: [], warnings, rows: 0 };
    // interval length
    let step = opts.step || recs.find(r => r.step)?.step || null;
    if (!step) {
      const mins = [...new Set(recs.map(r => r.min))].sort((a, b) => a - b); let g = 60;
      for (let i = 1; i < mins.length; i++) g = Math.min(g, mins[i] - mins[i - 1]);
      step = [5, 10, 15, 30, 60].find(s => s >= g) || 15;
    }
    // scale fixes: fractions -> percent, day fractions -> seconds
    const fix = (k, test, f) => { const vals = recs.map(r => r[k]).filter(v => v != null); if (vals.length && test(vals)) recs.forEach(r => { if (r[k] != null) r[k] = f(r[k]); }); };
    ['sl', 'slF', 'occA', 'occF'].forEach(k => fix(k, v => Math.max(...v) <= 1.0001, x => x * 100));
    ['aht', 'ahtF', 'asa', 'asaF'].forEach(k => fix(k, v => Math.max(...v) < 1 && v.some(x => x > 0), x => x * 86400));
    recs.forEach(r => { if (r.sl == null && r.ansIn != null && r.vol > 0) r.sl = Math.min(100, r.ansIn / r.vol * 100); if (r.hnd == null && r.vol != null && r.ab != null) r.hnd = r.vol - r.ab; });
    const n = Math.round(1440 / step), byKey = new Map();
    for (const r of recs) {
      const key = r.q + '|' + r.d; let doc = byKey.get(key);
      if (!doc) { doc = { q: r.q, d: r.d, st: step, c: {} }; PC.FIELDS.forEach(f => doc.c[f] = new Array(n).fill(null)); byKey.set(key, doc); }
      const i = Math.floor(r.min / step); if (i < 0 || i >= n) continue;
      for (const f of PC.FIELDS) if (r[f] != null) doc.c[f][i] = Math.round(r[f] * 100) / 100;
    }
    const days = [...byKey.values()];
    days.forEach(doc => PC.FIELDS.forEach(f => { if (doc.c[f].every(v => v == null)) delete doc.c[f]; }));
    return { days, warnings, rows: recs.length, step, queues: [...new Set(days.map(x => x.q))], from: days.reduce((a, x) => a && a < x.d ? a : x.d, null), to: days.reduce((a, x) => a && a > x.d ? a : x.d, null) };
  }

  /* ---------- roster (Verint employee export) -> aggregated headcount (no personal data kept) ---------- */
  function rosterToHC(rows, headerRow, today) {
    const H = rows[headerRow].map(norm), col = n => H.indexOf(n);
    const ci = { org: col('organization'), city: col('city'), lang: col('language skills'), contract: col('contract type'), rot: col('rotation plan'), start: col('start date'), end: col('end date'), title: col('job title'), type: col('employee type'), dept: col('department') };
    const LANG = { a: 'A', ae: 'AE', ak: 'AK', ake: 'AKE', ka: 'AK', kae: 'AKE' };
    const groups = new Map(), ends = {}, tenure = { lt1: 0, y1_3: 0, y3_5: 0, gt5: 0 };
    let total = 0, ended = 0;
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r]; if (!row || row.every(c => c == null || c === '')) continue;
      const end = ci.end >= 0 ? parseDate(row[ci.end]) : null;
      if (end && end < today) { ended++; continue; }
      const org = ci.org >= 0 ? String(row[ci.org] || '').trim() : '';
      const parts = org.split(/\s+/);
      const site = (ci.city >= 0 && row[ci.city]) ? String(row[ci.city]).trim().toUpperCase() : (parts[0] || '—');
      const camp = parts.length >= 3 ? parts[1].toUpperCase() : '—';
      const team = org || '—';
      const lang = LANG[norm(ci.lang >= 0 ? row[ci.lang] : '')] || (ci.lang >= 0 && row[ci.lang] ? String(row[ci.lang]).toUpperCase() : '—');
      const contract = ci.contract >= 0 && row[ci.contract] ? String(row[ci.contract]).trim() : '—';
      const rot = ci.rot >= 0 && row[ci.rot] ? String(row[ci.rot]).trim() : '—';
      const title = norm(ci.title >= 0 ? row[ci.title] : '') + ' ' + norm(org);
      const ch = /social|chat|سوشيال/.test(title) ? 'Social Media' : /back ?office|function|\bbo\b|email/.test(title) ? 'Functions' : 'Inbound';
      const key = [site, team, camp, lang, contract, rot, ch].join('|');
      groups.set(key, (groups.get(key) || 0) + 1); total++;
      if (end) { const m = end.slice(0, 7); ends[m] = (ends[m] || 0) + 1; }
      const st = ci.start >= 0 ? parseDate(row[ci.start]) : null;
      if (st) { const y = PC.diffDays(st, today) / 365.25; tenure[y < 1 ? 'lt1' : y < 3 ? 'y1_3' : y < 5 ? 'y3_5' : 'gt5']++; }
    }
    const rowsOut = [...groups.entries()].map(([k, n]) => { const [site, team, camp, lang, contract, rot, ch] = k.split('|'); return { site, team, camp, lang, contract, rot, ch, n }; });
    return { total, ended, rows: rowsOut, ends, tenure, asOf: today };
  }

  /* ---------- free text (WhatsApp / Outlook / SMS / OCR) ---------- */
  const KW = [
    ['abPct', /(abandon(?:ed|ment)?\s*(?:rate|%|ratio)|نسبة\s*(?:ال)?(?:مهجور|هجر|المهجورة))/i],
    ['vol', /(offered|incoming|received|total\s*calls|\bcalls\b|(?:ال)?مكالمات\s*(?:ال)?وارد[ةه]?|(?:ال)?وارد[ةه]?|عدد\s*المكالمات)/i],
    ['hnd', /(answered|handled|\bans\b|(?:ال)?مستلم[ةه]?|(?:ال)?مجاب[ةه]?|تم\s*الرد|المردود)/i],
    ['ab', /(abandon(?:ed|s)?|aband\b|\babd\b|(?:ال)?مهجور[ةه]?|(?:ال)?متروك[ةه]?)/i],
    ['sl', /(service\s*level|\bsl\b|\bsla\b|مستو[ىي]\s*(?:ال)?خدم[ةه])/i],
    ['aht', /(\baht\b|handl(?:e|ing)\s*time|(?:متوسط|معدل)\s*(?:مد[ةه])?\s*(?:ال)?مكالم[ةه]|مد[ةه]\s*(?:ال)?مكالم[ةه])/i],
    ['asa', /(\basa\b|speed\s*(?:of|to)\s*answer|سرع[ةه]\s*(?:ال)?رد)/i],
    ['hcA', /(staffed|logged\s*in|\bagents?\b|\bhc\b|(?:ال)?موظف(?:ين)?|حضور|متواجد(?:ين)?)/i],
  ];
  function parseFreeText(text) {
    const out = []; let cur = null;
    const lines = latinDigits(text).replace(/\r/g, '').split('\n');
    const push = () => { if (cur && Object.keys(cur.v).length) out.push(cur); };
    const TIME = /(?:^|[^\d:])((?:[01]?\d|2[0-3])[:.][0-5]\d)(?![\d])(?:\s*([AaPp]\.?[Mm]\.?|ص|م)(?![\u0600-\u06FF]))?/;
    for (let line of lines) {
      line = line.trim(); if (!line) continue;
      const hits = [];
      for (const [k, re] of KW) { const g = new RegExp(re.source, 'gi'); let m; while ((m = g.exec(line))) hits.push({ k, s: m.index, e: m.index + m[0].length }); }
      hits.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s));
      const kws = []; hits.forEach(h => { if (!kws.some(t => h.s < t.e && h.e > t.s)) kws.push(h); });
      // a time token before the first keyword starts a new interval; later m:ss tokens are durations (AHT/ASA)
      const tm = line.match(TIME);
      let body = line;
      if (tm) {
        const ti = tm.index + tm[0].indexOf(tm[1]);
        if (!kws.length || ti < kws[0].s) { push(); cur = { min: parseTime(tm[1] + (tm[2] ? ' ' + tm[2] : '')), v: {} }; body = line.slice(0, ti) + ' '.repeat(tm[0].length - (ti - tm.index)) + line.slice(tm.index + tm[0].length); }
      }
      if (!cur) cur = { min: null, v: {} };
      const nums = []; const NR = /(-?\d+(?:,\d{3})+(?![\d])|-?\d+(?:[.,]\d+)?)(?::(\d{1,2}))?\s*(%)?/g; let m;
      while ((m = NR.exec(body))) { const raw = /,\d{3}(?!\d)/.test(m[1]) && !/\./.test(m[1]) ? m[1].replace(/,/g, '') : m[1].replace(',', '.'); nums.push({ s: m.index, e: m.index + m[0].length, v: m[2] != null ? (+m[1]) * 60 + (+m[2]) : parseFloat(raw), used: false }); }
      // orientation: "offered: 250" (number after) vs "250 offered" (number before)
      let aft = 0, bef = 0;
      kws.forEach(h => { if (nums.some(x => x.s >= h.e && /^[\s:=\-–]*$/.test(body.slice(h.e, x.s)))) aft++; if (nums.some(x => x.e <= h.s && /^\s*$/.test(body.slice(x.e, h.s)))) bef++; });
      const beforeFirst = bef > aft;
      kws.forEach((h, idx) => {
        const nextS = idx + 1 < kws.length ? kws[idx + 1].s : body.length, prevE = idx ? kws[idx - 1].e : 0;
        const after = () => nums.find(x => !x.used && x.s >= h.e && x.s < nextS);
        const before = () => [...nums].reverse().find(x => !x.used && x.e <= h.s && x.s >= prevE);
        const adjA = nums.find(x => !x.used && x.s >= h.e && x.s < nextS && /^[\s:=\-–]*$/.test(body.slice(h.e, x.s)));
        const adjB = [...nums].reverse().find(x => !x.used && x.e <= h.s && x.s >= prevE && /^\s*$/.test(body.slice(x.e, h.s)));
        const n = (adjA && adjB) ? (beforeFirst ? adjB : adjA) : (adjA || adjB || (beforeFirst ? (before() || after()) : (after() || before())));
        if (n && cur.v[h.k] == null) { cur.v[h.k] = n.v; n.used = true; }
      });
    }
    push();
    out.forEach(x => { const v = x.v; if (v.abPct != null && v.ab == null && v.vol != null) v.ab = Math.round(v.vol * v.abPct / 100); if (v.hnd == null && v.vol != null && v.ab != null) v.hnd = v.vol - v.ab; if (v.sl != null && v.sl <= 1) v.sl *= 100; delete v.abPct; });
    return out.filter(x => Object.keys(x.v).length);
  }

  /** split pasted tabular text into rows (tabs, semicolons, commas or 2+ spaces) */
  function textToRows(text) {
    const lines = latinDigits(text).replace(/\r/g, '').split('\n').filter(l => l.trim());
    if (lines.length < 2) return null;
    const seps = ['\t', ';', ',', /\s{2,}/, /\s+/];
    for (const sep of seps) {
      const rows = lines.map(l => l.split(sep).map(c => c.trim())).map(r => (sep instanceof RegExp) ? r.filter(c => /[\p{L}\p{N}%]/u.test(c)) : r);
      const freq = {}; rows.forEach(r => { freq[r.length] = (freq[r.length] || 0) + 1; });
      const mode = +Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0];
      const good = freq[mode];
      if (mode >= 3 && good >= Math.max(2, rows.length * 0.7)) return rows;
    }
    return null;
  }

  /** PDF text items -> rows (pdf.js getTextContent items with transform) */
  function pdfItemsToRows(items) {
    const lines = [];
    items.filter(it => it.str && it.str.trim()).forEach(it => {
      const x = it.transform[4], y = it.transform[5];
      let L = lines.find(l => Math.abs(l.y - y) < 3); if (!L) { L = { y, cells: [] }; lines.push(L); }
      L.cells.push({ x, w: it.width || it.str.length * 4, s: it.str.trim() });
    });
    lines.sort((a, b) => b.y - a.y);
    return lines.map(l => { l.cells.sort((a, b) => a.x - b.x); const out = []; let last = null; for (const c of l.cells) { if (last && c.x - (last.x + last.w) < 2.5) { out[out.length - 1] += ' ' + c.s; last = { x: last.x, w: c.x + c.w - last.x }; } else { out.push(c.s); last = c; } } return out; });
  }

  function htmlTablesToRows(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tables = [...doc.querySelectorAll('table')].map(t => [...t.querySelectorAll('tr')].map(tr => [...tr.children].map(td => td.textContent.trim())));
    if (!tables.length) return null;
    tables.sort((a, b) => b.length - a.length); return tables[0];
  }

  const api = { SYN, norm, num, parseDate, parseTime, parseDateTime, latinDigits, detectHeader, autoMap, rowsToDays, rosterToHC, parseFreeText, textToRows, pdfItemsToRows, htmlTablesToRows, durationSec };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PI = api;
})(typeof window !== 'undefined' ? window : globalThis);

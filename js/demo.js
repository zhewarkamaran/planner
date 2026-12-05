/* Planner — synthetic demo data (clearly marked demo, removable). Generated on request by the owner. */
(function () {
  'use strict';
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  const gauss = r => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const g = (h, m, s) => Math.exp(-0.5 * ((h - m) / s) ** 2);
  const shape = h => 0.05 + 0.2 * g(h, 0.2, 1.6) + 0.2 * g(h, 24.2, 1.6) + 0.62 * g(h, 11, 2.3) + 0.5 * g(h, 15.5, 2.4) + 1.0 * g(h, 19.6, 2.4);
  const r1 = v => Math.round(v * 10) / 10;

  function buildDays(cfg, today, nowMin) {
    const r = rng(20261205), q = 'Arabic Skill', st = 15, n = 96, start = PC.addDays(today, -55);
    const prof = Array.from({ length: n }, (_, i) => shape((i * st + 7.5) / 60)), ps = prof.reduce((a, b) => a + b, 0);
    const wd = [1.17, 1.0, 0.98, 0.99, 0.93, 0.95, 1.13], outage = PC.addDays(today, -9), out = [];
    for (const d of PC.range(start, today)) {
      const wk = PC.diffDays(start, d) / 7, base = 13200 * Math.pow(1.012, wk) * wd[PC.dow(d)] * (1 + gauss(r) * 0.03);
      const c = {}; PC.FIELDS.forEach(f => { c[f] = new Array(n).fill(null); });
      for (let i = 0; i < n; i++) {
        if (d === today && i * st > nowMin - st) break;
        const exp = base * prof[i] / ps, h = i * st / 60;
        const vol = Math.max(0, Math.round(exp * (1 + gauss(r) * 0.07))), volF = Math.max(0, Math.round(exp * (1 + gauss(r) * 0.05)));
        let aht = 160 + 22 * g(h, 3, 3) + 8 * Math.sin(h / 24 * 2 * Math.PI) + gauss(r) * 7;
        const ahtF = 160 + 22 * g(h, 3, 3) + 8 * Math.sin(h / 24 * 2 * Math.PI) + gauss(r) * 2;
        const reqF = PC.required(volF, ahtF, PC.capOpts(cfg, 900)).req || 1;
        const hcF = Math.max(1, Math.round(reqF * (1.03 + r() * 0.2)));
        let hcA = Math.max(1, Math.round(hcF * (0.915 + r() * 0.12)));
        if (d === outage && h >= 20 && h < 22.5) { aht *= 1.35; hcA = Math.round(hcA * 0.75); }
        const A = vol * aht / 900;
        const sl = Math.max(3, Math.min(100, PC.slAt(A, hcA, cfg.slT, aht) * 100 + gauss(r) * 1.5));
        const abRate = 0.003 + 0.3 * Math.pow(Math.max(0, (95 - sl) / 100), 1.1) + Math.abs(gauss(r)) * 0.002;
        const ab = Math.round(vol * abRate), asa = PC.asaAt(A, hcA, aht);
        c.vol[i] = vol; c.volF[i] = volF; c.hnd[i] = vol - ab; c.ab[i] = ab; c.aht[i] = Math.round(aht); c.ahtF[i] = Math.round(ahtF);
        c.sl[i] = Math.round(sl); c.slF[i] = Math.round(PC.slAt(volF * ahtF / 900, hcF, cfg.slT, ahtF) * 100);
        c.asa[i] = Number.isFinite(asa) ? r1(Math.min(300, asa)) : 300; c.asaF[i] = null;
        c.hcA[i] = hcA; c.hcF[i] = hcF; c.fteA[i] = hcA; c.fteF[i] = hcF; c.fteR[i] = Math.round(reqF / 0.7);
        c.occF[i] = hcF ? Math.min(100, Math.round(volF * ahtF / 900 / hcF * 100)) : null;
      }
      PC.FIELDS.forEach(f => { if (c[f].every(v => v == null)) delete c[f]; });
      out.push({ q, d, st, c });
    }
    return out;
  }
  function demoHC(today) {
    const r = rng(362), sites = [['BGD', 9], ['EBL', 8], ['SUL', 7], ['BSR', 6]], groups = new Map(), ends = {}, tenure = { lt1: 0, y1_3: 0, y3_5: 0, gt5: 0 };
    let total = 0; const target = 362, teamsAll = [];
    sites.forEach(([s, nT]) => { for (let k = 1; k <= nT; k++) teamsAll.push({ s, team: s + ' AR T' + PC.pad(k) }); });
    const per = Math.floor(target / teamsAll.length); let extra = target - per * teamsAll.length;
    teamsAll.forEach((tm, idx) => {
      const size = per + (extra-- > 0 ? 1 : 0);
      const ch = idx === 2 || idx === 11 ? 'Social Media' : idx === 5 ? 'Functions' : 'Inbound';
      for (let p = 0; p < size; p++) {
        const x = r(), lang = x < 0.42 ? 'A' : x < 0.73 ? 'AE' : x < 0.95 ? 'AK' : 'AKE';
        const contract = r() < 0.96 ? 'PTE TEMP' : 'PTE Permanent', rot = r() < 0.8 ? 'Flexible off' : 'P' + (1 + Math.floor(r() * 7));
        const key = [tm.s, tm.team, 'AR', lang, contract, rot, ch].join('|'); groups.set(key, (groups.get(key) || 0) + 1); total++;
        const m = PC.addDays(today, 20 + Math.floor(r() * 700)).slice(0, 7); ends[m] = (ends[m] || 0) + 1;
        const y = r(); tenure[y < 0.6 ? 'lt1' : y < 0.95 ? 'y1_3' : y < 0.98 ? 'y3_5' : 'gt5']++;
      }
    });
    const rows = [...groups.entries()].map(([k, n]) => { const [site, team, camp, lang, contract, rot, ch] = k.split('|'); return { site, team, camp, lang, contract, rot, ch, n }; });
    return { total, ended: 0, rows, ends, tenure, asOf: today, src: 'demo', demo: true, at: new Date().toISOString() };
  }
  async function load() {
    if (!S.owner) { toast(t('ownerOnly'), true); return; }
    if (S.hasReal && !await confirmBox(t('loadDemo'), t('demoOverReal'))) return;
    const today = PC.todayLocal(), x = new Date(), nowMin = x.getHours() * 60 + x.getMinutes();
    // never overwrite real data: ask the server which days hold real data, not only the local view
    const realKeys = new Set();
    try { const snap = await Store.col('iv').where('demo', '==', false).get(); snap.docs.forEach(s => { const x = s.data(); if (x && x.q && x.d) realKeys.add(x.q + '|' + x.d); }); } catch (e) { /* fall back to the local view */ }
    if (realKeys.size && !S.hasReal && !await confirmBox(t('loadDemo'), t('demoOverReal'))) return;
    const days = buildDays(S.cfg, today, nowMin).filter(d => { if (realKeys.has(d.q + '|' + d.d)) return false; const cur = S.days.get(d.q + '|' + d.d); return !cur || cur.demo; });
    const m = modal(t('loadDemo'), html`<p id="demoProg">${t('demoWriting', { i: 0, n: days.length })}</p><p class="note">${t('demoTip')}</p>`, []);
    let i = 0, failed = 0;
    for (const d of days) {
      try { await Store.set('iv/' + docId(d.q) + '_' + d.d, Object.assign(d, { demo: true, src: 'demo', by: S.me.uid, at: new Date().toISOString() })); } catch (e) { failed++; console.warn(e); if (e && e.code === 'quota_exceeded') break; }
      i++; const p = $('#demoProg'); if (p) p.textContent = t('demoWriting', { i, n: days.length }); await sleep(60);
    }
    if (!S.hc || S.hc.demo) { try { await Store.set('hc/main', demoHC(today)); } catch (e) { failed++; } }
    m.close();
    logAct('demo', t('demoLoaded', { n: days.length - failed }));
    toast(failed ? t('importPartial', { ok: days.length - failed, bad: failed }) : t('demoDone'), !!failed);
  }
  async function remove() {
    const list = [...S.days.values()].filter(d => d.demo); let n = 0;
    for (const d of list) { try { await Store.del('iv/' + docId(d.q) + '_' + d.d); n++; } catch (e) { console.warn(e); } }
    if (S.hc && S.hc.demo) { try { await Store.del('hc/main'); } catch (e) { /* ignore */ } }
    logAct('delete', t('demoRemoved', { n })); toast(t('deletedN', { n }));
  }
  window.Demo = { load, remove, buildDays, demoHC };
})();

/* Planner — full backup (JSON) and restore. Admin only; access is also enforced by the Firestore rules. */
(function () {
  'use strict';
  const strip = x => { const o = Object.assign({}, x); delete o._id; return o; };
  const byId = list => Object.fromEntries(list.map(x => [x._id, strip(x)]));
  async function collect(progress) {
    const out = { app: 'Planner', format: 1, version: (window.PLANNER_CONFIG || {}).version || '', exportedAt: new Date().toISOString(), by: S.me.email || S.me.uid, data: { cfg: {}, hc: {}, users: {}, iv: {}, imp: {}, notes: {}, log: {} } };
    const D = out.data, step = m => progress && progress(m);
    step('cfg'); const cfg = await Store.get('cfg/main'); if (cfg) D.cfg.main = cfg;
    const hc = await Store.get('hc/main'); if (hc) D.hc.main = hc;
    step('users'); D.users = byId(await Store.list('users'));
    step('iv'); const ivs = await Store.list('iv'); D.iv = byId(ivs);
    step('imp'); D.imp = byId(await Store.list('imp'));
    step('notes'); for (const d of [...new Set(ivs.map(x => x.d))]) { const ns = await Store.list('notes/' + d + '/n').catch(() => []); if (ns.length) D.notes[d] = byId(ns); }
    step('log'); for (const u of [...new Set([...Object.keys(D.users), 'legacy-artifact'])]) { const ls = await Store.list('log/' + u + '/d').catch(() => []); if (ls.length) D.log[u] = byId(ls); }
    return out;
  }
  function summary(b) {
    const D = (b && b.data) || {}, c = o => Object.keys(o || {}).length;
    return { iv: c(D.iv), imp: c(D.imp), users: c(D.users), notes: Object.values(D.notes || {}).reduce((s, o) => s + c(o), 0), log: Object.values(D.log || {}).reduce((s, o) => s + c(o), 0), cfg: !!(D.cfg && D.cfg.main), hc: !!(D.hc && D.hc.main) };
  }
  async function download() {
    toast(t('backupRunning'));
    const b = await collect(), s = summary(b);
    await saveFile('Planner-backup-' + PC.todayLocal() + '.json', new Blob([JSON.stringify(b)], { type: 'application/json' }));
    logAct('backup', t('backupLog', { d: s.iv, u: s.users }));
  }
  async function restore(b, onProgress) {
    if (!b || b.app !== 'Planner' || !b.data) throw new Error(t('badBackup'));
    const D = b.data; let done = 0, fail = 0; const errs = [];
    const put = async (path, doc) => { try { await Store.set(path, doc); done++; } catch (e) { fail++; errs.push(path + ': ' + errCode(e)); } if (onProgress) onProgress(done + fail); await sleep(25); };
    if (D.cfg && D.cfg.main) await put('cfg/main', D.cfg.main);
    if (D.hc && D.hc.main) await put('hc/main', D.hc.main);
    for (const id in (D.iv || {})) await put('iv/' + id, D.iv[id]);
    for (const id in (D.imp || {})) await put('imp/' + id, D.imp[id]);
    for (const d in (D.notes || {})) for (const id in D.notes[d]) await put('notes/' + d + '/n/' + id, D.notes[d][id]);
    for (const u in (D.log || {})) { const target = u.startsWith('legacy-') ? u : 'legacy-' + u; for (const day in D.log[u]) await put('log/' + target + '/d/' + day, D.log[u][day]); }
    let usersUpdated = 0, usersSkipped = 0;
    for (const id in (D.users || {})) {
      const u = D.users[id];
      if (S.users[id] && id !== S.me.uid) { try { await Store.update('users/' + id, { role: u.role || null, status: u.status || 'pending', username: u.username || '' }); usersUpdated++; } catch (e) { usersSkipped++; } }
      else usersSkipped++;
    }
    logAct('restore', t('restoreLog', { n: done, f: fail, by: b.by || '', at: b.exportedAt || '' }));
    return { done, fail, errs, usersUpdated, usersSkipped };
  }
  async function restoreGzipB64(b64, onProgress) {
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const txt = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    return restore(JSON.parse(txt), onProgress);
  }
  function restoreDialog(file) {
    file.text().then(txt => {
      let b; try { b = JSON.parse(txt); } catch (e) { toast(t('badBackup'), true); return; }
      if (!b || b.app !== 'Planner') { toast(t('badBackup'), true); return; }
      const s = summary(b);
      modal(t('restoreTitle'), html`<p>${t('restoreFrom', { at: b.exportedAt ? new Date(b.exportedAt).toLocaleString('en-GB') : '—', by: b.by || '—' })}</p>
        <ul class="ins"><li>${t('restoreDays', { n: s.iv })}</li><li>${t('restoreImp', { n: s.imp })}</li><li>${t('restoreNotes', { n: s.notes })}</li><li>${t('restoreLogs', { n: s.log })}</li><li>${t('restoreUsers', { n: s.users })}</li>${s.cfg ? html`<li>${t('restoreCfg')}</li>` : ''}${s.hc ? html`<li>${t('restoreHC')}</li>` : ''}</ul>
        <p class="note">${t('restoreNote')}</p><p id="rsProg" class="muted"></p>`, [{ label: t('cancel') }, { label: t('restoreGo'), cls: 'pri', onClick: async box => {
          const p = $('#rsProg', box), total = s.iv + s.imp + s.notes + s.log + (s.cfg ? 1 : 0) + (s.hc ? 1 : 0);
          $$('.acts button', box).forEach(x => { x.disabled = true; });
          try { const r = await restore(b, n => { p.textContent = t('restoring', { i: n, n: total }); }); toast(t('restoreDone', { n: r.done, f: r.fail }), !!r.fail); } catch (e) { toast(String(e.message || e), true); }
        } }]);
    });
  }
  window.Backup = { collect, summary, download, restore, restoreGzipB64, restoreDialog };
})();

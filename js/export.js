/* Planner — exports (Excel, PDF, Word, PNG) and sharing (WhatsApp, Outlook, Email, SMS) */
(function () {
  'use strict';
  const touch = () => matchMedia('(pointer: coarse)').matches;
  async function saveFile(filename, data) {
    const blob = data instanceof Blob ? data : new Blob([data]);
    // phones: hand the file to the share sheet (WhatsApp, Outlook, Files…); computers: normal download
    try {
      if (touch() && navigator.canShare && window.File) {
        const f = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
        if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: filename }); return true; }
      }
    } catch (e) { if (e && e.name === 'AbortError') return false; }
    try {
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 8000);
      toast(t('saved')); return true;
    } catch (e) { toast(t('saveFailed'), true); return false; }
  }
  const stamp = () => PC.todayLocal();
  const safeName = s => String(s).replace(/[^\w؀-ۿ .-]+/g, ' ').replace(/\s+/g, ' ').trim();

  /** sheets: [{name, aoa:[[...header],[...row]...]}] */
  async function exportXlsx(filename, sheets) {
    try {
      await loadScript('vendor/xlsx.full.min.js');
      const wb = XLSX.utils.book_new();
      sheets.forEach(s => {
        const ws = XLSX.utils.aoa_to_sheet(s.aoa);
        const w = (s.aoa[0] || []).map((_, i) => ({ wch: Math.min(40, Math.max(8, ...s.aoa.slice(0, 200).map(r => String(r[i] == null ? '' : r[i]).length + 2))) }));
        ws['!cols'] = w;
        XLSX.utils.book_append_sheet(wb, ws, String(s.name).slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
      });
      if (S.lang === 'ar') wb.Workbook = { Views: [{ RTL: true }] };
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      return saveFile(safeName(filename) + '.xlsx', new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } catch (e) { console.error(e); toast(t('exportFailed'), true); return false; }
  }
  /** table spec -> array of arrays (raw values) */
  function aoaFrom(cols, rows) { return [cols.map(c => c.label), ...rows.map(r => cols.map(c => { const v = c.x ? c.x(r) : r[c.k]; return (typeof v === 'number' && Number.isFinite(v)) ? Math.round(v * 100) / 100 : (v == null ? '' : v); }))]; }

  async function exportPdf(el, filename, landscape) {
    try {
      toast(t('preparing'));
      await Promise.all([loadScript('vendor/html2canvas.min.js'), loadScript('vendor/jspdf.umd.min.js')]);
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, windowWidth: Math.max(el.scrollWidth, 900) });
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: landscape ? 'l' : 'p', unit: 'mm', format: 'a4' });
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight(), m = 8, iw = pw - m * 2;
      const pxPerMm = canvas.width / iw, pageH = Math.floor((ph - m * 2) * pxPerMm);
      for (let y = 0, p = 0; y < canvas.height; y += pageH, p++) {
        const h = Math.min(pageH, canvas.height - y), c = document.createElement('canvas'); c.width = canvas.width; c.height = h;
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, h); ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (p) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', m, m, iw, h / pxPerMm);
      }
      return saveFile(safeName(filename) + '.pdf', pdf.output('blob'));
    } catch (e) { console.error(e); toast(t('exportFailed'), true); return false; }
  }

  function dataUrlBytes(u) { const b = atob(u.split(',')[1]); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function canvasPng(canvas) { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(canvas, 0, 0); return c.toDataURL('image/png'); }
  async function chartPng(id, filename) { const ch = charts.get(id); if (!ch) return; return saveFile(safeName(filename) + '.png', new Blob([dataUrlBytes(canvasPng(ch.canvas))], { type: 'image/png' })); }

  /** spec: {title, subtitle, blocks:[{h}|{p}|{list:[]}|{table:{head,rows}}|{img:canvasId}|{kpis:[[label,value,rag]]}]} */
  async function exportDocx(filename, spec) {
    try {
      await loadScript('vendor/docx.umd.js');
      const D = window.docx, rtl = S.lang === 'ar', align = rtl ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT;
      const run = (text, o) => new D.TextRun({ text: String(text == null ? '' : text), bold: o && o.bold, size: (o && o.size) || 21, color: o && o.color, font: 'Arial', rightToLeft: rtl });
      const P = (text, o) => new D.Paragraph({ bidirectional: rtl, alignment: align, spacing: { after: (o && o.after) != null ? o.after : 100 }, children: [run(text, o)] });
      const cell = (text, head, fill) => new D.TableCell({ shading: head ? { fill: 'F2F2F2' } : fill ? { fill } : undefined, margins: { top: 40, bottom: 40, left: 80, right: 80 }, children: [P(text, { bold: head, size: 18, after: 0 })] });
      const RAGF = { g: 'E5F4EA', y: 'FFF2CC', r: 'FDE6E7' };
      const children = [];
      try { const res = await fetch('img/logo.png'); const buf = new Uint8Array(await res.arrayBuffer()); children.push(new D.Paragraph({ alignment: align, children: [new D.ImageRun({ data: buf, transformation: { width: 130, height: 72 } })] })); } catch (e) { /* logo optional */ }
      children.push(P(spec.title, { bold: true, size: 32, color: 'CD1219', after: 60 }));
      if (spec.subtitle) children.push(P(spec.subtitle, { size: 19, color: '666666', after: 200 }));
      for (const b of spec.blocks) {
        if (b.h) children.push(P(b.h, { bold: true, size: 25, color: '18181B', after: 80 }));
        else if (b.p) children.push(P(b.p));
        else if (b.list) b.list.forEach(x => children.push(P('• ' + x)));
        else if (b.kpis) children.push(new D.Table({ visuallyRightToLeft: rtl, width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: [new D.TableRow({ tableHeader: true, children: [cell(t('kpi'), true), cell(t('value'), true), cell(t('status'), true)] }), ...b.kpis.map(k => new D.TableRow({ children: [cell(k[0]), cell(k[1]), cell(k[2] ? t('rag.' + k[2]) : '—', false, RAGF[k[2]])] }))] }), P('', { after: 120 }));
        else if (b.table) children.push(new D.Table({ visuallyRightToLeft: rtl, width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: [new D.TableRow({ tableHeader: true, children: b.table.head.map(h => cell(h, true)) }), ...b.table.rows.map(r => new D.TableRow({ children: r.map(c => cell(c)) }))] }), P('', { after: 120 }));
        else if (b.img) { const ch = charts.get(b.img); if (ch) { const u = canvasPng(ch.canvas), w = 620, h = Math.round(w * ch.canvas.height / ch.canvas.width); children.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [new D.ImageRun({ data: dataUrlBytes(u), transformation: { width: w, height: h } })] })); } }
      }
      children.push(P(t('generatedBy', { who: userLabel(S.me.uid), at: new Date().toLocaleString('en-GB') }), { size: 16, color: '888888' }));
      const doc = new D.Document({ creator: 'Planner', title: spec.title, sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }] });
      const blob = await D.Packer.toBlob(doc);
      return saveFile(safeName(filename) + '.docx', blob);
    } catch (e) { console.error(e); toast(t('exportFailed'), true); return false; }
  }

  /* ---------- share ---------- */
  function shareBox(subject, text) {
    const url = (S.cfg.appUrl && /^https:\/\//.test(S.cfg.appUrl) ? S.cfg.appUrl : '') || (window.PLANNER_CONFIG || {}).appUrl || '';
    const full = text + (url ? '\n\n' + t('openApp') + ': ' + url : '');
    const m = modal(t('share'), html`
      <label class="field"><span>${t('shareText')}</span><textarea id="shTxt" rows="11" dir="auto">${full}</textarea></label>
      <div class="tools mt">
        <a class="btn pri" id="shWa" target="_blank" rel="noopener">WhatsApp</a>
        <a class="btn" id="shOl" target="_blank" rel="noopener">Outlook</a>
        <a class="btn" id="shMail">${t('email')}</a>
        <a class="btn" id="shSms">SMS</a>
        <button class="btn" id="shCopy" type="button">${t('copy')}</button>
        ${navigator.share ? html`<button class="btn" id="shNat" type="button">${t('shareDevice')}</button>` : ''}
      </div>
      <p class="note">${t('shareNote')}</p>`, [{ label: t('close') }]);
    const box = m.el, ta = $('#shTxt', box);
    const upd = () => {
      const v = ta.value, e = encodeURIComponent;
      $('#shWa', box).href = 'https://wa.me/?text=' + e(v);
      $('#shOl', box).href = 'https://outlook.office.com/mail/deeplink/compose?subject=' + e(subject) + '&body=' + e(v);
      $('#shMail', box).href = 'mailto:?subject=' + e(subject) + '&body=' + e(v);
      $('#shSms', box).href = 'sms:?&body=' + e(v);
    };
    ta.addEventListener('input', upd); upd();
    $('#shCopy', box).onclick = async () => { try { await navigator.clipboard.writeText(ta.value); toast(t('copied')); } catch (e) { ta.select(); try { document.execCommand('copy'); toast(t('copied')); } catch (e2) { toast(t('copyFailed'), true); } } };
    const nat = $('#shNat', box); if (nat) nat.onclick = async () => { try { await navigator.share({ title: subject, text: ta.value }); } catch (e) { /* cancelled or blocked */ } };
  }

  /** standard export toolbar; handlers: {xlsx, pdf, docx, share} */
  function exportBar(id) {
    return html`<div class="tools noprint" data-exp="${id}">
      ${can('export') ? html`<button class="btn sm" data-x="xlsx" type="button">Excel</button><button class="btn sm" data-x="pdf" type="button">PDF</button><button class="btn sm" data-x="docx" type="button">Word</button>` : ''}
      <button class="btn sm" data-x="share" type="button">${t('share')}</button></div>`;
  }
  function bindExport(root, id, h) { const bar = $('[data-exp="' + id + '"]', root); if (!bar) return; bar.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b && h[b.dataset.x]) h[b.dataset.x](); }); }

  Object.assign(window, { saveFile, exportXlsx, exportPdf, exportDocx, chartPng, shareBox, exportBar, bindExport, aoaFrom, stamp, canvasPng, dataUrlBytes });
})();

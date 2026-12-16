/* ---------- Field ticket in the standard signature-page layout ----------
   One page layout (positions in points on a letter page) drives both the printed page and the PDF, so they match. */
const TK_COLS = [   // key, header lines, x, width, align
  ['q', ['QTY'], 36, 22, 'center'], ['item', ['ITEM NUMBER'], 60, 62, 'left'], ['desc', ['DESCRIPTION'], 124, 110, 'left'], ['po', ['PO #'], 236, 30, 'left'],
  ['min', ['MINIMUM', 'AMOUNT'], 266, 50, 'right'], ['add', ["ADD'L", 'AMOUNT'], 318, 46, 'right'], ['ss', ['START/ STOP'], 368, 52, 'center'],
  ['md', ['MIN', 'DAYS'], 422, 24, 'center'], ['ad', ["ADD'L", 'DAYS'], 448, 24, 'center'], ['sub', ['SUBTOTAL'], 474, 50, 'right'], ['tot', ['TOTAL'], 526, 50, 'right']];
const tkW = k => TK_COLS.find(c => c[0] === k)[3] - 2;
const tkMoney = n => n == null || !Number.isFinite(n) ? '' : (n < 0 ? '-$' : '$') + f2(Math.abs(n));
let tkCanvas = null;
function tkWrap(text, width, size, bold) {
  const s = String(text || '').trim(); if (!s) return [''];
  if (!tkCanvas) tkCanvas = document.createElement('canvas').getContext('2d');
  tkCanvas.font = `${bold ? 'bold ' : ''}${size * 1.3333}px Arial, Helvetica, sans-serif`;
  const W = width * 1.3333, out = [];
  for (const para of s.split(/\n/)) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const t = line ? line + ' ' + word : word;
      if (tkCanvas.measureText(t).width <= W || !line) { line = t; while (tkCanvas.measureText(line).width > W && line.length > 1) { let k = line.length - 1; while (k > 1 && tkCanvas.measureText(line.slice(0, k)).width > W) k--; out.push(line.slice(0, k)); line = line.slice(k); } }
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}
function tkModel(j) {
  migrateTicket(j.ft);
  const g = j.gi || {}, set = SETTINGS || {}, dist = (set.districts || []).find(d => PERMS.same(d.name, g.district)) || { name: g.district || '', lines: [] };
  const t = ticketCalc(j.ft), lines = (j.ft.lines || []).map((l, i) => ({ l, r: t.rows[i] })).filter(x => x.r || String(x.l.desc || '').trim());
  return {
    ticket: g.ticket || '', date: usDate(g.start), district: [dist.name, ...(dist.lines || [])].filter(Boolean),
    invoice: [g.customer, g.address, [g.cityState, g.zip].filter(Boolean).join(' '), g.customer ? 'United States' : ''].filter(Boolean),
    orderedBy: g.orderedBy || g.dayCo || '', sales: g.salesman || '',
    job: [['JOB TYPE', g.jobType], ['LEASE/OCGS', g.lease], ['WELL NAME', g.well], ['AFE/W.O./P.O.', g.afe || j.ft.req], ['COUNTY/PARISH', [g.county, g.state].filter(Boolean).join(', ')], ['RIG', g.rig], ['DISPATCHER', g.dispatcher], ['APPROVED BY', g.approvedBy]],
    rows: lines.map(({ l, r }) => ({ q: l.q, item: l.item, desc: tkWrap(l.desc, tkW('desc'), 7.5), po: l.po, min: tkMoney(num(l.min)), add: num(l.add) != null || r ? tkMoney(num(l.add) || 0) : '', start: usDate(l.start), stop: usDate(l.stop), md: r ? String(num(l.minDays) ?? 1) : '', ad: r ? String(num(l.addDays) || 0) : '', sub: r ? tkMoney(r.sub) : '', tot: r ? tkMoney(r.tot) : '', itemL: tkWrap(l.item, tkW('item'), 7.5), poL: tkWrap(l.po, tkW('po'), 7.5) })),
    company: coName(), totals: t, remit: (set.company && set.company.remit) || [], disclaimer: (set.company && set.company.disclaimer) || '',
    sign: j.ft.sign && j.ft.sign.img ? j.ft.sign : null,
    stamp: j.ft.stamp && j.ft.stamp.required ? { title: j.ft.stamp.title || g.customer || '', lines: (j.ft.stamp.lines || []).filter(x => String(x.k || '').trim() || String(x.v || '').trim()) } : null
  };
}
/* page layout -> list of pages, each a list of drawing ops in points */
function tkLayout(m) {
  const LH = 9.4, rowH = r => Math.max(r.desc.length, r.itemL.length, r.poL.length, 2) * LH + 9;
  const STAMP_H = m.stamp ? 30 + Math.max(1, m.stamp.lines.length) * 12 : 0;
  const pages = [], TOP1 = 314, TOPn = 178, BOTTOM = 690, TOTALS_H = Math.max(112 + Math.max(0, tkWrap(m.disclaimer, 176, 8).length - 3) * 10, STAMP_H ? 30 + STAMP_H : 0);
  let cur = [], y = TOP1, first = true;
  const pageList = [];
  for (const r of m.rows) { const h = rowH(r); if (y + h > BOTTOM && cur.length) { pageList.push({ rows: cur, first }); cur = []; first = false; y = TOPn; } cur.push(r); y += h; }
  if (y + TOTALS_H > BOTTOM && cur.length) { pageList.push({ rows: cur, first }); cur = []; first = false; y = TOPn; }
  pageList.push({ rows: cur, first, last: true });
  const N = pageList.length;
  pageList.forEach((p, pi) => {
    const ops = [], T = (x, y, s, o = {}) => ops.push({ t: 'text', x, y, s: String(s ?? ''), size: o.size || 9, bold: !!o.bold, align: o.align || 'left', color: o.color || '#000' });
    if (logoUrl()) { const f = logoFit(172, 60); ops.push({ t: 'img', x: 122 - f.w / 2, y: 28 + (60 - f.h) / 2, w: f.w, h: f.h }); }
    else tkWrap(m.company.toUpperCase(), 172, 13, 1).slice(0, 3).forEach((s, k) => T(122, 48 + k * 15, s, { size: 13, bold: 1, align: 'center' }));
    m.district.forEach((d, k) => T(122, 100 + k * 9.5, d, { size: 7.5, align: 'center' }));
    T(408, 52, 'SIGNATURE PAGE:' + m.ticket, { size: 10.5 }); T(478, 76, 'DATE:' + m.date, { size: 10.5 });
    let ty = TOPn - 22;
    if (p.first) {
      let yy = 186; T(36, yy, 'INVOICE TO:'); m.invoice.forEach(s => { yy += 10.5; T(36, yy, s); });
      yy += 21; T(36, yy, 'ORDERED BY: ' + m.orderedBy); yy += 21; T(36, yy, 'SALES PERSON: ' + m.sales);
      m.job.forEach(([l, v], k) => { T(318, 186 + k * 10.5, l + ':', { align: 'right' }); T(322, 186 + k * 10.5, v || '', { size: 9 }); });
      ty = TOP1 - 22;
    }
    TK_COLS.forEach(([k, hd, x, w, al]) => { const cx = al === 'right' ? x + w : al === 'center' ? x + w / 2 : x; hd.forEach((h, i) => T(cx, ty - (hd.length - 1 - i) * 7.5, h, { size: 6.3, bold: 1, align: al === 'left' ? 'left' : al })); });
    ops.push({ t: 'line', x1: 36, y1: ty + 5, x2: 576, y2: ty + 5, w: 1.4 });
    let ry = ty + 18;
    p.rows.forEach(r => {
      const c = k => TK_COLS.find(x => x[0] === k), at = (k, s, dy = 0) => { const [, , x, w, al] = c(k); T(al === 'right' ? x + w : al === 'center' ? x + w / 2 : x, ry + dy, s, { size: 7.5, align: al }); };
      at('q', r.q); r.itemL.forEach((s, i) => at('item', s, i * LH)); r.desc.forEach((s, i) => at('desc', s, i * LH)); r.poL.forEach((s, i) => at('po', s, i * LH));
      at('min', r.min); at('add', r.add); at('ss', r.start); at('ss', r.stop, LH); at('md', r.md); at('ad', r.ad); at('sub', r.sub); at('tot', r.tot);
      ry += rowH(r);
    });
    if (p.last) {
      const t = m.totals; let yy = Math.max(ry + 14, Math.min(540, BOTTOM - TOTALS_H + 6));
      T(36, yy, 'Discountable Charges: ' + tkMoney(t.discountable), { size: 8.5 });
      [['Subtotal', tkMoney(t.subtotal)], ['Total Discount', tkMoney(t.discount)], ['Tax', tkMoney(t.tax)]].forEach(([l, v], k) => { T(470, yy + k * 11, l, { size: 8.5, align: 'right' }); T(576, yy + k * 11, v, { size: 8.5, align: 'right' }); });
      T(470, yy + 44, 'AMOUNT DUE:', { size: 10, bold: 1, align: 'right' }); T(576, yy + 44, tkMoney(t.due), { size: 10, bold: 1, align: 'right' });
      tkWrap(m.disclaimer, 176, 8).forEach((s, k) => T(400, yy + 74 + k * 10, s, { size: 8 }));
      if (m.stamp) {   // the customer's stamp: their coding lines, filled in
        const sx = 36, sy = yy + 14, sw = 300;
        ops.push({ t: 'rect', x: sx, y: sy, w: sw, h: STAMP_H, lw: 1.6 }, { t: 'rect', x: sx + 3, y: sy + 3, w: sw - 6, h: STAMP_H - 6, lw: 0.5 });
        T(sx + sw / 2, sy + 16, tkWrap(String(m.stamp.title || 'CUSTOMER STAMP').toUpperCase(), sw - 20, 9, 1)[0] || '', { size: 9, bold: 1, align: 'center' });
        ops.push({ t: 'line', x1: sx + 10, y1: sy + 21, x2: sx + sw - 10, y2: sy + 21, w: 0.4 });
        m.stamp.lines.forEach((l, k) => { const ly = sy + 33 + k * 12; T(sx + 12, ly, (tkWrap(l.k || '', 118, 8, 1)[0] || '') + ':', { size: 8, bold: 1 }); T(sx + 136, ly, tkWrap(l.v || '', sw - 148, 8)[0] || '', { size: 8 }); ops.push({ t: 'line', x1: sx + 134, y1: ly + 2.5, x2: sx + sw - 12, y2: ly + 2.5, w: 0.3 }); });
      }
    }
    T(64, 706, 'SIGNATURE:', { size: 9, bold: 1 }); ops.push({ t: 'line', x1: 118, y1: 707, x2: 380, y2: 707, w: 0.6 });
    T(398, 706, 'DATE:', { size: 9, bold: 1 }); ops.push({ t: 'line', x1: 428, y1: 707, x2: 566, y2: 707, w: 0.6 });
    if (m.sign) {   // the customer's electronic signature on every page
      const r = m.sign.ratio || 3.5, h = Math.min(30, 220 / r), w = h * r;
      ops.push({ t: 'img', src: m.sign.img, x: 124, y: 704 - h, w, h });
      T(432, 703, usDate(m.sign.date) || '', { size: 9 });
      T(118, 716, `${m.sign.name ? m.sign.name + (m.sign.title ? ', ' + m.sign.title : '') + ' · ' : ''}signed electronically${m.sign.at ? ' ' + new Date(m.sign.at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}`, { size: 6.5 });
    }
    T(306, 735, 'Please Remit Payment To:', { size: 9, align: 'center' });
    m.remit.forEach((s, k) => T(306, 755 + k * 10.5, s, { size: 9, align: 'center' }));
    T(576, 778, `${pi + 1} of ${N}`, { size: 9, align: 'right' });
    pages.push(ops);
  });
  return pages;
}
function tkHtmlPages(m) {
  const pages = tkLayout(m), E = H;
  return pages.map(ops => `<section class="tkp">${ops.map(o => {
    if (o.t === 'img') return `<img src="${o.src || logoUrl()}" alt="${o.src ? 'Customer signature' : E(m.company || 'Company logo')}" style="position:absolute;left:${o.x}pt;top:${o.y}pt;width:${o.w}pt;height:${o.h}pt">`;
    if (o.t === 'rect') return `<div style="position:absolute;left:${o.x}pt;top:${o.y}pt;width:${o.w}pt;height:${o.h}pt;border:${o.lw}pt solid #000;box-sizing:border-box"></div>`;
    if (o.t === 'line') return `<div style="position:absolute;left:${o.x1}pt;top:${o.y1 - o.w / 2}pt;width:${o.x2 - o.x1}pt;height:0;border-top:${o.w}pt solid #000"></div>`;
    const top = o.y - o.size * 0.86, style = `position:absolute;top:${top}pt;font-size:${o.size}pt;line-height:1;white-space:pre;${o.bold ? 'font-weight:700;' : ''}`;
    if (o.align === 'right') return `<span style="${style}right:${612 - o.x}pt;text-align:right">${E(o.s)}</span>`;
    if (o.align === 'center') return `<span style="${style}left:${o.x - 150}pt;width:300pt;text-align:center">${E(o.s)}</span>`;
    return `<span style="${style}left:${o.x}pt">${E(o.s)}</span>`;
  }).join('')}</section>`).join('');
}
const TK_CSS = `.tkp{position:relative;width:612pt;height:792pt;margin:12pt auto;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.15);break-after:page}
@media print{.tkp{margin:0;box-shadow:none}.tkp:last-child{break-after:auto}}`;
function tkPdf(doc, m, firstPage) {
  const pages = tkLayout(m);
  pages.forEach((ops, i) => {
    if (!(firstPage && i === 0)) doc.addPage('letter', 'portrait');
    for (const o of ops) {
      if (o.t === 'img') { try { doc.addImage(o.src || logoUrl(), o.src ? 'PNG' : logoFmt(), o.x, o.y, o.w, o.h); } catch (e) { } }
      else if (o.t === 'rect') { doc.setLineWidth(o.lw); doc.setDrawColor(0); doc.rect(o.x, o.y, o.w, o.h); }
      else if (o.t === 'line') { doc.setLineWidth(o.w); doc.setDrawColor(0); doc.line(o.x1, o.y1, o.x2, o.y2); }
      else { doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size); doc.setTextColor(0); doc.text(pdfSafe(o.s), o.x, o.y, { align: o.align }); }
    }
  });
}
const pdfSafe = s => String(s ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[^\x00-\xFF]/g, '?');

/* the ticket form in the app */
V.ft = () => {
  migrateTicket(J.ft);
  const g = J.gi;
  outs = () => { const t = ticketCalc(J.ft), o = {}; t.rows.forEach((r, i) => { o[`ft.lines.${i}.sub`] = r ? money(r.sub) : ''; o[`ft.lines.${i}.tot`] = r ? money(r.tot) : ''; });
    Object.assign(o, { t_sub: money(t.subtotal), t_disc: money(t.discount), t_tax: money(t.tax), t_due: money(t.due), t_dsc: money(t.discountable), t_gross: money(t.gross), t_taxable: money(t.taxable), t_n: String(t.count) }); return o; };
  const cols = [{ k: 'q', l: 'Qty', t: 'num', w: '3.2em' }, { k: 'item', l: 'Item #', w: '5.5em' }, { k: 'desc', l: 'Description', w: '13em', wide: 1 }, { k: 'uom', l: 'UOM', w: '4.5em' }, { k: 'po', l: 'PO #', w: '4em' },
    { k: 'min', l: 'Minimum amount', t: 'num', w: '5.2em' }, { k: 'add', l: "Add'l amount", t: 'num', w: '5.2em' }, { k: 'start', l: 'Start', t: 'date', w: '8.4em' }, { k: 'stop', l: 'Stop', t: 'date', w: '8.4em' },
    { k: 'minDays', l: 'Min days', t: 'num', w: '2.8em' }, { k: 'addDays', l: "Add'l days", t: 'num', w: '2.8em' }, { k: 'd', l: 'Disc %', t: 'num', w: '2.8em' }, { k: 'tax', l: 'Tax', t: 'chk', w: '2.4em' },
    { k: 'sub', l: 'Subtotal', calc: 1, w: '5.8em' }, { k: 'tot', l: 'Total', calc: 1, w: '5.8em' }];
  return `${J.sample ? sampleBanner() : ''}<div class="head"><div><h1>Field ticket ${H(g.ticket || '')}</h1><p>Invoice to ${H(g.customer || '—')} · ${H([g.lease, g.well].filter(Boolean).join(' ') || '—')} · ${H(g.jobType || '')}</p></div>
   <div class="tiles"><div class="tile"><span>Subtotal</span><b data-o="t_sub"></b></div><div class="tile"><span>Tax</span><b data-o="t_tax"></b></div><div class="tile k"><span>Amount due</span><b data-o="t_due"></b></div></div></div>
  <div class="panel"><div class="row">${fld('Ticket / signature page #', 'gi.ticket')}${fld('Date', 'gi.start', 'date')}${fld('Ordered by', 'gi.orderedBy', 'text', { ph: g.dayCo || '' })}${fld('Sales person', 'gi.salesman')}</div>
   <div class="row" style="margin-top:8px">${fld('Dispatcher', 'gi.dispatcher')}${fld('Approved by', 'gi.approvedBy')}${fld('AFE / W.O. / P.O.', 'gi.afe')}${fld('Tax rate %', 'ft.taxRate', 'num', { ph: '8.25' })}</div>
   <p class="small muted" style="margin:8px 0 0">Subtotal = qty × (minimum amount × min days + add'l amount × add'l days). Total = subtotal less the line discount. Tax applies to lines ticked Tax.</p></div>
  <div class="tkgrid">${grid('ft.lines', cols, { add: 'Add ticket line' })}</div>
  <div class="cols2" style="margin-top:14px;align-items:start">
   <div class="row">${J.mods.daily ? `<button type="button" class="btn sm" data-act="importcosts">Copy daily cost lines onto the ticket</button> <button type="button" class="btn sm ghost keep" data-act="costcheck">Check totals against daily costs</button>` : ''}<span class="small muted">The printed ticket, PDF and Excel use the same signature-page layout.</span></div>
   <div class="stat"><div><span>Discountable charges</span><b data-o="t_dsc"></b></div><div><span>Subtotal</span><b data-o="t_sub"></b></div><div><span>Total discount</span><b data-o="t_disc"></b></div><div><span>Taxable</span><b data-o="t_taxable"></b></div><div><span>Tax</span><b data-o="t_tax"></b></div><div><span>Amount due</span><b data-o="t_due"></b></div></div>
  </div>${signoffSection()}`;
};

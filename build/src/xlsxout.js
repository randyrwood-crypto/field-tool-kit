/* ---------- Save as Excel workbook (ExcelJS): live formulas so manual edits recalculate ---------- */
async function buildXlsx(j) {
  if (!window.ExcelJS) await loadScript('lib/exceljs.min.js');
  await prepToolImages(j);
  const XL = window.ExcelJS, wb = new XL.Workbook();
  wb.creator = coName() || 'Field Tool Kit'; wb.company = coName(); wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };
  const g = j.gi, BLK = 'FF0B0B0B', YEL = 'FFF3E700', INP = 'FFFFF6CC', LAB = 'FFF2F2F2', GRID = 'FFD0D0D0';
  const F = (o = {}) => ({ name: 'Arial', size: 10, ...o });
  const solid = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const bord = { top: { style: 'thin', color: { argb: GRID } }, left: { style: 'thin', color: { argb: GRID } }, bottom: { style: 'thin', color: { argb: GRID } }, right: { style: 'thin', color: { argb: GRID } } };
  const L = n => { let s = ''; n++; while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };   /* 0 -> A */
  const N = v => { const x = num(v); return x == null ? null : x; };
  const D = iso => { if (!iso) return null; const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const logo = logoUrl() ? wb.addImage({ base64: logoUrl(), extension: logoFmt() === 'JPEG' ? 'jpeg' : 'png' }) : null;
  const putLogo = (ws, tl, w, h, cell) => { if (logo != null) { const f = logoFit(w, h); ws.addImage(logo, { tl, ext: { width: f.w, height: f.h } }); } else if (coName()) { const c = ws.getCell(cell); c.value = coName().toUpperCase(); c.font = F({ bold: true, size: 12 }); } };
  const toolImg = {}; const timg = id => { if (!IMGC[id]) return null; if (!toolImg[id]) toolImg[id] = wb.addImage({ base64: IMGC[id], extension: 'png' }); return toolImg[id]; };
  const used = new Set(); const sname = s => { let b = s.replace(/[\[\]:*?\/\\]/g, '-').slice(0, 31), n = b, k = 2; while (used.has(n.toLowerCase())) n = b.slice(0, 28) + ' ' + k++; used.add(n.toLowerCase()); return n; };
  const sheet = (name, tab, widths, land) => {
    const ws = wb.addWorksheet(sname(name), { properties: { tabColor: { argb: tab }, defaultRowHeight: 16 }, views: [{ showGridLines: false }],
      pageSetup: { paperSize: 1, orientation: land ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } } });
    ws.columns = widths.map(w => ({ width: w }));
    ws.headerFooter.oddFooter = '&8' + (coName() ? coName().replace(/&/g, '&&') + ' · ' : '') + '&A · Page &P of &N';
    return ws;
  };
  const head = (ws, title, sub, cols) => {
    ws.getRow(1).height = 8; for (let r = 2; r <= 4; r++) ws.getRow(r).height = 17;
    putLogo(ws, { col: 0.1, row: 1.05 }, 150, 52, 'A2');
    const t = ws.getCell(2, 4); t.value = title; t.font = F({ size: 18, bold: true });
    const s = ws.getCell(4, 4); s.value = sub || ''; s.font = F({ size: 9, color: { argb: 'FF555555' } });
    for (let c = 1; c <= cols; c++) ws.getCell(5, c).fill = solid(YEL);
    ws.getRow(5).height = 5;
    return 7;
  };
  const sec = (ws, r, text, cols) => { for (let c = 1; c <= cols; c++) ws.getCell(r, c).fill = solid(BLK); const c = ws.getCell(r, 1); c.value = text; c.font = F({ bold: true, color: { argb: YEL } }); ws.getRow(r).height = 18; return r + 1; };
  const lab = (c, v) => { c.value = v; c.font = F({ bold: true, size: 9 }); c.fill = solid(LAB); c.border = bord; c.alignment = { vertical: 'middle', wrapText: true }; };
  const inp = (c, v, fmt) => { c.value = v === '' || v == null ? null : v; c.font = F(); c.fill = solid(INP); c.border = bord; c.alignment = { vertical: 'middle', wrapText: typeof v === 'string' }; if (fmt) c.numFmt = fmt; };
  const fx = (c, formula, result, fmt, strong) => { c.value = { formula, result: result == null || result === '' ? undefined : result }; c.font = F({ bold: !!strong }); c.border = bord; c.alignment = { vertical: 'middle' }; if (fmt) c.numFmt = fmt; };
  const thead = (ws, r, heads) => { heads.forEach((h, i) => { const c = ws.getCell(r, i + 1); c.value = h; c.font = F({ bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }); c.fill = solid(BLK); c.alignment = { vertical: 'bottom', wrapText: true }; c.border = bord; }); ws.getRow(r).height = 30; return r + 1; };
  const MONEY = '"$"#,##0.00', FT = '#,##0.00', PCT = '0.0%', DATE = 'm/d/yyyy';

  /* General Info — other sheets read their headers from here, so edits flow through */
  const GI = {};
  {
    const ws = sheet('General Info', YEL, [26, 34, 3, 26, 34]);
    let r = head(ws, 'General information', jobName(j) + (g.ticket ? ' · Ticket ' + g.ticket : ''), 5);
    sec(ws, r, 'CUSTOMER & WELL', 2); ws.getCell(r, 4).value = 'JOB & CREW'; for (let c = 4; c <= 5; c++) ws.getCell(r, c).fill = solid(BLK); ws.getCell(r, 4).font = F({ bold: true, color: { argb: YEL } }); r++;
    let rl = r, rr = r;
    GI_L.forEach(x => { if (typeof x === 'string') { const c = ws.getCell(rl, 1); c.value = x.slice(1).toUpperCase(); c.font = F({ bold: true, size: 9 }); c.border = { bottom: { style: 'medium', color: { argb: YEL } } }; rl++; return; } lab(ws.getCell(rl, 1), x[1]); inp(ws.getCell(rl, 2), g[x[0]] || ''); GI[x[0]] = `'General Info'!$B$${rl}`; rl++; });
    GI_R.forEach(x => { lab(ws.getCell(rr, 4), x[1]); inp(ws.getCell(rr, 5), x[2] === 'date' ? D(g[x[0]]) : (g[x[0]] || ''), x[2] === 'date' ? DATE : null); GI[x[0]] = `'General Info'!$E$${rr}`; rr++; });
    const nr = Math.max(rl, rr) + 1; const c = ws.getCell(nr, 1); c.value = 'Yellow cells are inputs. Report headers on the other sheets read from this page.'; c.font = F({ size: 9, italic: true, color: { argb: 'FF555555' } });
  }
  const ref = (k, txt) => ({ formula: `IF(${GI[k]}="","",${GI[k]})`, result: g[k] || txt || '' });
  const jobHead = (ws, r, cols) => {
    const pairs = [['Customer', 'customer'], ['Ticket #', 'ticket'], ['Lease', 'lease'], ['Well #', 'well'], ['Rig', 'rig'], ['AFE / PO', 'afe'], ['Company man', 'dayCo'], ['Supervisor', 'daySup']];
    for (let p = 0; p < pairs.length; p += 2) { const half = Math.max(2, Math.floor(cols / 2));
      [0, 1].forEach(s => { const [l, k] = pairs[p + s], c0 = 1 + s * half; lab(ws.getCell(r, c0), l); const c = ws.getCell(r, c0 + 1); c.value = ref(k); c.font = F(); c.border = bord; if (half > 2) ws.mergeCells(r, c0 + 1, r, c0 + half - 1); });
      r++; }
    return r + 1;
  };

  /* Dispatch log: header fields shared with job setup are formulas pointing at General Info */
  if (j.mods.dl && j.dl) {
    const d = j.dl, pipe = (j.tally && j.tally.pipe) || {}, w = ((j.bha || [])[0] || {}).well || {};
    const ws = sheet('Dispatch Log', 'FFF3E700', [6, 14, 40, 7, 7, 6, 7, 8, 8, 6, 6, 6, 12, 7], true);
    let r = head(ws, 'Dispatch log sheet / product removal record — fishing & thru-tubing', jobName(j), 14);
    const dtv = v => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : null; };
    const items = [['Date & time of call', { v: dtv(d.callAt), fmt: 'm/d/yyyy h:mm AM/PM' }], ['Customer name', { k: 'customer' }], ['Lease & well #', { formula: `TRIM(${GI.lease}&" "&${GI.well})`, result: [g.lease, g.well].filter(Boolean).join(' ') }],
      ['County / parish', { k: 'county' }], ['State', { k: 'state' }], ['Start date', { k: 'start', fmt: DATE }], ['Customer rep', { k: 'dayCo' }], ['Customer PO / AFE / network #', { k: 'afe' }], ['Field', { k: 'field' }],
      ['Rig', { k: 'rig' }], ['DT number', { k: 'ticket' }], ['Customer rep phone', { k: 'coPhone' }], ['Trucking company', { k: 'shipVia' }], ['Ship date / time', { v: dtv(d.shipAt), fmt: 'm/d/yyyy h:mm AM/PM' }], ['Comments', { v: d.comments }],
      ['Directions / coordinates', { v: d.directions }], ['CSG / OH size & wt', { k: 'hole' }], ['TBG size & wt', { v: d.tbg || [pipe.tbgOd && pipe.tbgOd + '"', pipe.tbgWt && pipe.tbgWt + '#', pipe.tbgThread].filter(Boolean).join(' ') }],
      ['Workstring size, wt, connection', { k: 'workString' }], ['Drill collar size', { k: 'collars' }], ['Washpipe size & wt', { v: d.washpipe }], ['CSG drift ID', { v: d.drift || w.csgId || pipe.csgId }], ['TBG upset OD', { v: d.upset }],
      ['TBG collar / tool jt OD', { v: d.collarOd }], ['Inspection #1 (warehouse)', { v: d.insp1 }], ['Inspection #2 (ops coord / mgr)', { v: d.insp2 }], ['Inspection #3 (FTS running job)', { v: d.insp3 || g.daySup }]];
    const spans = [[1, 2, 3, 4], [5, 7, 8, 9], [10, 12, 13, 14]];
    for (let i = 0; i < items.length; i += 3) {
      items.slice(i, i + 3).forEach(([l, o], s) => { const [a0, a1, b0, b1] = spans[s]; lab(ws.getCell(r, a0), l); if (a1 > a0) ws.mergeCells(r, a0, r, a1);
        const c = ws.getCell(r, b0);
        if (o.k && GI[o.k]) { c.value = { formula: `IF(${GI[o.k]}="","",${GI[o.k]})`, result: o.fmt === DATE ? D(g[o.k]) || '' : g[o.k] || '' }; c.font = F(); c.border = bord; if (o.fmt) c.numFmt = o.fmt; }
        else if (o.formula) { c.value = { formula: o.formula, result: o.result }; c.font = F(); c.border = bord; }
        else inp(c, o.v == null ? '' : o.v, o.fmt);
        if (b1 > b0) ws.mergeCells(r, b0, r, b1); });
      ws.getRow(r).height = 22; r++;
    }
    r++;
    const t0 = r + 2, rows = (d.tools || []).filter(t => ['q', 'sn', 'desc', 'id', 'od', 'len'].some(k => String(t[k] ?? '').trim())), nRows = Math.max(rows.length + 10, 18), t1 = t0 + nRows - 1;
    lab(ws.getCell(r, 1), 'Min. restriction BHA must pass through — MIN ID'); ws.mergeCells(r, 1, r, 3);
    const mi = ws.getCell(r, 4); if (num(d.minId) != null) inp(mi, num(d.minId)); else fx(mi, `IF(COUNT(D${t0}:D${t1})=0,"",MIN(D${t0}:D${t1}))`, dlSizes(rows).minId, '0.000', true);
    lab(ws.getCell(r, 6), 'Maximum fishable OD — MAX OD'); ws.mergeCells(r, 6, r, 9);
    const mo = ws.getCell(r, 10); if (num(d.maxOd) != null) inp(mo, num(d.maxOd)); else fx(mo, `IF(COUNT(E${t0}:E${t1},G${t0}:G${t1})=0,"",MAX(E${t0}:E${t1},G${t0}:G${t1}))`, dlSizes(rows).maxOd, '0.000', true);
    r += 1;
    r = thead(ws, r, ['Qty', 'Serial number', 'Description', 'ID', 'OD', 'GR', 'FN OD', 'FN length', 'Length', 'Insp 1st', 'Insp 2nd', 'Insp 3rd', 'Checked back in', 'Used?']);
    rows.concat(Array(nRows - rows.length).fill({})).forEach(t => {
      const nv = v => num(v) != null ? num(v) : (v || '');
      [nv(t.q), t.sn || '', t.desc || '', nv(t.id), nv(t.od), t.gr || '', nv(t.fnOd), nv(t.fnLen), nv(t.len), t.i1 || '', t.i2 || '', t.i3 || ''].forEach((v, k) => inp(ws.getCell(r, k + 1), v));
      inp(ws.getCell(r, 13), D(t.back), DATE); inp(ws.getCell(r, 14), t.used || ''); r++; });
    r++; lab(ws.getCell(r, 1), 'Signature'); ws.mergeCells(r, 1, r, 2); inp(ws.getCell(r, 3), d.signName || ''); lab(ws.getCell(r, 4), 'Date'); ws.mergeCells(r, 4, r, 5); inp(ws.getCell(r, 6), D(d.signDate), DATE); ws.mergeCells(r, 6, r, 8);
  }
  /* Daily reports: one sheet per day; previous total links to the day before */
  if (j.mods.daily) {
    let prevRef = null; const tot = dailyTotals(j.daily);
    j.daily.days.forEach((d, i) => {
      const det = j.daily.detail, ws = sheet('Day ' + (i + 1), BLK, det ? [9, 10, 10, 10, 10, 10, 8, 52] : [9, 30, 12, 12, 10, 14, 4, 30]);
      let r = head(ws, 'Daily job report - day ' + (i + 1), usDate(d.date), 8);
      r = jobHead(ws, r, 8);
      lab(ws.getCell(r, 1), 'Date'); inp(ws.getCell(r, 2), D(d.date), DATE); lab(ws.getCell(r, 4), 'Report by'); inp(ws.getCell(r, 5), d.by || g.daySup || ''); r += 2;
      r = sec(ws, r, 'JOB ACTIVITY', 8);
      const acts = sortActs(d.acts).acts.filter(a => a.txt || a.t).concat(Array(5).fill({}));
      if (det) { r = thead(ws, r, ['Time', 'Circ psi', 'WH psi', 'Pump bpm', 'Return bpm', 'N2 scfm', 'WOB', 'Operations & remarks']); acts.forEach(a => { [a.t, N(a.cp), N(a.wp), N(a.pr), N(a.rr), N(a.n2), N(a.wob), a.txt].forEach((v, k) => inp(ws.getCell(r, k + 1), v ?? '')); r++; }); }
      else { r = thead(ws, r, ['Time', 'Job activity']); ws.mergeCells(r - 1, 2, r - 1, 8); acts.forEach(a => { inp(ws.getCell(r, 1), a.t || ''); inp(ws.getCell(r, 2), a.txt || ''); ws.mergeCells(r, 2, r, 8); r++; }); }
      r = sec(ws, r + 1, 'DAILY COST ESTIMATE', 8);
      r = thead(ws, r, ['Serial #', 'Tool description', 'Qty', 'Price ea.', 'Disc.', 'Total']);
      const c0 = r, costs = (d.costs || []).filter(c => c.desc || num(c.q) != null).concat(Array(5).fill({}));
      costs.forEach(c => { inp(ws.getCell(r, 1), c.sn || ''); inp(ws.getCell(r, 2), c.desc || ''); inp(ws.getCell(r, 3), N(c.q)); inp(ws.getCell(r, 4), N(c.p), MONEY); inp(ws.getCell(r, 5), num(c.d) != null ? num(c.d) / 100 : null, PCT);
        fx(ws.getCell(r, 6), `IF(N(C${r})>0,C${r}*D${r}*(1-N(E${r})),"")`, lineAmt(c), MONEY); r++; });
      const tr = r; lab(ws.getCell(r, 5), "Today's estimated cost"); fx(ws.getCell(r, 6), `SUM(F${c0}:F${r - 1})`, tot[i].today, MONEY, 1); r++;
      lab(ws.getCell(r, 5), 'Previous totaled estimate'); if (prevRef) fx(ws.getCell(r, 6), prevRef, tot[i].prev, MONEY); else inp(ws.getCell(r, 6), N(j.daily.start) || 0, MONEY); r++;
      lab(ws.getCell(r, 5), 'Total accumulated estimate'); fx(ws.getCell(r, 6), `F${tr}+F${tr + 1}`, tot[i].acc, MONEY, 1); ws.getCell(r, 6).fill = solid(BLK); ws.getCell(r, 6).font = F({ bold: true, color: { argb: YEL } });
      prevRef = `'${ws.name}'!F${r}`;
    });
  }

  /* Field ticket - standard signature-page layout, live formulas */
  if (j.mods.ft) {
    migrateTicket(j.ft);
    const m = tkModel(j), t = ticketCalc(j.ft), W = [6, 12, 34, 9, 11, 11, 10.5, 10.5, 6, 6, 7, 5, 12, 12];
    const ws = sheet('Field Ticket', 'FFBF9B00', W);
    ws.pageSetup.printTitlesRow = '12:12';
    putLogo(ws, { col: 0.1, row: 0.2 }, 190, 66, 'A2');
    m.district.forEach((d, k) => { const c = ws.getCell(5 + k, 1); c.value = d; c.font = F({ size: 8 }); });
    const sp = ws.getCell(1, 11); sp.value = 'SIGNATURE PAGE: ' + (m.ticket || ''); sp.font = F({ size: 11, bold: true });
    const dt = ws.getCell(2, 11); dt.value = 'DATE: ' + (m.date || ''); dt.font = F({ size: 11 });
    let r = 5;
    const iv = ws.getCell(r, 3); iv.value = 'INVOICE TO:'; iv.font = F({ bold: true, size: 9 });
    m.invoice.forEach((x, k) => { const c = ws.getCell(r + 1 + k, 3); c.value = x; c.font = F({ size: 9 }); });
    const ob = ws.getCell(r + 5, 3); ob.value = 'ORDERED BY: ' + m.orderedBy; ob.font = F({ size: 9 });
    const sl = ws.getCell(r + 6, 3); sl.value = 'SALES PERSON: ' + m.sales; sl.font = F({ size: 9 });
    m.job.forEach(([l, v], k) => { const a = ws.getCell(r - 1 + k, 7); a.value = l + ':'; a.font = F({ size: 9, bold: true }); a.alignment = { horizontal: 'right' }; const c = ws.getCell(r - 1 + k, 8); c.value = v || ''; c.font = F({ size: 9 }); });
    r = 12;
    thead(ws, r, ['QTY', 'ITEM NUMBER', 'DESCRIPTION', 'PO #', 'MINIMUM AMOUNT', "ADD'L AMOUNT", 'START', 'STOP', 'MIN DAYS', "ADD'L DAYS", 'DISC. %', 'TAX (Y)', 'SUBTOTAL', 'TOTAL']);
    r++;
    const s0 = r, lines = (j.ft.lines || []).filter(l => tktLine(l) || String(l.desc || '').trim()).concat(Array(8).fill({}));
    lines.forEach(l => {
      const tl = tktLine(l) || {};
      inp(ws.getCell(r, 1), N(l.q)); inp(ws.getCell(r, 2), l.item || ''); inp(ws.getCell(r, 3), l.desc || ''); inp(ws.getCell(r, 4), l.po || '');
      inp(ws.getCell(r, 5), N(l.min), MONEY); inp(ws.getCell(r, 6), N(l.add), MONEY); inp(ws.getCell(r, 7), D(l.start), DATE); inp(ws.getCell(r, 8), D(l.stop), DATE);
      inp(ws.getCell(r, 9), l.q != null && l.q !== '' ? N(l.minDays ?? 1) ?? 1 : null); inp(ws.getCell(r, 10), l.q != null && l.q !== '' ? N(l.addDays) ?? 0 : null);
      inp(ws.getCell(r, 11), num(l.d) ? num(l.d) / 100 : null, PCT); inp(ws.getCell(r, 12), l.tax ? 'Y' : (tl.sub != null ? 'N' : ''));
      fx(ws.getCell(r, 13), `IF(AND(N(A${r})>0,ISNUMBER(E${r})),ROUND(A${r}*(E${r}*IF(ISNUMBER(I${r}),I${r},1)+N(F${r})*N(J${r})),2),"")`, tl.sub, MONEY);
      fx(ws.getCell(r, 14), `IF(M${r}="","",ROUND(M${r}*(1-N(K${r})),2))`, tl.tot, MONEY);
      ws.getRow(r).alignment = { vertical: 'top', wrapText: true }; r++;
    });
    const e = r - 1, M_ = `M${s0}:M${e}`, N_ = `N${s0}:N${e}`;
    r++;
    const tot = (label, f, v, k, strong) => { const a = ws.getCell(r, 10); a.value = label; a.font = F({ bold: !!strong, size: strong ? 11 : 9 }); a.alignment = { horizontal: 'right' }; ws.mergeCells(r, 10, r, 12); fx(ws.getCell(r, 14), f, v, MONEY, strong); if (strong) { ws.getCell(r, 14).fill = solid(BLK); ws.getCell(r, 14).font = F({ bold: true, color: { argb: YEL } }); } r++; return r - 1; };
    const dc = ws.getCell(r, 1); dc.value = 'Discountable Charges:'; dc.font = F({ size: 9 }); ws.mergeCells(r, 1, r, 2); fx(ws.getCell(r, 3), `SUMIF(K${s0}:K${e},">0",${M_})`, t.discountable, MONEY); ws.getCell(r, 3).alignment = { horizontal: 'left' };
    const rs = tot('Subtotal', `SUM(${N_})`, t.subtotal);
    tot('Total Discount', `ROUND(SUM(${M_})-SUM(${N_}),2)`, t.discount);
    const rr = ws.getCell(r, 7); rr.value = 'Tax rate'; rr.font = F({ size: 9, bold: true }); rr.alignment = { horizontal: 'right' }; inp(ws.getCell(r, 8), t.rate ? t.rate / 100 : null, '0.00%'); const rateRef = `H${r}`;
    const rx = tot('Tax', `ROUND(SUMIF(L${s0}:L${e},"Y",${N_})*N(${rateRef}),2)`, t.tax);
    tot('AMOUNT DUE:', `N${rs}+N${rx}`, t.due, 0, 1);
    r++;
    const note = ws.getCell(r, 9); note.value = m.disclaimer; note.font = F({ size: 8 }); note.alignment = { wrapText: true, vertical: 'top' }; ws.mergeCells(r, 9, r + 2, 14); ws.getRow(r).height = 22;
    r += 4; const sg = ws.getCell(r, 2); sg.value = 'SIGNATURE: ______________________________________          DATE: ____________________'; sg.font = F({ bold: true, size: 9 });
    r += 2; const pr = ws.getCell(r, 3); pr.value = 'Please Remit Payment To:'; pr.font = F({ size: 9 });
    m.remit.forEach((x, k) => { const c = ws.getCell(r + 1 + k, 3); c.value = x; c.font = F({ size: 9 }); });
    const tip = ws.getCell(r + 4, 1); tip.value = 'Edit the yellow cells; subtotal, total, tax and amount due recalculate. Tax (Y) marks a taxable line.'; tip.font = F({ size: 8, italic: true, color: { argb: 'FF777777' } });
  }

  /* Milling logs */
  const mill = (rows, isCt) => {
    const cols = isCt ? [['#', 'n'], ['Tag time', 'time'], ['Plug set depth (ft)', 'set', 1], ['Plug tag depth (ft)', 'tag', 1], ['Difference', null], ['Drill time (min)', 'dt', 1], ['Plug / seat description', 'desc'], ['Circ psi', 'cp', 1], ['Run-in wt (lb)', 'ri', 1], ['Pick-up wt (lb)', 'pu', 1], ['WH psi', 'wp', 1], ['Pump bpm', 'pr', 1], ['Return bpm', 'rr', 1], ['N2 scfm', 'n2', 1], ['WOB', 'wob', 1], ['Stalls', 'stalls', 1], ['Sweep (bbl)', 'sweep', 1], ['Comments', 'cm']]
      : [['#', 'n'], ['Tag time', 'time'], ['Tag depth (ft)', 'tag', 1], ['Drill time (min)', 'dt', 1], ['Actual set depth (ft)', 'set', 1], ['Depth difference', null], ['Free swivel torque', 'trq', 1], ['Circ psi', 'cp', 1], ['WH psi', 'wp', 1], ['Pump bpm', 'pr', 1], ['Return bpm', 'rr', 1], ['N2 scfm', 'n2', 1], ['WOB', 'wob', 1], ['Run-in wt (lb)', 'ri', 1], ['Pick-up wt (lb)', 'pu', 1], ['RPM', 'rpm', 1], ['Tag joint #', 'jt', 1], ['Comments', 'cm']];
    const ws = sheet(isCt ? 'CT Milling' : 'Plug Milling', BLK, cols.map((c, k) => k === cols.length - 1 ? 30 : c[0].length > 12 ? 11 : 9), true);
    let r = head(ws, isCt ? 'CT milling log' : 'Plug milling log', jobName(j), cols.length);
    r = jobHead(ws, r, 10);
    const col = k => L(cols.findIndex(c => c[1] === k)), dif = L(cols.findIndex(c => c[1] === null));
    const statsRow = r; r += 4;   /* stats block filled after the table so ranges are known */
    r = thead(ws, r, cols.map(c => c[0]));
    const t0 = r, data = rows.filter(x => num(x.tag) != null || num(x.dt) != null || x.n).concat(Array(40).fill({}));
    data.forEach(x => { cols.forEach((c, k) => { const cell = ws.getCell(r, k + 1); if (c[1] === null) fx(cell, `IF(OR(${col('set')}${r}="",${col('tag')}${r}=""),"",${col('set')}${r}-${col('tag')}${r})`, num(x.set) != null && num(x.tag) != null ? num(x.set) - num(x.tag) : null, '0.0'); else inp(cell, c[2] ? N(x[c[1]]) : (x[c[1]] || '')); }); r++; });
    const t1 = r - 1, R = k => `${col(k)}${t0}:${col(k)}${t1}`, s = isCt ? ctStats(rows) : plugStats(rows);
    const st = [['Min mill time (min)', `IF(COUNT(${R('dt')})=0,"",MIN(${R('dt')}))`, s.minDt], ['Max mill time (min)', `IF(COUNT(${R('dt')})=0,"",MAX(${R('dt')}))`, s.maxDt], ['Avg mill time (min)', `IFERROR(AVERAGE(${R('dt')}),"")`, s.avgDt],
      ['Avg depth difference (ft)', `IFERROR(AVERAGE(${dif}${t0}:${dif}${t1}),"")`, s.avgOff], ['Min WOB', `IF(COUNT(${R('wob')})=0,"",MIN(${R('wob')}))`, s.minWob], ['Max WOB', `IF(COUNT(${R('wob')})=0,"",MAX(${R('wob')}))`, s.maxWob],
      ['Avg WOB', `IFERROR(AVERAGE(${R('wob')}),"")`, s.avgWob], ['Avg run-in wt', `IFERROR(AVERAGE(${R('ri')}),"")`, s.avgRi], ['Avg pick-up wt', `IFERROR(AVERAGE(${R('pu')}),"")`, s.avgPu]]
      .concat(isCt ? [['Total stalls', `SUM(${R('stalls')})`, s.totStalls]] : [['Avg RPM', `IFERROR(AVERAGE(${R('rpm')}),"")`, s.avgRpm], ['Avg free swivel torque', `IFERROR(AVERAGE(${R('trq')}),"")`, s.avgTrq]]);
    st.forEach((x, k) => { const rr = statsRow + Math.floor(k / 4), cc = 1 + (k % 4) * 4; lab(ws.getCell(rr, cc), x[0]); ws.mergeCells(rr, cc, rr, cc + 1); fx(ws.getCell(rr, cc + 2), x[1], x[2], '#,##0.0', 1); });
  };
  if (j.mods.plugs) mill(j.plugs, false);
  if (j.mods.ct) mill(j.ct, true);

  /* Tubing tally */
  if (j.mods.tally) {
    const t = j.tally, p = t.pipe || {}, c = tallyCalc(t), ws = sheet('Tubing Tally', 'FF595959', [7, 12, 10, 10, 14, 18, 34]);
    let r = head(ws, 'Tubing tally', jobName(j), 7); r = jobHead(ws, r, 7);
    r = sec(ws, r, 'PIPE & HOLE', 7);
    const P = {}; const pin = (l, k, v, rr, cc) => { lab(ws.getCell(rr, cc), l); inp(ws.getCell(rr, cc + 1), v); P[k] = `$${L(cc)}$${rr}`; };
    pin('Tubing OD (in)', 'tod', N(p.tbgOd), r, 1); pin('Tubing #/ft', 'twt', N(p.tbgWt), r, 3); pin('Tubing ID (in)', 'tid', N(p.tbgId), r, 5); r++;
    pin('Grade', 'gr', p.tbgGrade || '', r, 1); pin('Thread', 'th', p.tbgThread || '', r, 3); pin('Total jts', 'tot', N(t.totJts), r, 5); r++;
    pin('Casing OD (in)', 'cod', N(p.csgOd), r, 1); pin('Casing ID (in)', 'cid', N(p.csgId), r, 3); pin('Casing set @ (ft)', 'cset', N(p.csgSet), r, 5); r++;
    pin('Open hole (in)', 'oh', N(p.ohId), r, 1); pin('KB correction (ft)', 'kb', N(t.kb) ?? 0, r, 3); r += 2;
    r = sec(ws, r, 'TOOLS / BHA IN THE STRING', 7); r = thead(ws, r, ['', 'Tool', '', '', '', 'Length (ft)']);
    const k0 = r; (t.tools || []).filter(x => x.desc || x.len).concat(Array(3).fill({})).forEach(x => { inp(ws.getCell(r, 2), x.desc || ''); ws.mergeCells(r, 2, r, 5); inp(ws.getCell(r, 6), N(x.len), FT); r++; });
    lab(ws.getCell(r, 5), 'Tools total'); fx(ws.getCell(r, 6), `SUM(F${k0}:F${r - 1})`, c.tools, FT, 1); const TT = `$F$${r}`; r += 2;
    const sumRow = r; r += 5;
    r = sec(ws, r, 'JOINTS  (a length of 50 ft or more counts as a double)', 7);
    const th = tallyHeads(t), PO = !!t.pooh, HLX = { y: 'FFFFF176', g: 'FFB9F6CA', p: 'FFFFC1E3' };
    if (PO) { ws.getCell(r - 1, 1).value = 'JOINTS  — pulling out of the hole, top joint first (a length of 50 ft or more counts as a double)'; }
    r = thead(ws, r, ['#', ...th, 'Notes']);
    const j0 = r, rows = (t.jts || []).filter(x => num(x.len) != null || x.note || x.hl).concat(Array(60).fill({})), jEnd = j0 + rows.length - 1;
    let n = 0, cum = 0;
    rows.forEach((x, q) => { const Ln = num(x.len); if (Ln != null) { n += Ln < 50 ? 1 : 2; cum += Ln; }
      ws.getCell(r, 1).value = q + 1; ws.getCell(r, 1).font = F({ size: 9, color: { argb: 'FF777777' } });
      inp(ws.getCell(r, 2), Ln, FT);
      fx(ws.getCell(r, 3), r === j0 ? `IF(B${r}="","",IF(B${r}<50,1,2))` : `IF(B${r}="","",MAX($C$${j0}:C${r - 1})+IF(B${r}<50,1,2))`, Ln != null ? n : null, '0');
      if (PO) { fx(ws.getCell(r, 4), `IF(B${r}="","",MAX($C$${j0}:$C$${jEnd})-C${r})`, Ln != null ? c.joints - n : null, '0'); }
      else fx(ws.getCell(r, 4), `IF(OR(B${r}="",${P.tot}=""),"",${P.tot}-C${r})`, Ln != null && num(t.totJts) != null ? num(t.totJts) - n : null, '0');
      fx(ws.getCell(r, 5), `IF(B${r}="","",SUM($B$${j0}:B${r}))`, Ln != null ? cum : null, FT);
      if (PO) fx(ws.getCell(r, 6), `IF(B${r}="","",N(${P.kb})+${TT}+SUM($B$${j0}:$B$${jEnd})-E${r})`, Ln != null ? (num(t.kb) || 0) + c.tools + c.tubing - cum : null, FT);
      else fx(ws.getCell(r, 6), `IF(B${r}="","",N(${P.kb})+${TT}+E${r})`, Ln != null ? (num(t.kb) || 0) + c.tools + cum : null, FT);
      inp(ws.getCell(r, 7), x.note || '');
      const h = x.hl; if (h) { const paint = k => { ws.getCell(r, k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HLX[h.line || (k === 2 ? h.len : h.note)] } }; }; if (h.line) for (let k = 1; k <= 7; k++) paint(k); else { if (h.len) paint(2); if (h.note) paint(7); } }
      r++; });
    const JR = `B${j0}:B${r - 1}`, CR = `C${j0}:C${r - 1}`, capF = id => `IF(${id}="","",(${id}/12)^2*0.7854*0.1781)`;
    const S = [['Total tubing (ft)', `SUM(${JR})`, c.tubing, FT], ['Joints in', `MAX(${CR})`, c.joints, '0'], ['Tubing + tools (ft)', `SUM(${JR})+${TT}`, c.withTools, FT], ['Depth (KB + tools + tubing)', `N(${P.kb})+${TT}+SUM(${JR})`, c.depth, FT],
      ['Avg joint (ft)', `IFERROR(SUM(${JR})/MAX(${CR}),"")`, c.avgJt, FT], ['Avg stand (ft)', `IFERROR(SUM(${JR})/(MAX(${CR})/2),"")`, c.avgStand, FT], ['Tubing cap. (bbl/ft)', capF(P.tid), c.capTbg, '0.00000'], ['Casing cap. (bbl/ft)', capF(P.cid), c.capCsg, '0.00000'],
      ['Open hole cap. (bbl/ft)', capF(P.oh), c.capOh, '0.00000'], ['Annulus csg x tbg (bbl/ft)', `IF(OR(${P.cid}="",${P.tod}=""),"",((${P.cid}/12)^2*0.7854-(${P.tod}/12)^2*0.7854)*0.1781)`, c.annCsg, '0.00000']];
    S.forEach((x, k) => { const rr = sumRow + Math.floor(k / 2), cc = k % 2 ? 5 : 1; lab(ws.getCell(rr, cc), x[0]); if (cc === 1) ws.mergeCells(rr, 1, rr, 2); fx(ws.getCell(rr, cc === 1 ? 3 : 6), x[1], x[2], x[3], 1); });
  }

  /* BHA sheets — same formulas as the BHA drawing sheet */
  if (j.mods.bha) for (const b of j.bha) {
    migrateBha(b);
    const c = bha2Calc(b), w = b.well || {}, ws = sheet('BHA ' + (b.name || ''), BLK, [6, 9, 26, 11, 7, 7, 7, 7, 14, 14, 9, 10, 12, 9, 20], true);
    let r = head(ws, 'Bottom hole assembly (BHA) drawing', ['BHA ' + (b.name || ''), 'Run ' + (b.run || '-'), usDate(b.date)].join(' · '), 15);
    r = jobHead(ws, r, 14);
    r = sec(ws, r, 'BHA & WELL', 15);
    const W = {}; const wi = (l, k, v, rr, cc) => { lab(ws.getCell(rr, cc), l); ws.mergeCells(rr, cc, rr, cc + 1); inp(ws.getCell(rr, cc + 2), v); W[k] = `$${L(cc + 1)}$${rr}`; };
    wi('BHA no.', 'name', b.name || '', r, 1); wi('Run no.', 'run', b.run || '', r, 4); wi('Date', 'date', D(b.date), r, 7); ws.getCell(r, 9).numFmt = DATE; wi('Prepared by', 'by', b.by || '', r, 10); r++;
    wi('Hole / bit size (in)', 'hole', N(w.hole), r, 1); wi('Casing OD (in)', 'cod', N(w.csgOd), r, 4); wi('Casing wt (lb/ft)', 'cwt', N(w.csgWt), r, 7); wi('Casing ID / drift (in)', 'cid', N(w.csgId), r, 10); r++;
    wi('Mud weight (ppg)', 'mw', N(w.mw), r, 1); wi('BHA bottom depth (ft MD)', 'bot', N(w.bottom), r, 4); wi('Top of fish (ft MD)', 'tof', N(w.tof), r, 7); wi('Workstring', 'ws', w.ws || g.workString || '', r, 10); r++;
    wi('Workstring conn.', 'wsc', w.wsConn || '', r, 1); wi('Fish / target', 'fish', w.fish || '', r, 4); r += 2;
    r = sec(ws, r, 'BHA COMPONENTS  -  item 1 is the bottom of the string', 15);
    r = thead(ws, r, ['Item', 'Drawing', 'Description', 'Serial no.', 'OD (in)', 'ID (in)', 'FN OD (in)', 'FN len (in)', 'Top conn.', 'Btm conn.', 'Length (ft)', 'Cum. len. (ft)', 'Depth @ top (ft MD)', 'Est. wt (lb)', 'Remarks']);
    const extra = 4, rows = Array(extra).fill(null).concat(b.tools.map((t, k) => k).reverse());
    const t0 = r, t1 = r + rows.length - 1, BOT = W.bot.replace(/\$/g, '');
    rows.forEach((k, q) => {
      const t = k == null ? {} : b.tools[k], rr = r, item = k == null ? b.tools.length + extra - q : k + 1, cr = k == null ? {} : c.rows[k];
      ws.getRow(rr).height = 40;
      ws.getCell(rr, 1).value = item; ws.getCell(rr, 1).font = F({ bold: true }); ws.getCell(rr, 1).border = bord; ws.getCell(rr, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell(rr, 2).border = bord;
      inp(ws.getCell(rr, 3), t.desc || ''); inp(ws.getCell(rr, 4), t.sn || ''); inp(ws.getCell(rr, 5), N(t.od), '0.000'); inp(ws.getCell(rr, 6), N(t.id), '0.000'); inp(ws.getCell(rr, 7), N(t.fnOd), '0.000'); inp(ws.getCell(rr, 8), N(t.fnLen), '0.0');
      inp(ws.getCell(rr, 9), t.top || ''); inp(ws.getCell(rr, 10), t.bot || ''); inp(ws.getCell(rr, 11), N(t.len), FT);
      fx(ws.getCell(rr, 12), `IF(K${rr}="","",SUM(K${rr}:K$${t1}))`, cr.cum, FT);
      fx(ws.getCell(rr, 13), `IF(OR(K${rr}="",N(${W.bot})=0),"",${W.bot}-L${rr})`, cr.depthTop, FT);
      fx(ws.getCell(rr, 14), `IF(OR(E${rr}="",K${rr}=""),"",ROUND(2.67*(E${rr}^2-N(F${rr})^2)*K${rr},0))`, cr.wt, '#,##0');
      inp(ws.getCell(rr, 15), t.rem || '');
      const T = TOOL[t.tid], id = T && timg(T.id);
      if (id != null) {   /* anchored at both corners inside its own cell so every spreadsheet program places it on the right row */
        const cw = 66, ch = 53.3, s = Math.min(58 / T.w, 48 / T.h), iw = T.w * s, ih = T.h * s, fx0 = (cw - iw) / 2 / cw, fy0 = (ch - ih) / 2 / ch;
        ws.addImage(id, { tl: { col: 1 + fx0, row: rr - 1 + fy0 }, br: { col: 1 + fx0 + iw / cw, row: rr - 1 + fy0 + ih / ch }, editAs: 'oneCell' }); }
      r++;
    });
    const tr = r; lab(ws.getCell(r, 10), 'Total BHA length (ft)'); fx(ws.getCell(r, 11), `SUM(K${t0}:K${t1})`, c.total, FT, 1); lab(ws.getCell(r, 13), 'Total est. wt (lb)'); fx(ws.getCell(r, 14), `SUM(N${t0}:N${t1})`, c.totWt, '#,##0', 1); r += 2;
    r = sec(ws, r, 'BHA SUMMARY & CHECKS', 15);
    const E = rg => `${rg}${t0}:${rg}${t1}`;
    const SC = [['Max OD in BHA (in)', `IF(COUNT(${E('E')})=0,"",MAX(${E('E')}))`, c.maxOd, '0.000'], ['Reference ID - casing ID or hole (in)', `IF(N(${W.cid})>0,${W.cid},IF(N(${W.hole})>0,${W.hole},""))`, c.ref, '0.000'], ['Min ID / through-bore (in)', `IF(COUNT(${E('F')})=0,"",MIN(${E('F')}))`, c.minId, '0.000'],
      ['Number of components', `COUNTA(${E('C')})`, c.count, '0'], ['Total BHA length (ft)', `K${tr}`, c.total, FT], ['Internal capacity (bbl)', `ROUND(SUMPRODUCT(${E('F')}^2*${E('K')})/1029.4,2)`, c.cap, '0.00'],
      ['Steel displacement (bbl)', `ROUND(SUMPRODUCT((${E('E')}^2-${E('F')}^2)*${E('K')})/1029.4,2)`, c.displ, '0.00'], ['Total air weight (lb)', `N${tr}`, c.totWt, '#,##0'], ['Buoyancy factor (65.5 ppg steel)', `IF(N(${W.mw})>0,ROUND(1-${W.mw}/65.5,4),1)`, c.bf, '0.0000'],
      ['Depth @ top of BHA (ft MD)', `IF(N(${W.bot})>0,${W.bot}-K${tr},"")`, c.topDepth, FT]];
    const scRow = r; SC.forEach((x, k) => { const rr = scRow + Math.floor(k / 3), cc = 1 + (k % 3) * 5; lab(ws.getCell(rr, cc), x[0]); ws.mergeCells(rr, cc, rr, cc + 2); fx(ws.getCell(rr, cc + 3), x[1], x[2], x[3], 1); });
    const lastSc = scRow + Math.ceil(SC.length / 3);
    const bfCell = `${L(3 + 5 * (8 % 3) + 0)}${scRow + Math.floor(8 / 3)}`;
    lab(ws.getCell(lastSc - 1, 6), 'Buoyed weight (lb)'); ws.mergeCells(lastSc - 1, 6, lastSc - 1, 8); fx(ws.getCell(lastSc - 1, 9), `ROUND(N${tr}*${bfCell},0)`, c.buoyed, '#,##0', 1);
    r = lastSc + 1;
    if (b.notes) { r = sec(ws, r, 'NOTES / OPERATIONAL REMARKS', 15); inp(ws.getCell(r, 1), b.notes); ws.mergeCells(r, 1, r, 15); ws.getRow(r).height = 46; r += 2; }
    const nt = ws.getCell(r, 1); nt.value = 'Yellow cells are inputs. Est. wt = 2.67 x (OD^2 - ID^2) x length (steel approximation). Drawings are schematic, not to scale.'; nt.font = F({ size: 8, italic: true, color: { argb: 'FF555555' } });
    /* the stacked BHA drawing, beside the table */
    if (b.tools.length) { try { const d = bhaSvg(b, { W: 300, fitH: 620, minCol: 24, maxCol: 70, print: 1, src: id => IMGC[id] || '' }); const png = await svgPng(d.svg, 300, d.h); const id = wb.addImage({ base64: png, extension: 'png' }); ws.getColumn(17).width = 46; ws.addImage(id, { tl: { col: 16.2, row: 6 }, ext: { width: 300, height: d.h } }); const hc = ws.getCell(6, 17); hc.value = 'BHA DRAWING'; hc.font = F({ bold: true, color: { argb: YEL } }); hc.fill = solid(BLK); } catch (e) { } }
  }

  /* JSA */
  if (j.mods.jsa) {
    const s = j.jsa, ws = sheet('JSA', 'FF7F7F7F', [5, 26, 24, 5, 5, 5, 7, 34]);
    let r = head(ws, 'Job safety analysis / safety meeting', jobName(j), 8);
    [['Company', s.co || g.customer], ['Lease', s.lease || jobName(j)], ['Job task', s.task], ['Date', D(s.date)], ['Service office', s.office || g.district], ['Service rep', s.rep || g.daySup]].forEach((x, k) => { const cc = k % 2 ? 5 : 1, rr = r + Math.floor(k / 2); lab(ws.getCell(rr, cc), x[0]); if (cc === 1) ws.mergeCells(rr, 1, rr, 1); inp(ws.getCell(rr, cc + 1), x[1] || '', x[0] === 'Date' ? DATE : null); if (cc === 1) ws.mergeCells(rr, 2, rr, 3); else ws.mergeCells(rr, 6, rr, 8); });
    r += 4;
    const ck = (key, list, other) => list.filter(x => s.checks?.[key]?.[x]).concat(s[other] ? [s[other]] : []).join(', ');
    [['PPE requirements', ck('ppe', PPE, 'otherPpe')], ['Location rules', ck('rules', RULES, 'otherRules')], ['HSE training', ck('train', TRAIN, 'otherTrain')]].forEach(x => { lab(ws.getCell(r, 1), x[0]); ws.mergeCells(r, 1, r, 2); inp(ws.getCell(r, 3), x[1]); ws.mergeCells(r, 3, r, 8); ws.getRow(r).height = 30; r++; });
    r = sec(ws, r + 1, 'JOB STEPS, HAZARDS AND CONTROLS', 8);
    r = thead(ws, r, ['#', 'Detailed job step', 'Potential hazards', 'L', 'E', 'C', 'Risk', 'Control measures']);
    (s.steps || []).filter(x => x.step || x.haz).concat(Array(4).fill({})).forEach((x, k) => { ws.getCell(r, 1).value = k + 1; [x.step, x.haz].forEach((v, q) => inp(ws.getCell(r, q + 2), v || '')); [x.l, x.e, x.c].forEach((v, q) => inp(ws.getCell(r, q + 4), N(v))); fx(ws.getCell(r, 7), `IF(AND(N(D${r})>0,N(E${r})>0,N(F${r})>0),D${r}*E${r}*F${r},"")`, riskOf(x), '0', 1); inp(ws.getCell(r, 8), x.ctl || ''); ws.getRow(r).height = 30; r++; });
    const key = ws.getCell(r, 1); key.value = 'L likelihood 1 almost impossible to 5 almost certain · E exposure 1 annually to 5 continuous · C consequence 1 first aid to 5 fatality · Risk = L x E x C (1-125)'; key.font = F({ size: 8, italic: true }); r += 2;
    [['Safety meeting topic', s.topic], ['Discussion / corrective actions', s.disc], ['Additional comments', s.notes], ['JSA review', [usDate(s.revDate), s.revBy].filter(Boolean).join(' · ')]].forEach(x => { lab(ws.getCell(r, 1), x[0]); ws.mergeCells(r, 1, r, 2); inp(ws.getCell(r, 3), x[1] || ''); ws.mergeCells(r, 3, r, 8); r++; });
    r = thead(ws, r + 1, ['', 'Company', 'Name', '', '', '', '', 'Signature']);
    (s.crew || []).filter(x => x.name || x.co).concat(Array(4).fill({})).forEach(x => { inp(ws.getCell(r, 2), x.co || ''); inp(ws.getCell(r, 3), x.name || ''); ws.getCell(r, 8).border = bord; ws.getRow(r).height = 22; r++; });
  }
  /* Observation */
  if (j.mods.obs) {
    const o = j.obs, ws = sheet('Observation', 'FF7F7F7F', [30, 12, 50]);
    let r = head(ws, 'BBS observation worksheet', jobName(j), 3);
    [['Observer', o.observer], ['Date', D(o.date)], ['Time', o.time], ['Lease', o.lease || jobName(j)], ['Company', o.company || g.customer], ['Worker observed', o.worker]].forEach(x => { lab(ws.getCell(r, 1), x[0]); inp(ws.getCell(r, 2), x[1] || '', x[0] === 'Date' ? DATE : null); ws.mergeCells(r, 2, r, 3); r++; });
    r = thead(ws, r + 1, ['Critical behavior', 'Condition', 'Feedback / comments']);
    OBS.forEach(([cat, items]) => { const cc = ws.getCell(r, 1); cc.value = cat; cc.font = F({ bold: true }); cc.fill = solid(LAB); ws.mergeCells(r, 1, r, 3); r++;
      items.forEach(x => { ws.getCell(r, 1).value = x[0] + ' ' + x[1]; ws.getCell(r, 1).font = F(); ws.getCell(r, 1).border = bord; const v = o.items?.[x[0]]; inp(ws.getCell(r, 2), v === 'safe' ? 'Safe' : v === 'risk' ? 'AT RISK' : ''); if (v === 'risk') ws.getCell(r, 2).font = F({ bold: true, color: { argb: 'FFB3261E' } }); inp(ws.getCell(r, 3), o.notes?.[x[0]] || ''); r++; }); });
    r++; OBSQ.concat([['comments', 'Comments'], ['feedback', 'Feedback given'], ['topics', 'Topics discussed']]).forEach(([k, l]) => { lab(ws.getCell(r, 1), l); inp(ws.getCell(r, 2), o[k] || ''); ws.mergeCells(r, 2, r, 3); ws.getRow(r).height = 28; r++; });
  }
  /* Comments */
  if (j.mods.cmt) {
    const ws = sheet('Comments', 'FF7F7F7F', [12, 12, 70]);
    let r = head(ws, 'Comment card', jobName(j), 3); r = thead(ws, r, ['Date', 'Initials', 'Comments']);
    j.cmt.filter(x => x.txt).concat(Array(10).fill({})).forEach(x => { inp(ws.getCell(r, 1), D(x.date), DATE); inp(ws.getCell(r, 2), x.ini || ''); inp(ws.getCell(r, 3), x.txt || ''); r++; });
  }
  /* Terms */
  if (j.mods.ft) {
    const ws = sheet('Terms', 'FFA6A6A6', [110]);
    let r = head(ws, 'Standard terms and conditions', coName(), 1);
    tcList().forEach(p => { const c = ws.getCell(r, 1); c.value = (p.n ? p.n + '. ' : '') + p.t; c.font = F({ size: 9 }); c.alignment = { wrapText: true, vertical: 'top' }; ws.getRow(r).height = Math.max(14, Math.ceil(c.value.length / 150) * 12 + 4); r++; });
  }
  return wb.xlsx.writeBuffer();
}

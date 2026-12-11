/* Field Tool Kit — tool inventory and billing logic. Used by the server and the browser so charges and invoices
   come out the same everywhere. Plain functions on plain objects; no storage here. */
(function (root, factory) {
  const m = factory(typeof module !== 'undefined' && module.exports ? require('./calc.js') : { num, ticketCalc, migrateTicket });   // in the page, calc.js's functions are globals
  if (typeof module !== 'undefined' && module.exports) module.exports = m; else root.OPS = m;
})(this, function (C) {
  const isoDay = v => v instanceof Date ? v.toISOString().slice(0, 10) : String(v || '').slice(0, 10);   // database rows give Date objects
  const cents = n => Math.round((Number(n) || 0) * 100) / 100;
  const daysBetween = (a, b) => { const x = Date.parse(isoDay(a) + 'T00:00:00Z'), y = Date.parse(isoDay(b) + 'T00:00:00Z'); return isFinite(x) && isFinite(y) ? Math.max(1, Math.round((y - x) / 864e5) + 1) : 1; };

  /* ---------- price book ---------- */
  const PB_TYPES = { rental: 'Rental', service: 'Service / labor', sale: 'Sale', consumable: 'Consumable', charge: 'Charge / fee' };
  const findItem = (pb, code) => (pb && pb.items || []).find(i => String(i.code || '').trim().toLowerCase() === String(code || '').trim().toLowerCase());
  const itemForTool = (pb, tool) => (pb && pb.items || []).find(i => i.catalog && i.catalog === tool.catalog_id) || findItem(pb, tool.catalog_id) || null;

  /* ---------- tools on a workbook: what they cost ----------
     events: this workbook's tool events, oldest first ({tool_id, action, at}); tools: {id: tool}.
     Each check-out starts a rental; return / sold / lost ends it. Sold and lost add their own charge. */
  function toolStints(events, todayIso) {
    const open = {}, out = [];
    for (const e of events) {
      if (e.action === 'checkout') open[e.tool_id] = { tool_id: e.tool_id, from: isoDay(e.at), to: null, end: null };
      else if (['return', 'sold', 'lost'].includes(e.action) && open[e.tool_id]) { const s = open[e.tool_id]; s.to = isoDay(e.at); s.end = e.action; out.push(s); delete open[e.tool_id]; }
    }
    Object.values(open).forEach(s => out.push({ ...s, to: null, end: null }));
    return out.map(s => ({ ...s, days: daysBetween(s.from, s.to || todayIso) }));
  }
  function toolCharges(events, tools, pb, todayIso) {
    const lines = [];
    for (const s of toolStints(events, todayIso)) {
      const t = tools[s.tool_id]; if (!t) continue;
      const it = itemForTool(pb, t), code = it ? it.code : (t.catalog_id || ''), name = it ? it.description : t.name;
      const rate = it && it.price !== '' ? it.price : '', add = it && (it.add_price ?? '') !== '' ? it.add_price : rate;
      lines.push({ q: '1', item: code, desc: `${name} — S/N ${t.serial}${s.to ? '' : ' (still out)'}`, po: '', min: String(rate ?? ''), add: String(add ?? ''), start: s.from, stop: s.to || todayIso,
        minDays: '1', addDays: String(Math.max(0, s.days - 1)), d: '', tax: it ? !!it.taxable : false, tool_id: t.id, kind: 'rental' });
      if (s.end === 'sold') lines.push({ q: '1', item: code, desc: `${name} — S/N ${t.serial} — sold`, po: '', min: String(it && it.sale_price || ''), add: '', start: s.to, stop: s.to, minDays: '1', addDays: '0', d: '', tax: it ? !!it.taxable : false, tool_id: t.id, kind: 'sold' });
      if (s.end === 'lost') lines.push({ q: '1', item: code, desc: `${name} — S/N ${t.serial} — lost in hole`, po: '', min: String(it && it.lih_price || ''), add: '', start: s.to, stop: s.to, minDays: '1', addDays: '0', d: '', tax: it ? !!it.taxable : false, tool_id: t.id, kind: 'lost' });
    }
    return lines;
  }

  /* ---------- invoices ----------
     A draft invoice copies the approved field ticket: one invoice line per ticket line, at the ticket line's total,
     with the revenue account from the price book. Billing can adjust lines, accounts and terms before finalizing. */
  function draftInvoice(job, pb, today) {
    const ft = job.ft || { lines: [] }; C.migrateTicket(ft);
    const t = C.ticketCalc(ft), g = job.gi || {}, set = pb || {};
    const lines = [];
    (ft.lines || []).forEach((l, i) => {
      const r = t.rows[i]; if (!r) return;
      const it = findItem(pb, l.item), q = C.num(l.q) || 1;
      lines.push({ item: String(l.item || ''), desc: String(l.desc || ''), qty: q, rate: cents(r.tot / q), amount: cents(r.tot), account: it ? it.account || '' : set.defaultAccount || '', taxable: !!l.tax,
        service: l.start || '', discount: r.disc ? C.num(l.d) || 0 : 0 });
    });
    return { number: '', date: today, terms: set.terms || 'Net 30', due: dueDate(today, set.terms || 'Net 30'), customer: g.customer || '', po: g.afe || ft.req || '', memo: [g.lease, g.well].filter(Boolean).join(' ') + (g.ticket ? ` — ticket ${g.ticket}` : ''),
      taxRate: String(ft.taxRate ?? ''), lines, finalized_at: null, finalized_by: null, sync: { status: 'draft' } };
  }
  function dueDate(date, terms) { const m = /(\d+)/.exec(String(terms || '')); if (!m || !date) return date || ''; const d = new Date(isoDay(date) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(m[1])); return d.toISOString().slice(0, 10); }
  function invoiceTotals(inv) {
    const lines = (inv && inv.lines) || [], sub = cents(lines.reduce((a, l) => a + (Number(l.amount) || 0), 0)), taxable = cents(lines.filter(l => l.taxable).reduce((a, l) => a + (Number(l.amount) || 0), 0));
    const rate = Number(inv && inv.taxRate) || 0, tax = cents(taxable * rate / 100);
    return { subtotal: sub, taxable, rate, tax, total: cents(sub + tax), missingAccounts: lines.filter(l => !String(l.account || '').trim()).length };
  }
  function cleanInvoice(inv) {
    const s = (v, n) => String(v ?? '').slice(0, n);
    const lines = (Array.isArray(inv && inv.lines) ? inv.lines : []).slice(0, 300).map(l => {
      const qty = Number(l.qty) || 0, rate = cents(l.rate), amount = l.amount !== undefined && l.amount !== '' ? cents(l.amount) : cents(qty * rate);
      return { item: s(l.item, 60), desc: s(l.desc, 400), qty, rate, amount, account: s(l.account, 80), taxable: !!l.taxable, service: s(l.service, 10), discount: Number(l.discount) || 0 };
    });
    return { number: s(inv.number, 30), date: s(inv.date, 10), terms: s(inv.terms, 30), due: s(inv.due, 10), customer: s(inv.customer, 120), po: s(inv.po, 60), memo: s(inv.memo, 300), taxRate: s(inv.taxRate, 8), lines,
      finalized_at: inv.finalized_at || null, finalized_by: inv.finalized_by || null, sync: inv.sync && typeof inv.sync === 'object' ? inv.sync : { status: 'draft' } };
  }
  /* CSV laid out like QuickBooks Online's invoice import, plus the revenue account for each line */
  function invoiceCsv(list) {
    const q = v => { const t = String(v ?? ''); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const head = ['InvoiceNo', 'Customer', 'InvoiceDate', 'DueDate', 'Terms', 'Memo', 'PONumber', 'Item(Product/Service)', 'ItemDescription', 'ItemQuantity', 'ItemRate', 'ItemAmount', 'Taxable', 'TaxRate', 'ServiceDate', 'RevenueAccount', 'District', 'FieldTicket'];
    const rows = [head.join(',')];
    for (const { inv, job } of list) for (const l of inv.lines) rows.push([inv.number, inv.customer, inv.date, inv.due, inv.terms, inv.memo, inv.po, l.item, l.desc, l.qty, l.rate.toFixed(2), Number(l.amount).toFixed(2), l.taxable ? 'Y' : 'N', l.taxable ? inv.taxRate : '', l.service, l.account, job.district || '', (job.data && job.data.gi && job.data.gi.ticket) || ''].map(q).join(','));
    return rows.join('\r\n') + '\r\n';
  }
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  /* ---------- revenue turned in: a workbook counts in the month its crew finalized (turned in) it ---------- */
  const TURNED_IN = ['submitted', 'billing', 'invoiced', 'approved'];
  const turnedInAt = job => {                       // latest finalize, while the workbook is still turned in (sent back = not turned in)
    if (!TURNED_IN.includes(job.status)) return null;
    const log = Array.isArray(job.status_log) ? job.status_log : [];
    for (let i = log.length - 1; i >= 0; i--) if (log[i] && log[i].action === 'finalize') return String(log[i].at || '').slice(0, 10);
    return null;
  };
  const amt = j => Number(j.amount) || 0, inv = j => j.invoice && j.invoice.number ? (invoiceTotals(j.invoice).total || 0) : 0;
  /* jobs: [{ id, district, status, status_log, amount, invoice }] → per district, for one month (prefix YYYY-MM) */
  function revenueMonth(jobs, month) {
    const by = {};
    jobs.forEach(j => { const d = turnedInAt(j); if (!d || !d.startsWith(month)) return;
      const o = by[j.district || ''] = by[j.district || ''] || { district: j.district || '', count: 0, amount: 0, invoiced: 0, invoicedCount: 0 };
      o.count++; o.amount += amt(j); if (j.status === 'invoiced') { o.invoicedCount++; o.invoiced += inv(j); } });
    const districts = Object.values(by).map(o => ({ ...o, amount: r2(o.amount), invoiced: r2(o.invoiced) })).sort((a, b) => a.district.localeCompare(b.district));
    return { month, districts, total: r2(districts.reduce((a, d) => a + d.amount, 0)), count: districts.reduce((a, d) => a + d.count, 0) };
  }
  function revenueYear(jobs, year, lastMonth) {
    const months = Array.from({ length: lastMonth }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`), by = {};
    months.forEach(m => revenueMonth(jobs, m).districts.forEach(d => { const o = by[d.district] = by[d.district] || { district: d.district, months: {}, count: 0, amount: 0 }; o.months[m.slice(5)] = { count: d.count, amount: d.amount }; o.count += d.count; o.amount = r2(o.amount + d.amount); }));
    const districts = Object.values(by).sort((a, b) => a.district.localeCompare(b.district));
    const totals = {}; months.forEach(m => { const k = m.slice(5); totals[k] = r2(districts.reduce((a, d) => a + ((d.months[k] || {}).amount || 0), 0)); });
    return { year: String(year), months: months.map(m => m.slice(5)), districts, totals, total: r2(districts.reduce((a, d) => a + d.amount, 0)) };
  }
  return {
    turnedInAt, revenueMonth, revenueYear, PB_TYPES, findItem, itemForTool, daysBetween, toolStints, toolCharges, draftInvoice, dueDate, invoiceTotals, cleanInvoice, invoiceCsv };
});

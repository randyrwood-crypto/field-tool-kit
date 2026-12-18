/* Field Tool Kit — calculations (shared by the page and the test harness) */
const num = v => { if (v === '' || v == null || v === false) return null; const n = +String(v).replace(/[,$%\s]/g, ''); return Number.isFinite(n) ? n : null; };
const sum = a => a.reduce((s, x) => s + x, 0);
const vals = (rows, k) => rows.map(r => num(r[k])).filter(v => v != null);
const avg = a => a.length ? sum(a) / a.length : null;
const mn = a => a.length ? Math.min(...a) : null;
const mx = a => a.length ? Math.max(...a) : null;

/* cost line: qty x price less discount (entered as a percent, 10 = 10%) — SDR / SP / CT / FT rows */
const lineAmt = c => { const q = num(c.q), p = num(c.p); if (q == null || q <= 0 || p == null) return null; return q * p * (1 - (num(c.d) || 0) / 100); };

/* daily reports: today, previous (carried), accumulated */
function dailyTotals(daily) {
  let prev = num(daily.start) || 0;
  return (daily.days || []).map(d => {
    const today = sum((d.costs || []).map(lineAmt).filter(v => v != null));
    const r = { today, prev, acc: prev + today }; prev += today; return r;
  });
}

/* field ticket: printed 20 lines a page, page totals + ticket total */
function ticketTotals(ft, per = 20) {
  const lines = ft.lines || [], pages = [];
  for (let i = 0; i < Math.max(lines.length, 1); i += per) pages.push(sum(lines.slice(i, i + per).map(lineAmt).filter(v => v != null)));
  return { pages, total: sum(pages) };
}

/* plug milling (jointed pipe) — Mill Data; offset = actual set - tag */
function plugStats(rows) {
  const off = rows.map(r => (num(r.set) != null && num(r.tag) != null) ? num(r.set) - num(r.tag) : null).filter(v => v != null);
  const dt = vals(rows, 'dt'), wob = vals(rows, 'wob');
  return { count: rows.filter(r => num(r.tag) != null || num(r.dt) != null).length, minDt: mn(dt), maxDt: mx(dt), avgDt: avg(dt), totDt: dt.length ? sum(dt) : null,
    avgOff: avg(off), minWob: mn(wob), maxWob: mx(wob), avgWob: avg(wob), avgRi: avg(vals(rows, 'ri')), avgPu: avg(vals(rows, 'pu')),
    avgRpm: avg(vals(rows, 'rpm')), avgTrq: avg(vals(rows, 'trq')) };
}
/* CT milling — offset = set depth - tag depth; stalls summed */
function ctStats(rows) {
  const s = plugStats(rows); const st = vals(rows, 'stalls');
  return Object.assign(s, { totStalls: st.length ? sum(st) : null });
}

/* tubing tally — a length of 50 ft or more is a double (2 joints), as in the workbook */
const cap = id => { const d = num(id); return d == null ? null : (d / 12) ** 2 * 0.7854 * 0.1781; };
const annCap = (outerId, innerOd) => { const a = num(outerId), b = num(innerOd); return a == null || b == null ? null : ((a / 12) ** 2 * 0.7854 - (b / 12) ** 2 * 0.7854) * 0.1781; };
function tallyCalc(t) {
  const tools = sum((t.tools || []).map(x => num(x.len) || 0)), kb = num(t.kb) || 0, tot = num(t.totJts);
  let n = 0, cum = 0, singles = [];
  const all = (t.jts || []).reduce((a, j) => { const L = num(j.len); return L == null ? a : { n: a.n + (L < 50 ? 1 : 2), len: a.len + L }; }, { n: 0, len: 0 });
  const rows = (t.jts || []).map(j => {
    const L = num(j.len); if (L == null) return null;
    n += L < 50 ? 1 : 2; cum += L;
    /* pulling out of the hole (order reversed, top joint first): joints pulled, joints still in the hole, tubing pulled, end of tubing after this joint */
    if (t.pooh) return { jt: n, left: all.n - n, tub: cum, withTools: tools + all.len - cum, depth: kb + tools + all.len - cum };
    return { jt: n, left: tot != null ? tot - n : null, tub: cum, withTools: tools + cum, depth: kb + tools + cum };
  });
  const p = t.pipe || {};
  return { rows, joints: n, tubing: cum, tools, withTools: cum + tools, depth: kb + tools + cum,
    avgJt: n ? cum / n : null, avgStand: n ? cum / (n / 2) : null,
    capTbg: cap(p.tbgId), capCsg: cap(p.csgId), capOh: cap(p.ohId), annCsg: annCap(p.csgId, p.tbgOd), annOh: annCap(p.ohId, p.tbgOd) };
}

/* daily report activity log in time-of-day order.
   A line without a time stays right under the timed line it follows; empty lines go to the bottom.
   Night work: when a day has evening times (18:00 or later), early-morning times (before 04:00) sort after them.
   Returns { acts, moved, map } — map[oldIndex] = newIndex. */
function sortActs(acts) {
  const list = acts || [], mins = v => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
  const filled = a => a && Object.keys(a).some(k => String(a[k] ?? '').trim());
  const night = list.some(a => (mins(a && a.t) ?? -1) >= 18 * 60);
  const key = v => { const m = mins(v); return m == null ? null : night && m < 4 * 60 ? m + 1440 : m; };
  let last = -1;
  const rows = list.map((a, i) => { const k = key(a && a.t); if (k != null) last = k; return { a, i, empty: !filled(a), k: k != null ? k : last, sub: k != null ? 0 : 1 }; });
  const sorted = rows.filter(r => !r.empty).sort((x, y) => x.k - y.k || x.sub - y.sub || x.i - y.i).concat(rows.filter(r => r.empty));
  const map = []; sorted.forEach((r, n) => { map[r.i] = n; });
  return { acts: sorted.map(r => r.a), moved: sorted.some((r, n) => r.i !== n), map };
}
/* tally column labels: running in (as tallied) or pulling out (order reversed) */
const tallyHeads = t => t && t.pooh ? ['Length (ft)', 'Joints pulled', 'Jts left in hole', 'Tubing pulled', 'End of tubing after pull'] : ['Length (ft)', 'Joint #', 'Jts left', 'Tubing total', 'Depth w/ KB + tools'];
/* reverse the joints (first becomes last); blank rows stay at the bottom */
function reverseTally(t) {
  const jts = t.jts || [], used = j => num(j.len) != null || String(j.note || '').trim() || j.hl;
  let last = jts.length - 1; while (last >= 0 && !used(jts[last])) last--;
  t.jts = jts.slice(0, last + 1).reverse().concat(jts.slice(last + 1)); t.pooh = !t.pooh; return t;
}
/* BHA — running length from the top tool down, total length */
function bhaCalc(b) {
  let cum = 0; const rows = (b.tools || []).map(x => { const L = num(x.len); if (L == null) return null; cum += L; return cum; });
  return { rows, total: cum };
}


/* BHA drawing sheet — tools[0] is item 1, the BOTTOM of the string */
const r2 = (x, d) => { const v = Number(Math.round(Math.abs(x).toPrecision(12) + 'e' + d) + 'e-' + d); return x < 0 ? -v : v; };   /* Excel-style ROUND (half away from zero) */
function bha2Calc(b) {
  const w = b.well || {}, bottom = num(w.bottom), tools = b.tools || [];
  let cum = 0;
  const rows = tools.map(t => {
    const L = num(t.len), od = num(t.od), id = num(t.id) || 0;
    if (L != null) cum += L;
    return { cum: L == null ? null : cum, depthTop: L == null || !bottom ? null : bottom - cum, wt: od == null || L == null ? null : Math.round(2.67 * (od ** 2 - id ** 2) * L) };
  });
  const ods = vals(tools, 'od'), ids = vals(tools, 'id'), maxOd = mx(ods), minId = mn(ids);
  const ref = num(w.csgId) > 0 ? num(w.csgId) : num(w.hole) > 0 ? num(w.hole) : null;
  const total = sum(tools.map(t => num(t.len) || 0)), totWt = sum(rows.map(r => r.wt || 0));
  const mw = num(w.mw), bf = mw > 0 ? r2(1 - mw / 65.5, 4) : 1;
  return { rows, total, totWt, maxOd, minId, ref, count: tools.filter(t => String(t.desc || '').trim()).length,
    clearance: ref != null && maxOd != null ? r2((ref - maxOd) / 2, 3) : null,
    cap: r2(sum(tools.map(t => (num(t.id) || 0) ** 2 * (num(t.len) || 0))) / 1029.4, 2),
    displ: r2(sum(tools.map(t => ((num(t.od) || 0) ** 2 - (num(t.id) || 0) ** 2) * (num(t.len) || 0))) / 1029.4, 2),
    bf, buoyed: Math.round(totWt * bf), topDepth: bottom ? bottom - total : null };
}


/* Field ticket: subtotal = qty x (minimum amount x min days + add'l amount x add'l days);
   total = subtotal less the line's discount; tax on lines marked taxable; amount due = totals + tax */
const cents = x => Math.round((x + Number.EPSILON) * 100) / 100;
function tktLine(l) {
  const q = num(l.q), mn = num(l.min); if (q == null || q <= 0 || mn == null) return null;
  const md = num(l.minDays) ?? 1, ad = num(l.add) || 0, adays = num(l.addDays) || 0;
  const sub = cents(q * (mn * md + ad * adays)), d = num(l.d) || 0;
  return { sub, tot: cents(sub * (1 - d / 100)), disc: d > 0 };
}
function ticketCalc(ft) {
  const lines = (ft && ft.lines) || [], rows = lines.map(tktLine), ok = rows.filter(Boolean);
  const gross = cents(sum(ok.map(r => r.sub))), subtotal = cents(sum(ok.map(r => r.tot)));   /* ticket 'Subtotal' = sum of line TOTALs */
  const discountable = cents(sum(ok.filter(r => r.disc).map(r => r.sub)));
  const taxable = cents(sum(rows.map((r, i) => r && lines[i].tax ? r.tot : 0)));
  const rate = num(ft && ft.taxRate) || 0, tax = cents(taxable * rate / 100);
  return { rows, gross, subtotal, discountable, discount: cents(gross - subtotal), taxable, rate, tax, due: cents(subtotal + tax), count: ok.length };
}
/* older tickets (one price, one date) become the new line layout */
function migrateTicket(ft) {
  if (!ft || ft.v === 2) return ft;
  ft.lines = (ft.lines || []).map(l => ({ q: l.q ?? '', item: l.pn || '', desc: l.desc || '', po: '', min: l.p ?? '', add: '', start: l.date || '', stop: l.end || l.date || '', minDays: '1', addDays: '0', d: l.d ?? '', tax: false }));
  ft.taxRate = ft.taxRate ?? ''; ft.v = 2; return ft;
}
/* the numbers the dashboard lists for a workbook */
function jobSummary(j) {
  const g = (j && j.gi) || {}, t = j && j.mods && j.mods.ft && j.ft ? ticketCalc(migrateTicket(j.ft)) : null;
  return { customer: g.customer || '', well: [g.lease, g.well].filter(Boolean).join(' '), ticket: g.ticket || '', start: g.start || '', end: g.end || '', jobType: g.jobType || '', amount: t ? t.due : null };
}

/* ---------- FTS utilization ----------
   Days worked = dates of the daily reports in workbooks the person leads or is on the crew of
   (or the job's start-to-end dates when it has no daily reports). Utilization = days worked ÷ days so far this month. */
const isoD = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
function addDay(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function jobDates(j, todayIso) {
  const ds = new Set(((j && j.daily && j.daily.days) || []).map(d => d.date).filter(isoD));
  if (!ds.size && j && j.gi && isoD(j.gi.start)) {
    const end = isoD(j.gi.end) ? j.gi.end : todayIso; let d = j.gi.start;
    for (let i = 0; i < 366 && d <= end; i++) { ds.add(d); d = addDay(d, 1); }
  }
  return [...ds].filter(d => d <= todayIso).sort();
}
function jobRunningTotal(j) {
  const t = j && j.daily && j.mods && j.mods.daily !== false ? dailyTotals(j.daily) : [];
  if (t.length && t[t.length - 1].acc) return t[t.length - 1].acc;
  const s = jobSummary(j); return s.amount || 0;
}
/* who worked which day: each date is credited, when it first appears, to the people assigned to the workbook at that moment.
   Later reassignments do not move days already credited; a date removed from the daily reports is uncredited. */
function creditWork(work, dates, people) {
  const ids = [...new Set(people.filter(x => x != null).map(Number))], out = {};
  for (const d of dates) out[d] = work && Array.isArray(work[d]) && work[d].length ? work[d].map(Number) : ids.slice();
  return out;
}
/* a daily report day's date was changed: the people credited on the old date move to the new one (days paired by position) */
function moveWorkDates(work, prevData, data) {
  const w = { ...(work || {}) }, pd = (prevData && prevData.daily && prevData.daily.days) || [], nd = (data && data.daily && data.daily.days) || [];
  const isD = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  const was = new Set(pd.map(d => d && d.date)), stillUsed = new Set(nd.map(d => d && d.date));
  /* only a date that is gone, replaced at the same position by a date that is new, counts as a changed date (adding or removing days is not) */
  const moves = []; pd.forEach((d, i) => { const o = d && d.date, n = nd[i] && nd[i].date; if (isD(o) && isD(n) && o !== n && !stillUsed.has(o) && !was.has(n) && Array.isArray(w[o])) moves.push([o, n, w[o]]); });
  moves.forEach(([o]) => { if (!stillUsed.has(o)) delete w[o]; });
  moves.forEach(([o, n, ids]) => { w[n] = [...new Set([...(w[n] || []), ...ids].map(Number))]; });
  return w;
}
/* carry a changed date through the workbook: every field that held the old date takes the new one */
function remapDates(j, map) {
  const m = map instanceof Map ? map : new Map(Object.entries(map || {})); if (!j || !m.size) return 0;
  let n = 0; const sw = (o, k) => { if (o && m.has(o[k])) { o[k] = m.get(o[k]); n++; } };
  ['start', 'end'].forEach(k => sw(j.gi, k));
  if (j.jsa) { sw(j.jsa, 'date'); sw(j.jsa, 'revDate'); }
  sw(j.obs, 'date');
  (j.bha || []).forEach(b => sw(b, 'date'));
  ((j.ft && j.ft.lines) || []).forEach(l => {
    const own = Array.isArray(l.fromDays) ? l.fromDays.some(k => m.has(k)) : true;   /* older lines: go by their dates */
    if (Array.isArray(l.fromDays)) l.fromDays = l.fromDays.map(k => m.get(k) || k);
    if (own) { sw(l, 'start'); sw(l, 'stop'); }
  });
  return n;
}
const hasWork = j => j && j.work && typeof j.work === 'object' && Object.keys(j.work).length > 0;
/* the days a person worked in a month, from their workbooks: { date: [job ids] } */
function personJobDays(p, jobs, month, todayIso) {
  const out = {}, add = (d, j) => { if (d.startsWith(month) && d <= todayIso) (out[d] = out[d] || []).includes(j.id) || out[d].push(j.id); };
  jobs.forEach(j => {                                              // days stay with the people who were on the job that day
    const mine = String(j.owner_id) === String(p.id) || (j.crew || []).map(String).includes(String(p.id));
    if (hasWork(j)) Object.entries(j.work).forEach(([d, ids]) => { if (ids.map(String).includes(String(p.id))) add(d, j); });
    else if (mine) jobDates(j.data, todayIso).forEach(d => add(d, j));
  });
  return out;
}
/* a manager's corrections win over the workbooks: adj = { date: { worked: true|false } } */
function workedDays(jobDays, adj, month, todayIso) {
  const days = new Set(Object.keys(jobDays));
  Object.entries(adj || {}).forEach(([d, a]) => { if (!d.startsWith(month) || d > todayIso) return; if (a && a.worked) days.add(d); else days.delete(d); });
  return days;
}
function utilization(people, jobs, todayIso, adjusts) {
  const month = todayIso.slice(0, 7), elapsed = Number(todayIso.slice(8, 10));
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)), inMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return people.map(p => {
    const mine = jobs.filter(j => String(j.owner_id) === String(p.id) || (j.crew || []).map(String).includes(String(p.id)));
    const adj = (adjusts || {})[p.id] || {}, jd = personJobDays(p, jobs, month, todayIso), days = workedDays(jd, adj, month, todayIso);
    const home = p.district || '', byDistrict = {};                 // each day counts for the district of the workbook it was worked on
    days.forEach(d => { const j = (jd[d] || []).map(id => jobs.find(x => x.id === id)).find(Boolean), dist = j ? (j.district || (j.data && j.data.gi && j.data.gi.district) || home) : home; byDistrict[dist] = (byDistrict[dist] || 0) + 1; });
    const adjusted = Object.keys(adj).filter(d => d.startsWith(month) && d <= todayIso).length;
    const open = mine.filter(j => ['active', 'returned'].includes(j.status || 'active')).sort((a, b) => String(b.data.gi.start || '').localeCompare(String(a.data.gi.start || '')));
    const c = open[0], g = c ? c.data.gi || {} : null, cd = c ? jobDates(c.data, todayIso) : [];
    return { id: p.id, name: p.name, district: p.district || '', byDistrict, adjusted, daysWorked: days.size, daysElapsed: elapsed, daysInMonth: inMonth, pct: elapsed ? Math.round(days.size / elapsed * 100) : 0,
      status: c ? 'in' : 'available', openJobs: open.length,
      current: c ? { id: c.id, customer: g.customer || '', lease: g.lease || '', well: g.well || '', jobType: g.jobType || '', ticket: g.ticket || '', start: g.start || '', dayOnJob: cd.length,
        lastReport: cd.length ? cd[cd.length - 1] : '', total: jobRunningTotal(c.data), lead: String(c.owner_id) === String(p.id) } : null };
  });
}

/* FTS status: automatic from the workbooks (On a job / Available) unless a manager or dispatcher has
   marked the hand out (PTO, sick, training, days off, other) for a span of days that covers today.
   st = { status, from, to, note, by_name } ; an "out" span that is over goes back to automatic by itself. */
const FTS_OUT = { pto: 'PTO', sick: 'Sick', training: 'Training', off: 'Days off', other: 'Unavailable' };
function ftsStatus(row, st, todayIso) {
  const auto = row.current ? 'in' : 'available', base = { status: auto, statusLabel: auto === 'in' ? 'On a job' : 'Available', auto, out: null, upcoming: null };
  if (!st || !FTS_OUT[st.status] || (st.to && st.to < todayIso)) return base;
  const o = { status: st.status, label: FTS_OUT[st.status], from: st.from || '', to: st.to || '', note: st.note || '', by_name: st.by_name || '', at: st.at || null };
  if (o.from && o.from > todayIso) return { ...base, upcoming: o };
  return { ...base, status: st.status, statusLabel: o.label, out: o };
}

/* district utilization: days worked on that district's workbooks (by anyone, including hands from other districts)
   ÷ (the district's own hands × days). Borrowed hands can push it past 100%. */
function districtUtil(rows) {
  const ds = [...new Set(rows.flatMap(r => [r.district || '', ...Object.keys(r.byDistrict || {})]))].sort((a, b) => a.localeCompare(b));
  return ds.map(d => {
    const own = rows.filter(r => (r.district || '') === d), elapsed = rows.length ? rows[0].daysElapsed : 0;
    const days = rows.reduce((a, r) => a + ((r.byDistrict || {})[d] || 0), 0);
    const borrowed = rows.filter(r => (r.district || '') !== d && (r.byDistrict || {})[d]).map(r => ({ id: r.id, name: r.name, home: r.district || '', days: r.byDistrict[d] }));
    const lent = own.reduce((a, r) => a + Object.entries(r.byDistrict || {}).filter(([k]) => k !== d).reduce((x, [, n]) => x + n, 0), 0);
    const cap = own.length * elapsed;
    return { district: d, hands: own.length, days, capacity: cap, pct: cap ? Math.round(days / cap * 100) : null, borrowed, borrowedDays: borrowed.reduce((a, b) => a + b.days, 0), lent };
  });
}
/* daily cost lines -> field ticket lines, one line per item.
   Matching: the serial number is checked first — when both lines carry a serial number, only an exact serial match
   is the same item (a different serial is a new line even with the same description). When either line has no serial
   number, the description must match exactly. Matching lines (any report day) become one ticket line:
   the first day is the minimum charge, each later day an additional day at the later-day price.
   Items whose quantity changes day to day (mileage, hours) at one price are summed into one line.
   A ticket line already carrying that serial or description is updated instead of duplicated. */
/* same item? serial number first, then description (trimmed; capital letters and extra spaces ignored) */
/* description words, so "RENTAL - XK90 POWER SWIVEL" and "Rental - Power Swivel XK90" read as the same thing */
const descWords = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9./]+/g, ' ').trim().split(' ').filter(Boolean);
const descKey = v => [...new Set(descWords(v))].sort().join(' ');
const GENERIC = new Set(['rental', 'sale', 'rent', 'the', 'w', 'w/', 'with', 'and', 'of', 'per', 'day', 'ea', 'each', '-']);
/* do two descriptions name the same kind of thing? (enough shared words, ignoring words like "rental") */
function descAlike(a, b) {
  const A = new Set(descWords(a).filter(w => !GENERIC.has(w))), B = new Set(descWords(b).filter(w => !GENERIC.has(w)));
  if (!A.size || !B.size) return true;
  let n = 0; A.forEach(w => { if (B.has(w)) n++; });
  return n / Math.min(A.size, B.size) >= 0.5;
}
/* same item? serial number first, then description (word order, capitals, spaces and punctuation ignored).
   A serial typed on a line whose description is plainly a different item (a junk mill carrying a Kelley valve's serial)
   is a mistake, not a match — those stay apart and are reported by serialConflicts. */
function sameItem(a, b) {
  const n = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const s1 = n(a.sn), s2 = n(b.sn);
  if (s1 && s2) return s1 === s2 && descAlike(a.desc, b.desc);
  const d1 = descKey(a.desc), d2 = descKey(b.desc); return !!d1 && d1 === d2;
}
/* the same serial number on two different items anywhere in the daily reports */
function serialConflicts(days) {
  const by = {}; (days || []).forEach((d, i) => (d.costs || []).forEach(c => { const s = String(c.sn ?? '').trim().toUpperCase(); if (s && String(c.desc ?? '').trim()) (by[s] = by[s] || []).push({ day: i, desc: String(c.desc).trim() }); }));
  const out = [];
  Object.entries(by).forEach(([sn, es]) => { const kinds = []; es.forEach(e => { let k = kinds.find(k => descAlike(k[0].desc, e.desc)); if (!k) kinds.push(k = []); k.push(e); }); if (kinds.length > 1) out.push({ sn, items: kinds.map(k => ({ desc: k[0].desc, days: [...new Set(k.map(e => e.day))] })) }); });
  return out;
}
/* a daily cost line with nothing to charge (no quantity and no price) is a note, not a charge: it is not copied */
const chargeable = c => !!c && (String(c.desc ?? '').trim() || String(c.sn ?? '').trim()) && (num(c.p) != null || num(c.q) != null);
/* report days already copied onto the ticket (by the lines' fromDays; older lines by their start-stop dates) */
function ticketDays(days, lines) {
  const on = new Set();
  (days || []).forEach((d, di) => { const k = d.date || '#' + di;
    if ((lines || []).some(l => Array.isArray(l.fromDays) ? l.fromDays.includes(k) : (l.start && l.stop && d.date && d.date >= l.start && d.date <= l.stop))) on.add(di); });
  return on;
}
/* one item's daily entries -> ticket lines that add up to exactly the same money.
   Main line: first day is the minimum charge; every later entry at the same quantity and discount and the usual later price
   is an additional day. Quantity items (same price, quantities change) become one line with the quantities added.
   Anything that does not fit (other price, quantity or discount) goes on its own line, so nothing is lost or rounded away. */
function itemLines(es, base) {
  const sig = e => [num(e.c.q) ?? '', num(e.c.p) ?? '', num(e.c.d) || 0].join('|');
  const qOf = e => num(e.c.q), pOf = e => num(e.c.p), dOf = e => num(e.c.d) || 0, k = e => e.date || '#' + e.di;
  const mk = (sub, o) => ({ ...base, ...o, start: sub.map(e => e.date).filter(Boolean).sort()[0] || '', stop: sub.map(e => e.date).filter(Boolean).sort().at(-1) || '', fromDays: [...new Set(sub.map(k))] });
  const out = []; if (!es.length) return out;
  const ps = new Set(es.map(pOf)), ds = new Set(es.map(dOf)), qs = new Set(es.map(qOf));
  if (es.length > 1 && ps.size === 1 && ds.size === 1 && qs.size > 1 && es.every(e => qOf(e) != null)) {
    return [mk(es, { q: String(+es.reduce((a, e) => a + qOf(e), 0).toFixed(4)), min: es[0].c.p ?? '', add: '', minDays: '1', addDays: '0', d: es[0].c.d ?? '' })];
  }
  const f = es[0], later = es.slice(1).filter(e => qOf(e) === qOf(f) && dOf(e) === dOf(f));
  const freq = {}; later.forEach(e => { const p = pOf(e); freq[p] = (freq[p] || 0) + 1; });
  const addP = later.length ? +Object.entries(freq).sort((x, y) => y[1] - x[1] || later.findIndex(e => pOf(e) === +x[0]) - later.findIndex(e => pOf(e) === +y[0]))[0][0] : null;
  const onMain = [f, ...later.filter(e => pOf(e) === addP)];
  out.push(mk(onMain, { q: f.c.q ?? '', min: f.c.p ?? '', add: addP == null ? '' : String(es.find(e => pOf(e) === addP && e !== f && later.includes(e)).c.p), minDays: '1', addDays: String(onMain.length - 1), d: f.c.d ?? '' }));
  const rest = {}; es.filter(e => !onMain.includes(e)).forEach(e => { (rest[sig(e)] = rest[sig(e)] || []).push(e); });
  Object.values(rest).forEach(sub => out.push(mk(sub, { q: sub[0].c.q ?? '', min: sub[0].c.p ?? '', add: '', minDays: String(sub.length), addDays: '0', d: sub[0].c.d ?? '' })));
  return out;
}
/* the numbers a copied ticket line was made with; if they no longer match, someone changed the line on the ticket by hand */
/* what an item's entries on one report day looked like when copied (quantity | price | discount of each) */
const daySigOf = es => es.map(x => [num(x.c.q) ?? '', num(x.c.p) ?? '', num(x.c.d) || 0].join('|')).sort().join(';');
const genSig = l => [l.q, l.min, l.add, l.minDays, l.addDays, l.d].map(v => { const n = num(v); return n == null ? '' : String(n); }).join('|');
/* daily cost lines -> field ticket lines.
   For each item (serial number first, then description) the ticket carries lines built from its daily entries; fromDays
   records which report days they cover. Copying a set of days rebuilds only the items those days touch, from the daily
   entries on every day the item already covers plus the chosen days — so a day already on the ticket only brings over
   what was added, changed or deleted on it, and an unchanged item is left exactly as it is (PO, tax, wording kept). */
/* report days already on the ticket that were added to, changed or had lines deleted since they were copied */
function changedDays(days, lines) {
  const out = new Set(), on = ticketDays(days, lines), dk = (d, i) => d.date || '#' + i;
  const derived = (lines || []).filter(l => Array.isArray(l.fromDays) && l.fromDays.length);
  (days || []).forEach((d, i) => {
    if (!on.has(i)) return; const k = dk(d, i);
    const es = (d.costs || []).filter(chargeable).map(c => ({ c }));
    const items = []; es.forEach(e => { let g = items.find(g => sameItem(g[0].c, e.c)); if (!g) items.push(g = []); g.push(e); });
    for (const g of items) {
      const ls = derived.filter(l => sameItem({ sn: l.item, desc: l.desc }, { sn: g[0].c.sn, desc: g[0].c.desc }));
      if (!ls.some(l => l.fromDays.includes(k))) { if (!(lines || []).some(l => !Array.isArray(l.fromDays) && sameItem({ sn: l.item, desc: l.desc }, { sn: g[0].c.sn, desc: g[0].c.desc }) && l.start && l.stop && d.date >= l.start && d.date <= l.stop)) { out.add(i); return; } continue; }
      const snap = ls.map(l => l.daySig && l.daySig[k]).find(v => v != null);
      if (snap == null) { const r = mergeDailyCosts(days, lines, { days: [i] }); if (r.added + r.merged + r.removed) { out.add(i); return; } continue; }
      if (snap !== daySigOf(g)) { out.add(i); return; }
    }
    if (derived.some(l => l.fromDays.includes(k) && !items.some(g => sameItem({ sn: l.item, desc: l.desc }, { sn: g[0].c.sn, desc: g[0].c.desc })))) out.add(i);
  });
  return out;
}
function mergeDailyCosts(days, lines, opt = {}) {
  const split = opt.split || new Set();   /* group numbers the user chose to keep as new line items */
  const pick = opt.days ? new Set(opt.days) : new Set((days || []).map((d, i) => i));
  const dk = x => x.date || '#' + x.di, keyOf = i => (days[i] && days[i].date) || '#' + i;
  const S = new Set([...pick].map(keyOf));
  const groups = [];
  (days || []).forEach((day, di) => (day.costs || []).filter(chargeable).forEach(c => {
    const e = { c, date: day.date || '', di };
    let g = groups.find(g => g.items.some(x => sameItem(x.c, c)));
    if (!g) groups.push(g = { items: [] });
    g.items.push(e);
  }));
  let out = (lines || []).filter(l => String(l.desc ?? '').trim() || num(l.q) != null || String(l.item ?? '').trim()).map(l => ({ ...l }));
  const before = ticketCalc({ lines: out }).subtotal;
  const derived = l => Array.isArray(l.fromDays) && l.fromDays.length > 0;
  let added = 0, merged = 0, removed = 0; const matches = [], checks = [], handled = new Set();
  const lineTot = ls => sum(ls.map(tktLine).filter(Boolean).map(r => r.tot));
  groups.forEach((g, gi) => {
    const sn = g.items.map(x => String(x.c.sn ?? '').trim()).find(Boolean) || '', desc = g.items.map(x => String(x.c.desc ?? '').trim()).find(Boolean) || '';
    const mine = out.filter(l => sameItem({ sn: l.item, desc: l.desc }, { sn, desc }));
    const D = mine.filter(derived), legacy = [];
    /* lines without a day record (typed by hand, or copied before days were recorded):
       no price yet -> the copy fills it in; priced and matching the daily money for the days inside its dates -> taken over;
       anything else is left alone and its days are not charged again */
    mine.filter(l => !derived(l)).forEach(l => {
      if (!tktLine(l)) { l.fromDays = []; D.push(l); return; }
      const inR = g.items.filter(x => l.start && l.stop && x.date && x.date >= l.start && x.date <= l.stop);
      if (inR.length && Math.abs(cents(sum(inR.map(x => lineAmt(x.c)).filter(v => v != null))) - (tktLine(l) || { tot: 0 }).tot) < 0.015) { l.fromDays = [...new Set(inR.map(dk))]; l.gen = genSig(l); D.push(l); }
      else legacy.push(l);
    });
    D.forEach(l => handled.add(l));
    const covered = new Set(D.flatMap(l => l.fromDays));
    const legacyHas = k => legacy.some(l => l.start && l.stop && !k.startsWith('#') && k >= l.start && k <= l.stop);
    const touched = g.items.some(x => S.has(dk(x))) || [...covered].some(k => S.has(k));
    if (!touched) return;
    /* the days this item's ticket lines should carry: the days it already covers plus the chosen days (not days an older hand-made line covers) */
    const T = new Set([...covered, ...S].filter(k => !legacyHas(k)));
    const E = g.items.filter(x => T.has(dk(x))).sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.di - b.di);
    const want = sum(E.map(x => lineAmt(x.c)).filter(v => v != null));
    const keep = D[0] || legacy[0] || null, base = { item: keep && String(keep.item ?? '').trim() ? keep.item : sn, desc: keep && String(keep.desc ?? '').trim() ? keep.desc : desc, po: keep ? keep.po || '' : '', tax: keep ? !!keep.tax : false };
    let N = split.has(gi)
      ? E.map(x => ({ q: x.c.q ?? '', item: base.item, desc: base.desc, po: base.po, tax: base.tax, min: x.c.p ?? '', add: '', start: x.date || '', stop: x.date || '', minDays: '1', addDays: '0', d: x.c.d ?? '', fromDays: [dk(x)] }))
      : itemLines(E, base);
    const sigs = {}; [...new Set(E.map(dk))].forEach(k => { sigs[k] = daySigOf(E.filter(x => dk(x) === k)); });
    N.forEach(l => { l.gen = genSig(l); l.daySig = sigs; handled.add(l); });
    const handEdited = D.some(l => l.gen && genSig(l) !== l.gen);
    /* unchanged? keep the ticket lines exactly as they are */
    const same = N.length === D.length && N.every((l, k) => genSig(l) === genSig(D[k]) && JSON.stringify([...l.fromDays].sort()) === JSON.stringify([...D[k].fromDays].sort()));
    const fresh = E.filter(x => !covered.has(dk(x))).length, newDays = [...new Set(E.map(dk))].filter(k => !covered.has(k)).length;
    if ((E.length > 1 || D.length || legacy.length) && (!same || split.has(gi))) matches.push({ key: gi, sn, desc, entries: E.length, days: new Set(E.map(dk)).size, fresh, newDays, onTicket: D.length + legacy.length > 0, changed: D.length > 0 && !same, handEdited, qty: new Set(E.map(x => num(x.c.q))).size > 1 && new Set(E.map(x => num(x.c.p))).size === 1 });
    if (same && !split.has(gi)) { D.forEach(l => { if (JSON.stringify(l.daySig || {}) !== JSON.stringify(sigs)) l.daySig = sigs; }); checks.push({ key: gi, sn, desc, want: cents(want), got: cents(lineTot(D)), ok: Math.abs(cents(want) - cents(lineTot(D))) < 0.015 }); return; }
    /* replace this item's copied lines where the first one sat, so the ticket order stays put */
    const at = D.length ? out.indexOf(D[0]) : out.length;
    out = out.filter(l => !D.includes(l)); out.splice(Math.min(at, out.length), 0, ...N);
    if (!D.length) added += N.length; else if (!N.length) removed += D.length; else { merged++; if (N.length > D.length) added += N.length - D.length; if (N.length < D.length) removed += D.length - N.length; }
    checks.push({ key: gi, sn, desc, want: cents(want), got: cents(lineTot(N)), ok: Math.abs(cents(want) - cents(lineTot(N))) < 0.015 });
  });
  /* copied lines whose item is gone from the daily reports altogether: drop them when all their days are being copied again */
  out.filter(l => derived(l) && !handled.has(l) && l.fromDays.every(k => S.has(k))).forEach(l => { out = out.filter(x => x !== l); removed++; });
  const after = ticketCalc({ lines: out }).subtotal;
  const bad = checks.filter(c => !c.ok);
  const dailyNow = cents(sum(checks.map(c => c.want))), ticketNow = cents(sum(checks.map(c => c.got)));
  const check = { daily: dailyNow, ticket: ticketNow, change: cents(after - before), items: checks, bad, ok: !bad.length };
  return { lines: out, added, merged, removed, groups: groups.length, matches, check };
}
/* ---------- dispatch log ----------
   Header fields that ARE the job setup fields (one value, edited from either place). The rest of the log lives in data.dl. */
const DL_GI = ['customer', 'lease', 'well', 'county', 'state', 'start', 'dayCo', 'coPhone', 'afe', 'field', 'rig', 'ticket', 'shipVia', 'workString', 'collars', 'hole', 'daySup'];
/* a dispatcher saving only the dispatch log: take everything else from the saved workbook */
function dispatchOnly(saved, incoming) {
  const out = JSON.parse(JSON.stringify(saved || {})); out.gi = out.gi || {};
  out.dl = incoming && incoming.dl ? incoming.dl : out.dl;
  DL_GI.forEach(k => { if (incoming && incoming.gi && k in incoming.gi) out.gi[k] = incoming.gi[k]; });
  if (incoming && incoming.mods && 'dl' in incoming.mods) { out.mods = out.mods || {}; out.mods.dl = incoming.mods.dl; }
  return out;
}
/* the OD written in a description: 4-5/8" OD, 3.625 OD, 2 1/16" OD */
function odFromDesc(s) {
  const m = /(\d+(?:\.\d+)?)(?:\s*[- ]\s*(\d+)\s*\/\s*(\d+))?\s*(?:"|''|in\.?)?\s*O\.?D\b/i.exec(String(s || '')); if (!m) return '';
  const v = +m[1] + (m[2] ? +m[2] / +m[3] : 0); return v > 0 && v < 40 ? String(+v.toFixed(4)) : '';
}
/* smallest ID and largest OD among the tools going out (what has to pass through / what can be fished) */
function dlSizes(tools) {
  const ids = (tools || []).map(t => num(t.id)).filter(v => v != null && v > 0), ods = (tools || []).flatMap(t => [num(t.od), num(t.fnOd)]).filter(v => v != null && v > 0);
  return { minId: ids.length ? Math.min(...ids) : null, maxOd: ods.length ? Math.max(...ods) : null };
}
const riskOf = s => { const l = num(s.l), e = num(s.e), c = num(s.c); return l && e && c ? l * e * c : null; };

if (typeof module !== 'undefined') module.exports = { DL_GI, dispatchOnly, odFromDesc, dlSizes, serialConflicts, descAlike, chargeable, changedDays, moveWorkDates, remapDates, ticketDays, sameItem, sortActs, tallyHeads, reverseTally, FTS_OUT, ftsStatus, mergeDailyCosts, utilization, districtUtil, personJobDays, workedDays, creditWork, jobDates, jobRunningTotal, num, sum, lineAmt, tktLine, ticketCalc, migrateTicket, jobSummary, cents, dailyTotals, ticketTotals, plugStats, ctStats, tallyCalc, bhaCalc, bha2Calc, cap, annCap, riskOf };

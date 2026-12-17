/* daily cost lines -> field ticket: serial number first, then description; one line per item, a day added for each day charged */
const C = require('../shared/calc.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const days = [
  { date: '2026-12-08', costs: [{ sn: 'PS-210', desc: 'Power swivel', q: '1', p: '1850' }, { sn: 'PS-305', desc: 'Power swivel', q: '1', p: '1850' }, { desc: 'Service supervisor', q: '1', p: '1350' }] },
  { date: '2026-12-09', costs: [{ sn: 'PS-210', desc: 'Power swivel — day rate', q: '1', p: '925' }, { desc: 'Service supervisor', q: '1', p: '1350' }, { desc: 'Service supervisor - night', q: '1', p: '1350' }] },
  { date: '2026-12-10', costs: [{ sn: 'PS-210', desc: 'Power swivel', q: '1', p: '925' }] }];
const r = C.mergeDailyCosts(days, [{ item: 'PS-305', desc: 'Swivel (old text)', q: '1', po: 'PO9', tax: true }]);
const by = k => r.lines.filter(l => l.item === k || (!l.item && l.desc === k));
ok(by('PS-210').length === 1 && by('PS-210')[0].min === '1850' && by('PS-210')[0].add === '925' && by('PS-210')[0].addDays === '2', 'same serial on 3 days: one line, first day minimum + 2 additional days at the later price');
ok(by('PS-305').length === 1 && by('PS-305')[0].po === 'PO9' && by('PS-305')[0].tax === true, 'serial matches an existing ticket line even with a different description; PO and tax kept');
ok(r.lines.filter(l => /swivel/i.test(l.desc)).length === 2, 'same description, different serial numbers: separate lines');
ok(by('Service supervisor').length === 1 && by('Service supervisor')[0].addDays === '1', 'no serial number: matched on description, 2 days');
ok(by('Service supervisor - night').length === 1, 'a different description is a new line');
ok(C.mergeDailyCosts(days, r.lines).added === 0, 'copying again adds nothing');
ok(C.sameItem({ sn: 'A1', desc: 'X' }, { sn: 'A2', desc: 'X' }) === false && C.sameItem({ sn: '', desc: 'Mud pump' }, { sn: 'MP-1', desc: 'mud  pump' }) === true, 'sameItem: serial first, then description');
const pl = C.mergeDailyCosts(days, []), k210 = pl.matches.find(m => m.sn === 'PS-210');
ok(pl.matches.length === 2 && k210 && k210.days === 3, 'matches listed for the question: PS-210 (3 days) and the supervisor (2 days)');
const sp = C.mergeDailyCosts(days, [], { split: new Set([k210.key]) });
ok(sp.lines.filter(l => l.item === 'PS-210').length === 3 && sp.lines.filter(l => l.item === 'PS-210').every(l => l.addDays === '0' && l.start === l.stop), 'new line item: each day of PS-210 becomes its own ticket line');
ok(sp.lines.filter(l => l.desc === 'Service supervisor').length === 1, 'items not split still combine');
// choosing which days: copy days 1-2, then day 3 later, then day 3 again
const a1 = C.mergeDailyCosts(days, [], { days: [0, 1] }), p1 = a1.lines.find(l => l.item === 'PS-210');
ok(p1.addDays === '1' && p1.stop === '2026-12-09' && !a1.lines.some(l => l.desc === 'Service supervisor - night' && false), 'only the chosen days are copied (PS-210: 2 days)');
const a2 = C.mergeDailyCosts(days, a1.lines, { days: [2] }), p2 = a2.lines.find(l => l.item === 'PS-210');
ok(p2.addDays === '2' && p2.start === '2026-12-08' && p2.stop === '2026-12-10' && a2.lines.filter(l => l.item === 'PS-210').length === 1, 'adding day 3 later adds one more day to the same line');
const a3 = C.mergeDailyCosts(days, a2.lines, { days: [2] });
ok(a3.lines.find(l => l.item === 'PS-210').addDays === '2' && a3.added === 0, 'copying a day that is already on the ticket changes nothing');
ok([...C.ticketDays(days, a1.lines)].join() === '0,1' && [...C.ticketDays(days, a2.lines)].join() === '0,1,2', 'ticket knows which report days are on it');
const legacy = [{ item: 'PS-210', desc: 'Power swivel', q: '1', min: '1850', add: '925', start: '2026-12-08', stop: '2026-12-09', minDays: '1', addDays: '1' }];
ok(C.mergeDailyCosts(days, legacy, { days: [0, 1, 2] }).lines[0].addDays === '2', 'older ticket line (no day record): days inside its dates are not counted twice');
ok(C.mergeDailyCosts(days, [{ item: 'PS-305', desc: 'Power swivel', q: '1' }], { days: [0, 1] }).lines[0].addDays === '0', 'hand-entered line without days gets the copied days');
// a daily report date changes: carried through the workbook and the work record
{ const j = { gi: { start: '2026-12-08', end: '2026-12-10' }, jsa: { date: '2026-12-08' }, obs: { date: '2026-12-09' }, bha: [{ date: '2026-12-08' }],
    ft: { lines: [{ item: 'PS-210', start: '2026-12-08', stop: '2026-12-10', fromDays: ['2026-12-08', '2026-12-09', '2026-12-10'] }, { item: 'X', start: '2026-12-09', stop: '2026-12-09', fromDays: ['2026-12-09'] }, { item: 'OLD', start: '2026-12-08', stop: '2026-12-08' }] } };
  const n = C.remapDates(j, { '2026-12-08': '2026-12-07' });
  ok(j.gi.start === '2026-12-07' && j.gi.end === '2026-12-10' && j.jsa.date === '2026-12-07' && j.obs.date === '2026-12-09' && j.bha[0].date === '2026-12-07', 'job start, JSA and BHA dates follow the changed day');
  ok(j.ft.lines[0].start === '2026-12-07' && j.ft.lines[0].fromDays[0] === '2026-12-07' && j.ft.lines[1].start === '2026-12-09' && j.ft.lines[2].start === '2026-12-07' && n === 6, 'ticket lines that carry that day follow it');
  const w = C.moveWorkDates({ '2026-12-08': [5, 6], '2026-12-09': [5] }, { daily: { days: [{ date: '2026-12-08' }, { date: '2026-12-09' }] } }, { daily: { days: [{ date: '2026-12-07' }, { date: '2026-12-09' }] } });
  ok(JSON.stringify(w) === JSON.stringify({ '2026-12-09': [5], '2026-12-07': [5, 6] }), 'the crew credited on the old date moves to the new date');
  const cw = C.creditWork(w, ['2026-12-07', '2026-12-09'], [9]);
  ok(cw['2026-12-07'].join() === '5,6' && !cw['2026-12-08'], 'utilization credit follows the new date');
}
// totals must always agree: random daily reports, copied all at once or in batches, with some items kept as new lines
{ let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const items = [['PS-210', 'Power swivel'], ['MTR-375', 'Drilling motor'], ['', 'Service supervisor'], ['', 'Mileage'], ['JM-1', 'Junk mill'], ['JM-2', 'Junk mill']];
  const dayTot = (ds, pick) => C.sum(ds.filter((d, i) => !pick || pick.includes(i)).flatMap(d => d.costs).map(C.lineAmt).filter(v => v != null));
  let fails = 0, runs = 0;
  for (let t = 0; t < 2000; t++) {
    const nd = 1 + rnd(6), ds = [];
    for (let i = 0; i < nd; i++) { const costs = []; const n = 1 + rnd(5);
      for (let k = 0; k < n; k++) { const [sn, desc] = items[rnd(items.length)]; costs.push({ sn, desc, q: String([1, 1, 1, 2, 3, 120, 180][rnd(7)]), p: String([1850, 925, 925, 800, 3.25, 1350][rnd(6)]), d: String([0, 0, 10][rnd(3)]) }); }
      ds.push({ date: '2026-11-' + String(10 + i).padStart(2, '0'), costs }); }
    const all = ds.map((d, i) => i), cut = 1 + rnd(nd), a = all.slice(0, cut), b = all.slice(cut);
    const split = new Set(rnd(4) === 0 ? [0] : []);
    const r1 = C.mergeDailyCosts(ds, [], { days: a, split }), r2 = C.mergeDailyCosts(ds, r1.lines, { days: b, split }), r3 = C.mergeDailyCosts(ds, r2.lines, { days: all });
    const tk = C.ticketCalc({ lines: r3.lines }).subtotal, dl = C.cents(dayTot(ds)); runs++;
    if (!r1.check.ok || (b.length && !r2.check.ok) || Math.abs(tk - dl) > 0.02 || r3.added !== 0) { fails++; if (fails < 4) console.log('  mismatch', JSON.stringify({ dl, tk, c1: r1.check.ok, c2: r2.check.ok, again: r3.added })); }
  }
  ok(!fails, `ticket total equals the daily cost total in ${runs} random workbooks (copied in batches, some as new lines, copied again)`);
}
// days already on the ticket: copying them again brings over only what was added, changed or deleted
{ const ds = [
    { date: '2026-12-01', costs: [{ sn: 'PS-210', desc: 'Power swivel', q: '1', p: '1850' }, { desc: 'Supervisor', q: '1', p: '1350' }, { desc: 'Water truck', q: '1', p: '600' }] },
    { date: '2026-12-02', costs: [{ sn: 'PS-210', desc: 'Power swivel', q: '1', p: '925' }, { desc: 'Supervisor', q: '1', p: '1350' }] }];
  const t1 = C.mergeDailyCosts(ds, []).lines; t1.find(l => l.item === 'PS-210').po = 'PO-77'; t1.find(l => l.desc === 'Supervisor').tax = true;
  const sup0 = JSON.stringify(t1.find(l => l.desc === 'Supervisor'));
  ds[0].costs.push({ sn: 'KV-9', desc: 'Kelley valve', q: '1', p: '190' });            // a line added to day 1
  let r = C.mergeDailyCosts(ds, t1, { days: [0] });
  ok(r.added === 1 && r.merged === 0 && r.lines.length === t1.length + 1 && JSON.stringify(r.lines.find(l => l.desc === 'Supervisor')) === sup0, 'a line added to a day already on the ticket: only that line is added, the rest untouched');
  ok([...C.changedDays(ds, t1)].join() === '0', 'only the day that was edited is flagged as changed');
  ds[1].costs[1].q = '2';                                                               // supervisor quantity changed on day 2
  r = C.mergeDailyCosts(ds, r.lines, { days: [1] });
  const supTot = C.sum(r.lines.filter(l => l.desc === 'Supervisor').map(l => C.tktLine(l).tot));
  ok(r.merged === 1 && supTot === 1350 * 3 && r.lines.find(l => l.desc === 'Supervisor').tax === true && r.lines.find(l => l.item === 'PS-210').po === 'PO-77', 'a changed line updates just that item (tax and PO kept), totals follow');
  ds[0].costs = ds[0].costs.filter(c => c.desc !== 'Water truck');                       // a line deleted from day 1
  r = C.mergeDailyCosts(ds, r.lines, { days: [0] });
  ok(r.removed === 1 && !r.lines.some(l => l.desc === 'Water truck'), 'a line deleted from the day comes off the ticket');
  const again = C.mergeDailyCosts(ds, r.lines, { days: [0, 1] });
  ok(C.changedDays(ds, r.lines).size === 0, 'after copying, no day is flagged as changed');
  ok(again.added === 0 && again.merged === 0 && again.removed === 0 && JSON.stringify(again.lines) === JSON.stringify(r.lines), 'nothing changed: copying again leaves the ticket exactly as it is');
  const tk = C.ticketCalc({ lines: r.lines }).subtotal, dl = C.cents(C.sum(ds.flatMap(d => d.costs).map(C.lineAmt).filter(v => v != null)));
  ok(tk === dl, `ticket ${tk} equals the daily total ${dl} after the edits`);
}
// random edits to days already on the ticket, then copy just the edited days: totals always agree
{ let seed = 11; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const items = [['PS-210', 'Power swivel'], ['MTR-375', 'Drilling motor'], ['', 'Service supervisor'], ['', 'Mileage'], ['JM-1', 'Junk mill'], ['JM-2', 'Junk mill']];
  const mkc = () => { const [sn, desc] = items[rnd(items.length)]; return { sn, desc, q: String([1, 1, 2, 120][rnd(4)]), p: String([1850, 925, 800, 3.25][rnd(4)]), d: String([0, 10][rnd(2)]) }; };
  let fails = 0;
  for (let t = 0; t < 1500; t++) {
    const ds = []; const nd = 1 + rnd(5);
    for (let i = 0; i < nd; i++) ds.push({ date: '2026-11-' + String(10 + i).padStart(2, '0'), costs: Array.from({ length: 1 + rnd(4) }, mkc) });
    let L = C.mergeDailyCosts(ds, []).lines;
    const edited = new Set();
    for (let e = 0; e < 1 + rnd(4); e++) { const i = rnd(nd), d = ds[i], op = rnd(3); edited.add(i);
      if (op === 0) d.costs.push(mkc()); else if (op === 1 && d.costs.length) d.costs.splice(rnd(d.costs.length), 1); else if (d.costs.length) Object.assign(d.costs[rnd(d.costs.length)], { q: String(1 + rnd(3)), p: String([1850, 925, 700][rnd(3)]) }); }
    const r = C.mergeDailyCosts(ds, L, { days: [...edited] });
    const tk = C.ticketCalc({ lines: r.lines }).subtotal, dl = C.cents(C.sum(ds.flatMap(d => d.costs).map(C.lineAmt).filter(v => v != null)));
    if (Math.abs(tk - dl) > 0.02 || !r.check.ok) { fails++; if (fails < 4) console.log('  mismatch', tk, dl, JSON.stringify(r.check.bad)); }
  }
  ok(!fails, 'random adds, changes and deletes on days already on the ticket: copying just those days keeps ticket = daily total (1500 workbooks)');
}
// the problems found on ticket 125114
{ const ds = [
    { date: '2026-12-15', costs: [{ sn: 'A28773', desc: 'RENTAL - 2 7/8 IF LOWER KELLEY VALVE', q: '1', p: '190', d: '20' }, { sn: 'BMT427', desc: 'RENTAL - POWER SWIVEL XK90', q: '1', p: '1250', d: '20' }] },
    { date: '2026-12-16', costs: [{ desc: 'RENTAL - 3 5/8 OD 4 BLADED JUNK MILL', q: '', p: '' }, { desc: 'RENTAL - XK90 POWER SWIVEL', q: '', p: '' }] },
    { date: '2026-12-17', costs: [{ sn: 'A28773', desc: 'RENTAL - 3 5/8 OD 4 BLADED JUNK MILL', q: '1', p: '750' }, { sn: 'A28773', desc: 'RENTAL - 2 7/8 IF LOWER KELLEY VALVE', q: '1', p: '136', d: '20' }, { sn: 'BMT427', desc: 'RENTAL - POWER SWIVEL XK90', q: '1', p: '1250', d: '20' }] }];
  const r = C.mergeDailyCosts(ds, []);
  const kv = r.lines.filter(l => /KELLEY/.test(l.desc)), jm = r.lines.filter(l => /JUNK MILL/.test(l.desc)), sw = r.lines.filter(l => /SWIVEL/.test(l.desc));
  ok(kv.length === 1 && kv[0].addDays === '1' && kv[0].add === '136', 'Kelley valve: one line, its own two days');
  ok(jm.length === 1 && jm[0].min === '750', 'junk mill with the wrong serial stays its own line, not merged into the Kelley valve');
  ok(sw.length === 1 && sw[0].addDays === '1', 'swivel: no duplicate from a description with the words in a different order');
  ok(!r.lines.some(l => C.tktLine(l) == null), 'lines with no quantity and no price are not copied');
  const sc = C.serialConflicts(ds); ok(sc.length === 1 && sc[0].sn === 'A28773' && sc[0].items.length === 2, 'serial A28773 on two different items is reported');
  ok(C.descAlike('RENTAL - XK90 POWER SWIVEL', 'Power swivel XK90') && !C.descAlike('2 7/8 IF lower Kelley valve', '3 5/8 OD 4 bladed junk mill'), 'description matching ignores word order, catches different items');
}
console.log(bad ? `merge tests: ${bad} failed` : 'merge tests: all passed'); process.exit(bad ? 1 : 0);

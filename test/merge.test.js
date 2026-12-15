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
console.log(bad ? `merge tests: ${bad} failed` : 'merge tests: all passed'); process.exit(bad ? 1 : 0);

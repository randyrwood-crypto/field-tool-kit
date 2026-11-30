/* The attached BTA ticket 124532, line by line: our math must give the same subtotal, discountable charges and discount. */
const C = require('../shared/calc.js');
const L = (q, min, add, md, ad, disc) => ({ q, min, add, minDays: md, addDays: ad, d: disc });
const lines = [L(1,1850,1850,1,1,10),L(1,385,385,1,1,10),L(1,2500,2500,1,1,0),L(1,93.75,93.75,1,1,10),L(1,1800,1800,1,1,0),L(1,93.75,93.75,1,1,10),L(1,62.5,62.5,1,1,10),L(1,62.5,62.5,1,1,10),L(1,500,500,1,1,10),L(1,2800,1800,1,1,0),L(1,1000,0,1,0,0),
  L(1,4692.86,0,1,0,0),L(1,750,400,1,1,10),L(1,187.5,0,1,0,0),L(1,1153.10,0,1,0,0),L(1,637,0,1,0,0),L(1,385,0,1,0,10),L(1,385,0,1,0,10),L(1,1947.40,0,1,0,0),L(2,315,0,1,0,10),L(2,125,0,1,0,10),L(4,125,0,1,0,10),L(103,36,0,1,0,10),L(12,90,0,1,0,10),L(12,75,0,1,0,10),L(2,390,0,1,0,10),L(1,320,0,1,0,10),
  L(1,390,0,1,0,10),L(3,315,0,1,0,10),L(1,945.10,0,1,0,0),L(326,7,0,1,0,0),L(1,325,0,1,0,0),L(1,842.72,0,1,0,0)];
const lineTotals = [3330,693,5000,168.75,3600,168.75,112.5,112.5,900,4600,1000,4692.86,1035,187.5,1153.1,637,346.5,346.5,1947.4,567,225,450,3337.2,972,810,702,288,351,850.5,945.1,2282,325,842.72];
const t = C.ticketCalc({ lines }); let t2;
let bad = 0;
t.rows.forEach((r, i) => { if (Math.abs(r.tot - lineTotals[i]) > 0.005) { bad++; console.log('line', i + 1, r.tot, lineTotals[i]); } });
const chk = (k, v) => { const ok = Math.abs(t[k] - v) < 0.005; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + k.padEnd(13), t[k], 'ticket says', v); };
chk('subtotal', 42978.88); chk('gross', 44730.68); chk('discountable', 17518.00); chk('discount', 1751.80);
t2 = C.ticketCalc({ lines: lines.map((l, i) => ({ ...l, tax: ![5, 13, 14, 25, 28, 30, 31, 32].includes(i) })), taxRate: '8.25' }); console.log('with 8.25% on the taxed lines: tax', t2.tax, 'due', t2.due, '(ticket: 3,008.55 / 45,987.43)'); console.log('net before tax', t.subtotal, ' | ticket tax 3,008.55 / amount due 45,987.43 -> taxable base at 8.25% would be', (3008.55 / 0.0825).toFixed(2));
console.log(bad ? bad + ' mismatches' : 'all 33 lines + totals match');
process.exitCode = bad ? 1 : 0;

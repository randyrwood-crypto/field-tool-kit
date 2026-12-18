/* ---------- printable output: one model, two renderers (print-ready HTML and PDF) ---------- */
function sections(j, keys, opt = {}) {
  const g = j.gi, S = [];
  const head4 = () => ({ kv: [['Customer', g.customer], ['Ticket #', g.ticket], ['Lease / well', jobName(j)], ['Rig', g.rig], ['County / state', [g.county, g.state].filter(Boolean).join(', ')], ['AFE / PO', g.afe], ['Company man', g.dayCo], ['Supervisor', g.daySup]], cols: 4 });
  const sec = (title, sub, blocks, land) => S.push({ title, sub: sub || '', blocks, land: !!land });
  const T = (head, rows, o = {}) => ({ t: { head, rows: rows.map(r => r.map(c => c == null ? '' : String(c))), num: o.num || [], foot: o.foot || [], fills: o.fills || null } });
  const pct = d => num(d) ? d + '%' : '';
  if (keys.includes('setup')) sec('General information', 'Job setup', [{ kv: GI_L.concat(GI_R).filter(x => typeof x !== 'string').map(x => [x[1], x[2] === 'date' ? usDate(g[x[0]]) : g[x[0]]]), cols: 4 }]);
  if (keys.includes('dl') && j.dl) {
    /* dispatch log / product removal record — landscape like the paper form */
    const d = j.dl, pipe = (j.tally && j.tally.pipe) || {}, w = ((j.bha || [])[0] || {}).well || {};
    const dt = v => { const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(v || ''); if (!m) return v || ''; const h = +m[2]; return `${usDate(m[1])} ${h % 12 || 12}:${m[3]} ${h < 12 ? 'AM' : 'PM'}`; };
    const tbg = d.tbg || [pipe.tbgOd && pipe.tbgOd + '"', pipe.tbgWt && pipe.tbgWt + '#', pipe.tbgThread].filter(Boolean).join(' ');
    const tools = (d.tools || []).filter(t => ['q', 'sn', 'desc', 'id', 'od', 'len'].some(k => String(t[k] ?? '').trim()));
    const sz = dlSizes(tools), f = v => v == null ? '' : String(+(+v).toFixed(3));
    sec('Dispatch log sheet / product removal record', 'Fishing & thru-tubing', [
      { kv: [['Date & time of call', dt(d.callAt)], ['Customer name', g.customer], ['Lease & well #', [g.lease, g.well].filter(Boolean).join(' ')], ['County / parish', g.county], ['State', g.state], ['Start date', usDate(g.start)],
        ['Customer rep', g.dayCo], ['Customer PO / AFE / network #', g.afe], ['Field', g.field], ['Rig', g.rig], ['DT number', g.ticket], ['Customer rep phone', g.coPhone],
        ['Trucking company', g.shipVia], ['Ship date / time', dt(d.shipAt)], ['Comments', d.comments], ['Directions / coordinates', d.directions],
        ['CSG / OH size & wt', g.hole], ['TBG size & wt', tbg], ['Workstring size, wt, connection', g.workString], ['Drill collar size', g.collars], ['Washpipe size & wt', d.washpipe],
        ['CSG drift ID', d.drift || w.csgId || pipe.csgId], ['TBG upset OD', d.upset], ['TBG collar / tool jt OD', d.collarOd],
        ['Inspection #1 (warehouse)', d.insp1], ['Inspection #2 (ops coord / manager)', d.insp2], ['Inspection #3 (FTS running job)', d.insp3 || g.daySup]], cols: 4 },
      { kv: [['Min. restriction (BHA must pass through) — MIN ID', f(num(d.minId) ?? sz.minId)], ['Maximum fishable OD — MAX OD', f(num(d.maxOd) ?? sz.maxOd)]], cols: 4 },
      T(['Qty', 'Serial number', 'Description', 'ID', 'OD', 'GR', 'FN OD', 'FN len', 'Length', '1st', '2nd', '3rd', 'Checked back in', 'Used?'],
        tools.concat(Array(Math.max(0, 9 - tools.length)).fill({})).map(t => [t.q, t.sn, t.desc, t.id, t.od, t.gr, t.fnOd, t.fnLen, t.len, t.i1, t.i2, t.i3, usDate(t.back), t.used]), { num: [0, 3, 4, 6, 7, 8] }),
      { kv: [['Dispatched by (signature)', d.signName], ['Date', usDate(d.signDate)]], cols: 4 }], true);
  }
  if (keys.includes('daily')) {
    const tot = dailyTotals(j.daily);
    j.daily.days.forEach((d, i) => {
      if (opt.day != null && opt.day !== i) return;
      const acts = sortActs(d.acts).acts.filter(a => a.txt || a.t), costs = (d.costs || []).filter(c => c.desc || num(c.q) != null);
      const act = j.daily.detail
        ? T(['Time', 'Circ psi', 'WH psi', 'Pump bpm', 'Return bpm', 'N2 scfm', 'WOB', 'Operations & remarks'], acts.map(a => [a.t, a.cp, a.wp, a.pr, a.rr, a.n2, a.wob, a.txt]), { num: [1, 2, 3, 4, 5, 6] })
        : T(['Time', 'Job activity'], acts.map(a => [a.t, a.txt]));
      sec('Daily job report - day ' + (i + 1), [usDate(d.date), d.by || g.daySup].filter(Boolean).join(' · '), [head4(), { h: 'Job activity' }, act, { h: 'Daily cost estimate' },
        T(['Serial #', 'Tool description', 'Qty', 'Price ea.', 'Disc.', 'Total'], costs.map(c => [c.sn, c.desc, c.q, money(num(c.p)), pct(c.d), money(lineAmt(c))]), { num: [2, 3, 4, 5], foot: [['Today\'s estimated cost', money(tot[i].today)], ['Previous totaled estimate', money(tot[i].prev)], ['Total accumulated estimate', money(tot[i].acc), 1]] }),
        { sig: 'Service rep: ______________________________      Company rep: ______________________________' }]);
    });
  }
  if (keys.includes('ft')) S.push({ ticket: tkModel(j) });
  if (keys.includes('tc')) sec('Standard terms and conditions', coName(), [{ terms: 1 }, { sig: 'Customer signature: ________________________________' }]);
  const mill = (rows, isCt) => {
    const s = isCt ? ctStats(rows) : plugStats(rows), r = rows.filter(x => num(x.tag) != null || num(x.dt) != null), diff = x => num(x.set) != null && num(x.tag) != null ? f1(num(x.set) - num(x.tag)) : '';
    const tb = isCt ? T(['#', 'Time', 'Set ft', 'Tag ft', 'Diff', 'Min', 'Circ psi', 'RI wt', 'PU wt', 'WH psi', 'Pump', 'Return', 'N2', 'WOB', 'Stalls', 'Sweep', 'Description / comments'], r.map(x => [x.n, x.time, x.set, x.tag, diff(x), x.dt, x.cp, x.ri, x.pu, x.wp, x.pr, x.rr, x.n2, x.wob, x.stalls, x.sweep, [x.desc, x.cm].filter(Boolean).join(' · ')]), { num: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] })
      : T(['#', 'Time', 'Tag ft', 'Min', 'Set ft', 'Diff', 'Torque', 'Circ psi', 'WH psi', 'Pump', 'Return', 'N2', 'WOB', 'RI wt', 'PU wt', 'RPM', 'Jt #', 'Comments'], r.map(x => [x.n, x.time, x.tag, x.dt, x.set, diff(x), x.trq, x.cp, x.wp, x.pr, x.rr, x.n2, x.wob, x.ri, x.pu, x.rpm, x.jt, x.cm]), { num: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] });
    sec(isCt ? 'CT milling log' : 'Plug milling log', r.length + ' plugs logged', [head4(), { kv: [['Min / max / avg mill time', `${f0(s.minDt)} / ${f0(s.maxDt)} / ${f1(s.avgDt)} min`], ['Total mill time', f0(s.totDt) + ' min'], ['Min / max / avg WOB', `${f1(s.minWob)} / ${f1(s.maxWob)} / ${f1(s.avgWob)}`], ['Avg depth difference', f2(s.avgOff) + ' ft'], ['Avg run-in / pick-up wt', `${f1(s.avgRi)} / ${f1(s.avgPu)}`], isCt ? ['Total stalls', f0(s.totStalls)] : ['Avg RPM / free swivel torque', `${f1(s.avgRpm)} / ${f0(s.avgTrq)}`]], cols: 4 }, tb], true);
  };
  if (keys.includes('plugs')) mill(j.plugs, false);
  if (keys.includes('ct')) mill(j.ct, true);
  if (keys.includes('tally')) {
    const t = j.tally, c = tallyCalc(t), p = t.pipe || {}, rows = (t.jts || []).map((x, i) => ({ x, i, r: c.rows[i] })).filter(o => o.r), tools = (t.tools || []).filter(x => x.desc || x.len);
    const b = [head4(), { kv: [['Tubing', [p.tbgOd && p.tbgOd + '" OD', p.tbgWt && p.tbgWt + '#/ft', p.tbgId && p.tbgId + '" ID', p.tbgGrade, p.tbgThread].filter(Boolean).join(' · ')], ['Casing', [p.csgOd && p.csgOd + '" OD', p.csgId && p.csgId + '" ID', p.csgSet && 'set @ ' + p.csgSet].filter(Boolean).join(' · ')], ['KB correction', (t.kb || '0') + ' ft'], ['Tools / BHA', f2(c.tools) + ' ft'], ['Total tubing / with tools', f2(c.tubing) + ' / ' + f2(c.withTools) + ' ft'], ['Depth (KB + tools + tubing)', f2(c.depth) + ' ft'], ['Joints / avg joint / avg stand', `${c.joints} / ${f2(c.avgJt)} / ${f2(c.avgStand)} ft`], ['Tbg / csg / annulus cap. (bbl/ft)', `${f2(c.capTbg, 5)} / ${f2(c.capCsg, 5)} / ${f2(c.annCsg, 5)}`]], cols: 4 }];
    if (tools.length) b.push({ h: 'Tools / BHA' }, T(['Tool', 'Length (ft)'], tools.map(x => [x.desc, x.len]), { num: [1], foot: [['Tools total', f2(c.tools)]] }));
    const th = tallyHeads(t), HLC = { y: '#FFF176', g: '#B9F6CA', p: '#FFC1E3' };
    b.push({ h: t.pooh ? 'Joints — pulling out of the hole (top joint first)' : 'Joints' }, T(['#', th[0].replace(' (ft)', ''), th[1], th[2], th[3], th[4], 'Notes'], rows.map(o => [o.i + 1, f2(num(o.x.len)), o.r.jt, o.r.left ?? '', f2(o.r.tub), f2(o.r.depth), o.x.note]), { num: [0, 1, 2, 3, 4, 5],
      fills: rows.map(o => { const h = o.x.hl; if (!h) return null; if (h.line) return { row: HLC[h.line] }; return { cells: { ...(h.len ? { 1: HLC[h.len] } : {}), ...(h.note ? { 6: HLC[h.note] } : {}) } }; }), foot: [['Total tubing', f2(c.tubing)], ['Depth (KB + tools + tubing)', f2(c.depth), 1]] }));
    sec('Tubing tally', c.joints + ' joints · ' + f2(c.tubing) + ' ft tubing', b);
  }
  if (keys.includes('bha')) j.bha.forEach((b, bi) => {
    if (opt.bha != null && opt.bha !== bi) return;
    migrateBha(b); const c = bha2Calc(b), w = b.well || {}, odMode = (j.bhaDraw || 'od') === 'od', order = b.tools.map((t, k) => k).reverse(), mo = c.maxOd || 1;
    sec('Bottom hole assembly (BHA) drawing', ['BHA ' + (b.name || ''), 'Run ' + (b.run || '-'), usDate(b.date), b.by ? 'Prepared by ' + b.by : ''].filter(Boolean).join(' · '), [
      { kv: [['Operator / customer', g.customer], ['Well name & no.', jobName(j)], ['Rig / unit', g.rig], ['Job / ticket', g.ticket], ['Field / lease', [g.field, g.lease].filter(Boolean).join(' / ')], ['County / state', [g.county, g.state].filter(Boolean).join(', ')], ['Hole / bit size (in)', w.hole], ['Casing OD / wt', [w.csgOd && w.csgOd + ' in', w.csgWt && w.csgWt + ' lb/ft'].filter(Boolean).join(' · ')], ['Casing ID / drift (in)', w.csgId], ['Mud weight (ppg)', w.mw], ['BHA bottom depth (ft MD)', w.bottom], ['Top of fish (ft MD)', w.tof], ['Workstring', [w.ws || g.workString, w.wsConn].filter(Boolean).join(' · ')], ['Fish / target', w.fish], ['Company rep.', g.dayCo], ['Service supervisor', b.by || g.daySup]], cols: 4 },
      { h: 'BHA components - item 1 is the bottom of the string' },
      { t: { head: ['Item', 'Drawing', 'Description', 'Serial no.', 'OD', 'ID', 'FN OD', 'FN len', 'Top conn.', 'Btm conn.', 'Length', 'Cum. len.', 'Depth @ top', 'Est. wt', 'Remarks'],
        rows: order.map(k => { const t = b.tools[k], r = c.rows[k]; return [k + 1, '', t.desc, t.sn, t.od, t.id, t.fnOd, t.fnLen, t.top, t.bot, t.len, r.cum == null ? '' : f2(r.cum), r.depthTop == null ? '' : f2(r.depthTop), r.wt == null ? '' : f0(r.wt), t.rem].map(v => v == null ? '' : String(v)); }),
        num: [0, 4, 5, 6, 7, 10, 11, 12, 13], foot: [['Total BHA length (ft)', f2(c.total)], ['Total est. wt (lb)', f0(c.totWt), 1]],
        img: { col: 1, ids: order.map(k => b.tools[k].tid), w: order.map(() => null) } } },
      { h: 'BHA summary & checks' },
      { kv: [['Max OD in BHA (in)', f2(c.maxOd, 3)], ['Reference ID - casing ID or hole (in)', f2(c.ref, 3)], ['Min ID / through-bore (in)', f2(c.minId, 3)], ['Min radial clearance (in)', f2(c.clearance, 3)], ['Number of components', String(c.count)], ['Internal capacity (bbl)', f2(c.cap)], ['Total BHA length (ft)', f2(c.total)], ['Steel displacement (bbl)', f2(c.displ)], ['Total air weight (lb)', f0(c.totWt)], ['Buoyancy factor (65.5 ppg steel)', f2(c.bf, 4)], ['Buoyed weight (lb)', f0(c.buoyed)], ['Depth @ top of BHA (ft MD)', c.topDepth == null ? '' : f2(c.topDepth)]], cols: 4 },
      ...(b.notes ? [{ h: 'Notes / operational remarks' }, { p: b.notes }] : []),
      { p: 'All dimensions to be verified with calibrated measuring tools before running in hole. Drawings are schematic and not to scale. Est. wt = 2.67 x (OD^2 - ID^2) x length (steel approximation).', small: 1 },
      { sig: 'Prepared by (service company): ____________________    Customer / company rep.: ____________________    Date / time: ____________' }], true);
    if (b.tools.length) { const d = bhaSvg(b, { W: 520, fitH: 640, minCol: 14, maxCol: 110, print: 1, src: id => IMGC[id] || '' }); sec('BHA drawing', 'BHA ' + (b.name || '') + ' · Run ' + (b.run || '-') + ' · longer tools drawn longer, not to scale', [{ draw: { svg: d.svg, w: 520, h: d.h } }]); }
  });
  if (keys.includes('jsa')) {
    const s = j.jsa, ck = (k, list, other) => list.filter(x => s.checks?.[k]?.[x]).concat(s[other] ? [s[other]] : []).join(', ') || '-';
    sec('Job safety analysis / safety meeting', usDate(s.date), [{ kv: [['Company', s.co || g.customer], ['Date', usDate(s.date)], ['Lease', s.lease || jobName(j)], ['Service office', s.office || g.district], ['Job task', s.task], ['Service rep', s.rep || g.daySup]], cols: 4 },
      { kv: [['PPE requirements', ck('ppe', PPE, 'otherPpe')], ['Location rules', ck('rules', RULES, 'otherRules')], ['HSE training', ck('train', TRAIN, 'otherTrain')]], cols: 2 },
      T(['#', 'Job step', 'Potential hazards', 'L', 'E', 'C', 'Risk', 'Control measures'], (s.steps || []).filter(x => x.step || x.haz).map((x, i) => [i + 1, x.step, x.haz, x.l, x.e, x.c, riskOf(x) ?? '', x.ctl]), { num: [0, 3, 4, 5, 6] }),
      { p: 'L likelihood 1 almost impossible to 5 almost certain · E exposure 1 annually to 5 continuous · C consequence 1 first aid to 5 fatality · Risk = L × E × C (1 to 125).', small: 1 },
      { kv: [['Safety meeting topic', s.topic], ['Discussion / corrective actions', s.disc], ['Additional comments', s.notes], ['JSA review', [usDate(s.revDate), s.revBy].filter(Boolean).join(' · ')]], cols: 2 },
      { h: 'Sign-in' }, T(['Company', 'Name', 'Signature'], (s.crew || []).filter(x => x.name || x.co).map(x => [x.co, x.name, ''])) ]);
  }
  if (keys.includes('obs')) {
    const o = j.obs;
    sec('BBS observation worksheet', [usDate(o.date), o.time].filter(Boolean).join(' '), [{ kv: [['Observer', o.observer], ['Worker observed', o.worker], ['Lease', o.lease || jobName(j)], ['Company', o.company || g.customer]], cols: 4 },
      T(['Behavior', 'Condition', 'Feedback / comments'], OBS.flatMap(c => c[1]).map(x => [x[0] + ' ' + x[1], o.items?.[x[0]] === 'safe' ? 'Safe' : o.items?.[x[0]] === 'risk' ? 'AT RISK' : '', o.notes?.[x[0]] || ''])),
      { kv: OBSQ.map(([k, l]) => [l, o[k]]).concat([['Comments', o.comments], ['Feedback given', o.feedback], ['Topics discussed', o.topics]]), cols: 2 }]);
  }
  if (keys.includes('cmt')) sec('Comment card', jobName(j), [T(['Date', 'Tool hand initials', 'Comments'], j.cmt.filter(x => x.txt).map(x => [usDate(x.date), x.ini, x.txt]))]);
  return S;
}

function htmlFrom(S, title, autoPrint) {
  const E = H, chunk = (a, n) => a.reduce((r, x, i) => (i % n ? r[r.length - 1].push(x) : r.push([x]), r), []);
  const blk = b => b.h ? `<h2>${E(b.h)}</h2>`
    : b.kv ? (b.cols === 4 ? `<table class="kv four">${chunk(b.kv, 2).map(r => `<tr>${r.map(([l, v]) => `<th>${E(l)}</th><td>${E(v ?? '')}</td>`).join('')}${r.length < 2 ? '<th></th><td></td>' : ''}</tr>`).join('')}</table>` : `<table class="kv">${b.kv.map(([l, v]) => `<tr><th>${E(l)}</th><td>${E(v ?? '')}</td></tr>`).join('')}</table>`)
    : b.t ? `<table class="g${b.t.img ? ' dw' : ''}"><thead><tr>${b.t.head.map((h, i) => `<th${b.t.num.includes(i) ? ' class="n"' : ''}>${E(h)}</th>`).join('')}</tr></thead><tbody>${b.t.rows.length ? b.t.rows.map((r, ri) => { const fl = b.t.fills && b.t.fills[ri], bg = i => fl ? (fl.row || (fl.cells || {})[i] || '') : ''; return `<tr>${r.map((c, i) => b.t.img && i === b.t.img.col ? `<td class="im">${IMGC[b.t.img.ids[ri]] ? `<img src="${IMGC[b.t.img.ids[ri]]}" alt="" style="${b.t.img.w[ri] != null ? `width:${Math.round(b.t.img.w[ri] * 44)}px;height:50px` : 'width:44px;height:50px;object-fit:contain'}">` : ''}</td>` : `<td${b.t.num.includes(i) ? ' class="n"' : ''}${bg(i) ? ` style="background:${bg(i)}"` : ''}>${E(c)}</td>`).join('')}</tr>`; }).join('') : `<tr><td colspan="${b.t.head.length}" class="none">No entries</td></tr>`}</tbody>${b.t.foot.length ? `<tfoot>${b.t.foot.map(f => `<tr${f[2] ? ' class="k"' : ''}><td colspan="${b.t.head.length - 1}">${E(f[0])}</td><td class="n">${E(f[1])}</td></tr>`).join('')}</tfoot>` : ''}</table>`
    : b.p ? `<p class="${b.small ? 'small' : ''}">${E(b.p)}</p>`
    : b.draw ? `<div class="drw">${b.draw.svg}</div>`
    : b.sig ? `<p class="sig">${E(b.sig)}</p>`
    : b.terms ? `<div class="tc">${tcList().map(p => `<p>${p.n ? `<b>${E(p.n)}.</b> ` : ''}${E(p.t)}</p>`).join('')}</div>` : '';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${E(title)}</title><style>
  body{font:12px/1.35 Arial,Helvetica,sans-serif;color:#111;margin:0;background:#e9e9e9}.pg{background:#fff;max-width:8in;margin:16px auto;padding:.45in;box-shadow:0 1px 6px rgba(0,0,0,.15)}.pg.land{max-width:10.4in}
  .rh{display:flex;align-items:center;gap:16px;border-bottom:4px solid #2563EB;padding-bottom:8px;margin-bottom:10px}.rh img{height:46px}.rh h1{font-size:20px;margin:0}.rh p{margin:2px 0 0;color:#555}
  h2{font-size:14px;margin:14px 0 6px}table{border-collapse:collapse;width:100%;margin-bottom:8px}th,td{border:1px solid #c8c8c8;padding:4px 6px;text-align:left;vertical-align:top}
  .land table.g{font-size:10px}table.g thead th{background:#1a1a1a;color:#fff;font-weight:700}.n{text-align:right;white-space:nowrap}table.kv th{background:#f2f2f2;width:30%;font-weight:700}table.four th{width:17%}
  tfoot td{text-align:right;font-weight:700;background:#f7f7f7}tfoot tr.k td{background:#0B0B0B;color:#fff}.none{color:#888;text-align:center}table.dw td{vertical-align:middle}table.dw td.im{width:48px;text-align:center;padding:2px}table.dw td.im img{display:block;margin:0 auto}.sig{margin-top:26px}.tc p{font-size:10.5px;margin:0 0 6px}.drw{text-align:center;break-inside:avoid}.drw svg{max-width:100%;width:auto;height:auto;max-height:8.4in}.small{font-size:10px;color:#555}
  .bar{max-width:8in;margin:12px auto;font:14px Arial;color:#333}
  ${S.some(s => s.ticket) ? TK_CSS + '@page tk{size:letter;margin:0}.tkp{page:tk}' : ''}
  @page{size:letter;margin:.45in}@page land{size:letter landscape;margin:.4in}
  @media print{body{background:#fff}.pg{box-shadow:none;margin:0;max-width:none;padding:0;break-after:page}.pg:last-child{break-after:auto}.pg.land{page:land}.bar{display:none}thead{display:table-header-group}tr{break-inside:avoid}}
  </style></head><body><div class="bar">${coName() ? E(coName()) + ' · ' : ''}${E(title)}. ${autoPrint ? 'The print dialog opens automatically; if it does not, press Ctrl+P (Cmd+P on a Mac).' : 'Print with Ctrl+P (Cmd+P on a Mac).'}</div>
  ${S.map(s => s.ticket ? tkHtmlPages(s.ticket) : `<section class="pg${s.land ? ' land' : ''}"><div class="rh">${logoUrl() ? `<img src="${logoUrl()}" alt="${E(coName() || 'Company logo')}">` : ''}<div><h1>${E(s.title)}</h1><p>${E(s.sub)}</p></div></div>${s.blocks.map(blk).join('')}</section>`).join('')}
  ${autoPrint ? '<script>addEventListener("load",function(){setTimeout(function(){window.print()},400)})<\/script>' : ''}</body></html>`;
}

const loadScript = src => new Promise((res, rej) => { if (document.querySelector(`script[data-src="${src}"]`)?.dataset.ok) return res(); const s = document.createElement('script'); s.src = src; s.dataset.src = src; s.onload = () => { s.dataset.ok = 1; res(); }; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
const svgPng = (svg, w, h) => new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = Math.round(w * 2.5); c.height = Math.round(h * 2.5); const g2 = c.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, c.width, c.height); g2.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/png')); }; im.onerror = () => rej(new Error('drawing')); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
async function buildPdf(S, title) {
  if (!window.jspdf?.jsPDF) await loadScript('lib/jspdf.umd.min.js');
  if (!window.jspdf.jsPDF.API.autoTable) await loadScript('lib/jspdf.plugin.autotable.min.js');
  const { jsPDF } = window.jspdf;
  const t = s => String(s ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/→/g, '->').replace(/[^\x00-\xFF]/g, '?');
  const M = 36, BLACK = [30, 41, 59], YEL = [96, 165, 250], ACC = [37, 99, 235];
  let doc = null, orient = 'portrait'; const own = new Set();
  for (const s of S) {
    if (s.ticket) {
      const first = !doc; if (first) { doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' }); const add = doc.addPage.bind(doc); doc.addPage = (...a) => a.length ? add(...a) : add('letter', orient); }
      const p0 = first ? 1 : doc.getNumberOfPages() + 1; tkPdf(doc, s.ticket, first); for (let i = p0; i <= doc.getNumberOfPages(); i++) own.add(i); continue;
    }
    orient = s.land ? 'landscape' : 'portrait';
    if (!doc) {
      doc = new jsPDF({ orientation: orient, unit: 'pt', format: 'letter' });
      const add = doc.addPage.bind(doc); doc.addPage = (...a) => a.length ? add(...a) : add('letter', orient);   // overflow pages keep the section's orientation
    } else doc.addPage('letter', orient);
    const W = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
    let y = M;
    let tx = M;
    if (logoUrl()) { const f = logoFit(130, 40); try { doc.addImage(logoUrl(), logoFmt(), M, y + (40 - f.h) / 2, f.w, f.h); tx = M + f.w + 16; } catch (e) { } }
    else if (coName()) { doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(90); doc.text(t(coName().toUpperCase()), W - M, y + 8, { align: 'right' }); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(17); doc.text(t(s.title), tx, y + 18);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90); doc.text(t(s.sub), tx, y + 32); doc.setTextColor(17);
    doc.setFillColor(...ACC); doc.rect(M, y + 46, W - 2 * M, 4, 'F');
    y += 60;
    const room = need => { if (y + need > PH - M - 14) { doc.addPage(); y = M; } };
    const base = { theme: 'grid', margin: { left: M, right: M, bottom: M + 14 }, styles: { font: 'helvetica', fontSize: s.land ? 7 : 8.5, cellPadding: 3, lineColor: [200, 200, 200], lineWidth: 0.5, textColor: 17, overflow: 'linebreak' } };
    for (const b of s.blocks) {
      if (b.h) { room(40); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(t(b.h), M, y + 10); y += 16; }
      else if (b.kv) {
        const body = b.cols === 4 ? b.kv.reduce((r, x, i) => (i % 2 ? r[r.length - 1].push(t(x[0]), t(x[1])) : r.push([t(x[0]), t(x[1])]), r), []).map(r => r.length < 4 ? r.concat(['', '']) : r) : b.kv.map(x => [t(x[0]), t(x[1])]);
        const lab = { fillColor: [242, 242, 242], fontStyle: 'bold', cellWidth: b.cols === 4 ? (W - 2 * M) * 0.17 : (W - 2 * M) * 0.3 };
        doc.autoTable({ ...base, startY: y, body, columnStyles: b.cols === 4 ? { 0: lab, 2: lab } : { 0: lab } });
        y = doc.lastAutoTable.finalY + 8;
      } else if (b.t) {
        const n = b.t.head.length, cs = {}; b.t.num.forEach(i => cs[i] = { halign: 'right' });
        const foot = b.t.foot.map(f => { const st = f[2] ? { fillColor: BLACK, textColor: YEL } : {}; return [{ content: t(f[0]), colSpan: n - 1, styles: { halign: 'right', ...st } }, { content: t(f[1]), styles: { halign: 'right', ...st } }]; });
        const body = b.t.rows.length ? b.t.rows.map(r => r.map(t)) : [[{ content: 'No entries', colSpan: n, styles: { halign: 'center', textColor: 140 } }]];
        const im = b.t.img; if (im) cs[im.col] = { cellWidth: 40 };
        doc.autoTable({ ...base, startY: y, head: [b.t.head.map(t)], body, foot: foot.length ? foot : undefined, showFoot: 'lastPage', columnStyles: cs,
          bodyStyles: im ? { minCellHeight: 38, valign: 'middle' } : {},
          didDrawCell: im ? d => { if (d.section !== 'body' || d.column.index !== im.col) return; const src = IMGC[im.ids[d.row.index]]; if (!src) return;
            const pr = doc.getImageProperties(src), bw = d.cell.width - 4, bh = d.cell.height - 4; let w2, h2;
            if (im.w[d.row.index] != null) { w2 = Math.max(4, im.w[d.row.index] * bw); h2 = bh; } else { const sc = Math.min(bw / pr.width, bh / pr.height); w2 = pr.width * sc; h2 = pr.height * sc; }
            doc.addImage(src, 'PNG', d.cell.x + (d.cell.width - w2) / 2, d.cell.y + (d.cell.height - h2) / 2, w2, h2); } : undefined,
          willDrawCell: b.t.fills ? d => { if (d.section !== 'body') return; const fl = b.t.fills[d.row.index]; if (!fl) return; const c = fl.row || (fl.cells || {})[d.column.index]; if (c) d.doc.setFillColor(...[1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16))); } : undefined,
          headStyles: { fillColor: BLACK, textColor: 255, fontStyle: 'bold' }, footStyles: { fillColor: [247, 247, 247], textColor: 17, fontStyle: 'bold' } });
        y = doc.lastAutoTable.finalY + 8;
      } else if (b.p || b.terms) {
        const paras = b.terms ? tcList().map(p => (p.n ? p.n + '. ' : '') + p.t) : [b.p];
        doc.setFont('helvetica', 'normal'); doc.setFontSize(b.terms ? 7.8 : 8); doc.setTextColor(b.small ? 90 : 17);
        for (const para of paras) { for (const line of doc.splitTextToSize(t(para), W - 2 * M)) { room(11); doc.text(line, M, y + 8); y += 10; } y += 4; }
        doc.setTextColor(17);
      } else if (b.draw) {
        const png = await svgPng(b.draw.svg, b.draw.w, b.draw.h), aw = W - 2 * M, ah = PH - y - M - 22, sc = Math.min(1.25, aw / b.draw.w, ah / b.draw.h);   /* one page: scale down only if needed */
        doc.addImage(png, 'PNG', M + (aw - b.draw.w * sc) / 2, y, b.draw.w * sc, b.draw.h * sc); y += b.draw.h * sc + 8;
      } else if (b.sig) { room(40); y += 20; doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(t(b.sig), M, y); y += 12; }
    }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    if (own.has(i)) continue;
    doc.setPage(i); const W = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120);
    doc.text(t((coName() ? coName() + ' · ' : '') + title), M, PH - 18); doc.text(`Page ${i} of ${n}`, W - M, PH - 18, { align: 'right' });
  }
  return doc.output('arraybuffer');
}

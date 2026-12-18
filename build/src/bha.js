/* ---------- BHA drawing sheet ---------- */
const TL = /*TOOLS*/;
const TOOL = Object.fromEntries(TL.tools.map(t => [t[0], { id: t[0], name: t[1], cat: t[2], w: t[3], h: t[4], b0: t[5] ?? Math.floor(t[4] / 2) - 2, b1: t[6] ?? Math.floor(t[4] / 2) + 2, body: t[7] ?? 0.8 }]));
const toolSrc = id => `tools/${id}.png`;
const BHA_W = [['hole', 'Hole / bit size (in)', 'num'], ['csgOd', 'Casing OD (in)', 'num'], ['csgWt', 'Casing wt (lb/ft)', 'num'], ['csgId', 'Casing ID / drift (in)', 'num'], ['mw', 'Mud weight (ppg)', 'num'], ['bottom', 'BHA bottom depth (ft MD)', 'num'], ['tof', 'Top of fish (ft MD)', 'num'], ['ws', 'Workstring'], ['wsConn', 'Workstring conn.'], ['fish', 'Fish / target desc.']];
function newBha(n) { return { v: 2, name: String(n), run: '1', date: today(), by: '', well: {}, notes: '', tools: [] }; }
function migrateBha(b) {
  if (b.v === 2) return b;
  b.tools = (b.tools || []).filter(t => t.desc || t.len).slice().reverse().map(t => ({ tid: t.tid || '', desc: t.desc || '', sn: t.sn || '', od: t.od || '', id: t.id || '', fnOd: t.fn || '', fnLen: '', top: t.top || '', bot: t.bot || '', len: t.len || '', rem: '' }));
  b.run = b.run || b.trip || ''; b.name = String(b.name || '').replace(/^BHA\s*#?/i, '') || '1'; b.well = b.well || {}; b.notes = b.notes || ''; b.v = 2; return b;
}
let libState = { cat: '', q: '', target: 'add', keep: false };

V.bha = () => {
  J.bha.forEach(migrateBha);
  const list = J.bha; if (ui.bha >= list.length) ui.bha = list.length - 1; const i = ui.bha, b = list[i], P = `bha.${i}`;
  outs = () => {
    const c = bha2Calc(b), o = {};
    c.rows.forEach((r, k) => { o[`bt.${k}.cum`] = r.cum == null ? '' : f2(r.cum); o[`bt.${k}.dep`] = r.depthTop == null ? '' : f2(r.depthTop); o[`bt.${k}.wt`] = r.wt == null ? '' : f0(r.wt); });
    Object.assign(o, { b_total: f2(c.total) + ' ft', b_count: String(c.count), b_top: c.topDepth == null ? '—' : f2(c.topDepth) + ' ft', f_len: f2(c.total), f_wt: f0(c.totWt),
      s_maxOd: f2(c.maxOd, 3), s_minId: f2(c.minId, 3), s_count: String(c.count), s_total: f2(c.total), s_ref: f2(c.ref, 3), s_clear: f2(c.clearance, 3), s_cap: f2(c.cap), s_displ: f2(c.displ), s_wt: f0(c.totWt), s_bf: f2(c.bf, 4), s_buoy: f0(c.buoyed), s_topd: c.topDepth == null ? '' : f2(c.topDepth) });
    return o;
  };
  post = () => {
    const c = bha2Calc(b);
    b.tools.forEach((t, k) => {
      const od = num(t.od), id = num(t.id), q = s => document.querySelector(`[data-p="${P}.tools.${k}.${s}"]`);
      q('od')?.classList.toggle('hl-red', od != null && c.ref != null && od >= c.ref);
      q('id')?.classList.toggle('hl-red', id != null && od != null && id >= od);
      q('len')?.classList.toggle('blank', !!String(t.desc || '').trim() && num(t.len) == null);
    });
    const cl = document.querySelector('[data-o="s_clear"]'); if (cl) { cl.parentElement.classList.toggle('bad', c.clearance != null && c.clearance <= 0); cl.parentElement.classList.toggle('warn', c.clearance != null && c.clearance > 0 && c.clearance < 0.25); }
    const s = document.getElementById('bhastring'); if (s) s.innerHTML = stringHtml(b, s.clientWidth || 270);
  };
  const n = b.tools.length;
  const rows = b.tools.map((t, k) => k).reverse().map(k => { const t = b.tools[k], T = TOOL[t.tid], c = (f, ty = 'text', o = {}) => `<td>${inp(`${P}.tools.${k}.${f}`, ty, { label: f + ' item ' + (k + 1), ...o })}</td>`;
    return `<tr><td class="idx">${k + 1}</td><td class="dwgc"><button type="button" class="dwg" data-pick="${k}" title="${T ? H(T.name + ' · ' + T.id) + ' — click to change' : 'Choose a drawing'}" aria-label="Drawing for item ${k + 1}">${T ? `<img src="${toolSrc(T.id)}" alt="">` : '<span>+ drawing</span>'}</button></td>
      ${c('desc')}${c('sn')}${c('od', 'num')}${c('id', 'num')}${c('fnOd', 'num')}${c('fnLen', 'num')}${c('top', 'text', { list: 'conns' })}${c('bot', 'text', { list: 'conns' })}${c('len', 'num')}
      <td class="calc" data-o="bt.${k}.cum"></td><td class="calc" data-o="bt.${k}.dep"></td><td class="calc" data-o="bt.${k}.wt"></td>${c('rem')}
      <td class="mv"><button type="button" class="del" data-mv="${k}" data-d="1" aria-label="Move item ${k + 1} up"${k === n - 1 ? ' disabled' : ''}>▲</button><button type="button" class="del" data-mv="${k}" data-d="-1" aria-label="Move item ${k + 1} down"${k === 0 ? ' disabled' : ''}>▼</button><button type="button" class="del" data-btdel="${k}" aria-label="Remove item ${k + 1}">×</button></td></tr>`; }).join('');
  const S = [['s_maxOd', 'Max OD in BHA (in)'], ['s_minId', 'Min ID / through-bore (in)'], ['s_count', 'Number of components'], ['s_total', 'Total BHA length (ft)'], ['s_ref', 'Reference ID — casing ID or hole (in)'], ['s_clear', 'Min radial clearance (in)'], ['s_cap', 'Internal capacity (bbl)'], ['s_displ', 'Steel displacement (bbl)'], ['s_wt', 'Total air weight (lb)'], ['s_bf', 'Buoyancy factor (65.5 ppg steel)'], ['s_buoy', 'Buoyed weight (lb)'], ['s_topd', 'Depth @ top of BHA (ft MD)']];
  const wf = ([k, l, ty]) => `<div class="fld"><label for="f-${P}.well.${k}">${l}</label>${inp(`${P}.well.${k}`, ty || 'text', { list: k === 'wsConn' ? 'conns' : '', ph: k === 'ws' ? (J.gi.workString || '') : k === 'csgId' || k === 'hole' ? '' : '' })}</div>`;
  return `${J.sample ? sampleBanner() : ''}<datalist id="conns">${TL.conns.map(x => `<option value="${H(x)}">`).join('')}</datalist>
  <div class="head"><div><h1>BHA ${H(b.name || '')} · run ${H(b.run || '—')}</h1><p>${H(jobName(J))} · ${H(J.gi.customer || '')} · Item 1 is the bottom of the string.</p></div>
   <div class="tiles"><div class="tile"><span>Components</span><b data-o="b_count"></b></div><div class="tile"><span>Depth @ top of BHA</span><b data-o="b_top"></b></div><div class="tile k"><span>Total BHA length</span><b data-o="b_total"></b></div></div></div>
  <div class="chips">${list.map((x, k) => `<button type="button" class="chip${k === i ? ' on' : ''}" data-bha="${k}">BHA ${H(migrateBha(x).name || '')}<small>Run ${H(x.run || '—')} · ${H(usDate(x.date))}</small></button>`).join('')}<button type="button" class="chip" data-act="addbha">+ New BHA page</button></div>
  <div class="panel"><div class="row">${fld('BHA no.', P + '.name')}${fld('Run no.', P + '.run')}${fld('Date', P + '.date', 'date')}${fld('Prepared by', P + '.by', 'text', { ph: J.gi.daySup || '' })}</div>
   <div class="row" style="margin-top:8px">${BHA_W.slice(0, 5).map(wf).join('')}</div><div class="row" style="margin-top:8px">${BHA_W.slice(5).map(wf).join('')}</div></div>
  <div class="split2">
   <div><h2 style="margin-top:4px">BHA components</h2>
    <div class="row" style="margin-bottom:8px"><button type="button" class="btn pri" data-act="libadd">+ Add tool from library</button><button type="button" class="btn sm" data-act="blanktool">+ Blank row on top</button><span class="small muted">Tools stack from the bottom up. Click a drawing to change it.</span></div>
    <div class="scroll"><table class="grid bhat"><thead><tr><th class="n">Item</th><th>Drawing</th><th style="min-width:12em">Description</th><th style="min-width:6em">Serial no.</th><th class="n" style="min-width:4.2em">OD (in)</th><th class="n" style="min-width:4.2em">ID (in)</th><th class="n" style="min-width:4.2em">FN OD (in)</th><th class="n" style="min-width:4.2em">FN len (in)</th><th style="min-width:8.5em">Top conn.</th><th style="min-width:8.5em">Btm conn.</th><th class="n" style="min-width:4.8em">Length (ft)</th><th class="n">Cum. len. (ft)</th><th class="n">Depth @ top (ft MD)</th><th class="n">Est. wt (lb)</th><th style="min-width:9em">Remarks</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="16" class="emptyrow">No tools yet — add the bottom tool first.</td></tr>`}</tbody>
    <tfoot><tr><td colspan="10">Total BHA length (ft)</td><td data-o="f_len"></td><td colspan="2">Total est. wt (lb)</td><td data-o="f_wt"></td><td colspan="2"></td></tr></tfoot></table></div>
    <h2>BHA summary & checks</h2><div class="stat">${S.map(([k, l]) => `<div><span>${l}</span><b data-o="${k}"></b></div>`).join('')}</div>
    <p class="small muted">Est. wt = 2.67 × (OD² − ID²) × length, a steel approximation. Red OD = at or over the reference ID; red ID = ID at or over OD; yellow length = description entered without a length.</p>
    ${fld('Notes / operational remarks', P + '.notes', 'area')}
    ${list.length > 1 ? `<button type="button" class="btn sm danger ghost" data-act="delbha" style="margin-top:10px">Delete BHA ${H(b.name || '')}</button>` : ''}</div>
   <div class="panel drawpanel"><h3 style="margin:0">BHA drawing</h3>
    <div class="string" id="bhastring"></div></div>
  </div>`;
};
/* BHA drawing: every tool at the same width and never distorted. Each tool shows its whole drawing at least once;
   longer tools are lengthened (roughly in proportion to length, on a softened scale) by extending the plain body
   band of the artwork, so ends, threads and width stay true. Not to scale. */
function bhaSvg(b, o) {
  const tools = b.tools || [], c = bha2Calc(b), n = tools.length, W = Math.max(240, o.W), w = b.well || {};
  if (!n) return { svg: '', h: 0 };
  const ratio = tools.reduce((s, t) => { const T = TOOL[t.tid]; return s + (T ? T.h / T.w : 1.2); }, 0);
  const fitH = o.fitH || 700;
  const colW = Math.max(o.minCol || 40, Math.min(o.maxCol || 84, W * 0.32, (fitH - 60) * 0.55 / ratio)), x0 = 8, cx = x0 + colW / 2, top = 34, X = s => H(s);
  const nat = tools.map(t => { const T = TOOL[t.tid]; return colW * (T ? T.h / T.w : 1.2); });
  const avail = o.print ? Math.max(fitH - 60, nat.reduce((s, h) => s + h, 0) * 1.15) : Math.max(fitH - 60, nat.reduce((s, h) => s + h, 0) * 1.6);   /* room to lengthen long tools (tighter on paper) */
  const gap = o.print ? 35 : 44, f1s = o.print ? 11 : 12.5, f2s = o.print ? 9.5 : 11;   /* three label lines: name / OD · ID / length · top */
  const len = tools.map(t => Math.max(0, num(t.len) || 0));
  const heightsFor = a => nat.map((h, i) => TOOL[tools[i].tid] ? Math.max(h, a * Math.sqrt(len[i])) : h);
  let lo = 0, hi = 1e4;
  if (nat.reduce((s, h) => s + h, 0) < avail) { for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (heightsFor(m).reduce((s, h) => s + h, 0) > avail) hi = m; else lo = m; } }
  const hs = heightsFor(lo);
  const sub = (T, src, sy, sh, x, y, w2, hh) => `<svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w2.toFixed(2)}" height="${Math.max(0.1, hh).toFixed(2)}" viewBox="0 ${sy.toFixed(2)} ${T.w} ${Math.max(0.1, sh).toFixed(2)}" preserveAspectRatio="none"><image href="${src}" xlink:href="${src}" width="${T.w}" height="${T.h}"/></svg>`;
  const draw = (T, src, x, y, w2, h) => {
    const s = w2 / T.w, topH = T.b0 * s, botH = (T.h - T.b1) * s, ext = h - topH - botH;
    return sub(T, src, 0, T.b0, x, y, w2, topH) + sub(T, src, T.b0, T.b1 - T.b0, x, y + topH, w2, ext) + sub(T, src, T.b1, T.h - T.b1, x, y + h - botH, w2, botH);
  };
  const topT = TOOL[tools[n - 1].tid], wsW = colW * (topT ? topT.body : 0.8) * 0.8;   /* workstring just under the top tool's body OD */
  let y = top, g = `<rect x="${cx - wsW / 2}" y="0" width="${wsW}" height="${top}" fill="url(#ws)" stroke="#6d6d6d" stroke-width="0.8"/>`, labs = [];
  for (let i = n - 1; i >= 0; i--) {
    const t = tools[i], T = TOOL[t.tid], h = hs[i];
    g += T ? draw(T, o.src(T.id), x0, y, colW, h) : `<rect x="${x0 + colW * 0.2}" y="${y}" width="${colW * 0.6}" height="${h}" fill="url(#hatch)" stroke="#999"/>`;
    labs.push({ want: y + h / 2, toolY: y + h / 2, t, i, T });
    y += h;
  }
  const yb = y, lx = x0 + colW + 22;
  let prev = -1e9; labs.forEach(l => { l.y = Math.max(l.want, prev + gap); prev = l.y; });
  const lim = yb - 18; if (prev > lim) { let p2 = lim; for (let q = labs.length - 1; q >= 0; q--) { labs[q].y = Math.min(labs[q].y, p2); p2 = labs[q].y - gap; } prev = Math.max(...labs.map(l => l.y)); }
  const maxCh = Math.max(12, Math.floor((W - lx - 4) / 6.6)), cut = s => s.length > maxCh ? s.slice(0, maxCh - 1) + '…' : s;
  labs.forEach(l => {
    const r = c.rows[l.i], od = num(l.t.od), id = num(l.t.id);
    g += `<polyline points="${x0 + colW + 3},${l.toolY} ${lx - 10},${l.toolY} ${lx - 3},${l.y - 4}" fill="none" stroke="#9a9a9a" stroke-width="1"/>`;
    g += `<text x="${lx}" y="${l.y - 1}" font-size="${f1s}" font-weight="700" fill="#000">${X(cut((l.i + 1) + '. ' + (l.t.desc || (l.T ? l.T.name : 'Tool'))))}</text>`;
    const l2 = [od != null ? l.t.od + '" OD' : '', id != null ? l.t.id + '" ID' : ''].filter(Boolean).join(' · '), l3 = [num(l.t.len) != null ? f2(num(l.t.len)) + ' ft' : '', r.depthTop != null ? 'top ' + f2(r.depthTop) : ''].filter(Boolean).join(' · ');
    const lines = [l2, l3].filter(Boolean);
    lines.forEach((t, k) => { g += `<text x="${lx}" y="${l.y + (f2s + 2) * (k + 1)}" font-size="${f2s}" fill="#000">${X(cut(t))}</text>`; });
  });
  const by = Math.max(yb + 18, prev + gap), Ht = by + 12;
  g += `<line x1="0" x2="${W - 4}" y1="${yb + 1}" y2="${yb + 1}" stroke="#2563EB" stroke-width="3"/><text x="0" y="${by}" font-size="11" fill="#000">Bottom${num(w.bottom) ? ' @ ' + f2(num(w.bottom)) + ' ft MD' : ''} · ${f2(c.total)} ft BHA · not to scale</text>`;
  g += `<text x="${x0 + colW + 8}" y="${top / 2 + 4}" font-size="11" fill="#000">${X(cut(w.ws || J.gi.workString || 'Workstring'))}</text>`;
  const defs = `<defs><linearGradient id="ws" x1="0" x2="1"><stop offset="0" stop-color="#8d8d8d"/><stop offset=".45" stop-color="#d4d4d4"/><stop offset="1" stop-color="#7a7a7a"/></linearGradient><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#eee"/><rect width="4" height="8" fill="#ddd"/></pattern></defs>`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${Ht.toFixed(0)}" viewBox="0 0 ${W} ${Ht.toFixed(0)}" font-family="Arial, Helvetica, sans-serif" role="img" aria-label="BHA drawing">${defs}${g}</svg>`, h: Ht };
}
function stringHtml(b, W) {
  if (!b.tools.length) return '<div class="empty" style="margin-top:12px">Add tools to draw the BHA</div>';
  const r = bhaSvg(b, { W, src: toolSrc, fitH: Math.max(520, window.innerHeight - 170), minCol: 44, maxCol: 84 });
  return r.svg + `<p class="small" style="margin:6px 0 0;color:#000">Every tool is drawn whole at the same width; longer tools are drawn longer. Not to scale.</p>`;
}
function openLib(target) {
  libState.target = target; libState.q = '';
  const dlg = $('#lib');
  const cats = Object.entries(TL.cats);
  dlg.innerHTML = `<div class="libhead"><div><h2 style="margin:0">Tool drawing library</h2><p class="small muted" style="margin:2px 0 0">${target === 'add' ? 'Click a drawing to add it on top of the string.' : 'Click a drawing for item ' + (+target + 1) + '.'} ${TL.tools.length} drawings.</p></div>
    <div class="row" style="align-items:center">${target === 'add' ? `<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="libkeep"${libState.keep ? ' checked' : ''}> Keep open to add more</label>` : ''}<button type="button" class="btn" data-libclose>Done</button></div></div>
    <div class="row" style="margin:10px 0"><div class="fld" style="flex:1 1 220px"><label for="libq">Search</label><input id="libq" value="${H(libState.q)}" placeholder="overshot, jar, junk mill, T111…" autocomplete="off"></div></div>
    <div class="chips libcats"><button type="button" class="chip${libState.cat ? '' : ' on'}" data-libcat="">All</button>${cats.map(([nm, col]) => `<button type="button" class="chip${libState.cat === nm ? ' on' : ''}" data-libcat="${H(nm)}" style="border-left:6px solid ${H(col)}">${H(nm)}</button>`).join('')}</div>
    <div class="libgrid" id="libgrid"></div>`;
  libGrid(); dlg.showModal(); setTimeout(() => $('#libq')?.focus(), 30);
}
function libGrid() {
  const q = libState.q.trim().toLowerCase();
  const items = TL.tools.filter(t => (!libState.cat || t[2] === libState.cat) && (!q || (t[1] + ' ' + t[0]).toLowerCase().includes(q)));
  $('#libgrid').innerHTML = items.length ? items.map(t => `<button type="button" class="libitem" data-tool="${t[0]}" style="--c:${H(TL.cats[t[2]] || '#888')}"><span class="li"><img src="${toolSrc(t[0])}" alt="" loading="lazy"></span><b>${H(t[1])}</b><small>${t[0]}</small></button>`).join('') : '<p class="muted">No drawings match.</p>';
}
function pickTool(id) {
  const T = TOOL[id], b = J.bha[ui.bha];
  if (libState.target === 'add') b.tools.push({ tid: id, desc: T.name }); else { const t = b.tools[+libState.target]; t.tid = id; if (!String(t.desc || '').trim()) t.desc = T.name; }
  touch();
  if (libState.target === 'add' && libState.keep) { render(); toast(`${T.name} added as item ${b.tools.length}`); return; }
  $('#lib').close(); render(); toast(libState.target === 'add' ? `${T.name} added as item ${b.tools.length}` : 'Drawing changed');
}
/* images for print / PDF: fetched once, flattened to truecolor PNG data URLs */
const IMGC = {};
async function prepToolImages(j) {
  const ids = [...new Set((j.bha || []).flatMap(b => (migrateBha(b).tools || []).map(t => t.tid)).filter(id => id && TOOL[id] && !IMGC[id]))];
  await Promise.all(ids.map(async id => {
    try { const blob = await (await fetch(toolSrc(id))).blob(); const bm = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); IMGC[id] = c.toDataURL('image/png'); } catch (e) { }
  }));
}

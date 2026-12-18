/* ---------- dispatch log / product removal record (load-out) ----------
   Step 2 of a job: after job setup, the tools are loaded out of the shop and logged here before they go to the field.
   Header fields shared with job setup are the same fields (gi.*); the rest lives in J.dl.
   Tools: serial lookup from the asset list, sizes from the BHA tab / tool register / description, three inspections,
   checked-back-in date, used yes/no. Talks to the tool register (check out / back in), the BHA tab and the daily cost. */
const f3 = v => v == null || !Number.isFinite(v) ? '' : String(+v.toFixed(3));
const DL_COLS = [
  { k: 'q', l: 'Qty', t: 'num', w: '3.5em' }, { k: 'sn', l: 'Serial #', w: '7.5em' }, { k: 'desc', l: 'Description', w: '18em', wide: 1 },
  { k: 'id', l: 'ID', t: 'num', w: '4em' }, { k: 'od', l: 'OD', t: 'num', w: '4em' }, { k: 'gr', l: 'GR', w: '3.5em' },
  { k: 'fnOd', l: 'FN OD', t: 'num', w: '4em' }, { k: 'fnLen', l: 'FN length', t: 'num', w: '4em' }, { k: 'len', l: 'Length', t: 'num', w: '4.5em' },
  { k: 'i1', l: 'Insp. 1st', w: '3em' }, { k: 'i2', l: 'Insp. 2nd', w: '3em' }, { k: 'i3', l: 'Insp. 3rd', w: '3em' },
  { k: 'back', l: 'Checked back in', t: 'date', w: '8.5em' }, { k: 'used', l: 'Used?', t: 'sel', opts: ['', 'Yes', 'No'], w: '4.5em' }];
const DL_HEAD = {
  call: [['dl.callAt', 'Date & time of call', 'datetime-local'], ['dl.shipAt', 'Ship date / time', 'datetime-local'], ['gi.shipVia', 'Trucking company'], ['gi.ticket', 'DT number (ticket #)'], ['dl.directions', 'Directions / coordinates', 'area'], ['dl.comments', 'Comments', 'area']],
  cust: [['gi.customer', 'Customer name'], ['gi.lease', 'Lease'], ['gi.well', 'Well #'], ['gi.county', 'County / parish'], ['gi.state', 'State'], ['gi.start', 'Start date', 'date'],
    ['gi.dayCo', 'Customer rep'], ['gi.coPhone', 'Customer rep phone'], ['gi.afe', 'Customer PO / AFE / network #'], ['gi.field', 'Field'], ['gi.rig', 'Rig']],
  pipe: [['gi.hole', 'CSG / OH size & wt'], ['dl.drift', 'CSG drift ID'], ['dl.tbg', 'TBG size & wt'], ['dl.upset', 'TBG upset OD'], ['dl.collarOd', 'TBG collar / tool jt OD'],
    ['gi.workString', 'Workstring size, wt, connection'], ['gi.collars', 'Drill collar size'], ['dl.washpipe', 'Washpipe size & wt']],
  insp: [['dl.insp1', 'Inspection #1 — warehouse'], ['dl.insp2', 'Inspection #2 — ops coord / manager'], ['dl.insp3', 'Inspection #3 — FTS running the job']]
};
function dlEnsure() { if (!J.dl) J.dl = {}; if (!Array.isArray(J.dl.tools) || !J.dl.tools.length) J.dl.tools = [{}, {}, {}, {}, {}, {}]; return J.dl; }
/* values other forms already know, offered as the field's hint until someone types their own */
function dlHint(p) {
  const pipe = (J.tally && J.tally.pipe) || {}, w = ((J.bha || [])[0] || {}).well || {};
  if (p === 'dl.drift') return w.csgId || pipe.csgId || '';
  if (p === 'dl.tbg') return [pipe.tbgOd && pipe.tbgOd + '"', pipe.tbgWt && pipe.tbgWt + '#', pipe.tbgThread].filter(Boolean).join(' ');
  if (p === 'dl.insp3') return J.gi.daySup || '';
  return '';
}
const dlVal = p => { const v = String(getP(J, p) ?? '').trim(); return v || dlHint(p); };
const dlFilled = t => !!t && ['q', 'sn', 'desc', 'id', 'od', 'len'].some(k => String(t[k] ?? '').trim());
const dlDrift = () => num(String(dlVal('dl.drift')).split('/').pop());
/* the tool register and this job's check-outs, loaded when the tab opens */
let DLREG = null;
async function dlLoadReg() {
  if (!META || !API.listTools) return;
  try {
    const [tools, jt] = await Promise.all([API.listTools().catch(() => []), API.jobTools(META.id).catch(() => null)]);
    DLREG = { tools: tools || [], jt: jt || { tools: [] }, at: Date.now() };
    /* a tool checked back in on this job fills "date checked back in" */
    if (!RO && J.dl) { let n = 0; (J.dl.tools || []).forEach(t => { const s = akey(t.sn); if (!s || t.back) return; const st = (DLREG.jt.tools || []).find(x => akey(x.serial) === s && x.back && !x.on_job_now); if (st) { t.back = String(st.back).slice(0, 10); n++; } }); if (n) { touch(); toast(`${n} checked-back-in date${n > 1 ? 's' : ''} filled from the tool register`); } }
    if (view === 'dl') render();
  } catch (e) { }
}
function dlRegOf(sn) {
  const s = akey(sn); if (!s || !DLREG) return null;
  const onJob = (DLREG.jt.tools || []).find(x => akey(x.serial) === s);
  if (onJob) return { k: onJob.on_job_now ? 'here' : 'back', t: onJob };
  const t = (DLREG.tools || []).find(x => akey(x.serial) === s); if (!t) return { k: 'none' };
  return { k: t.status === 'available' ? 'avail' : t.job_id ? 'other' : 'off', t };
}
function dlRegTag(sn) {
  if (!String(sn || '').trim()) return '';
  if (!DLREG) return '<span class="small muted">…</span>';
  const r = dlRegOf(sn); if (!r) return '';
  if (r.k === 'here') return '<span class="tag st-in" title="Checked out to this job in the tool register">On this job</span>';
  if (r.k === 'back') return '<span class="tag st-av" title="Checked out to this job and back in">Back in</span>';
  if (r.k === 'avail') return '<span class="tag st-out" title="In the tool register and available — not checked out yet">Not checked out</span>';
  if (r.k === 'other') return '<span class="tag st-out" title="Checked out to another workbook">On another job</span>';
  if (r.k === 'off') return `<span class="tag st-av">${H(String(PERMS.TOOL_STATUS[r.t.status] || r.t.status || ''))}</span>`;
  return '<span class="small muted" title="This serial is not in the tool register">not in register</span>';
}
/* fill a dispatch line from everything the kit knows about that serial; typed values are never overwritten unless the line was filled automatically */
function dlFillRow(t, a) {
  const s = akey(t.sn); if (!s) return [];
  const got = [], put = (k, v, src) => { v = v == null ? '' : String(v).trim(); if (!v) return; if (String(t[k] ?? '').trim() && !(t.auto && t.auto[k])) return; if (String(t[k] ?? '') === v) return; t[k] = v; (t.auto = t.auto || {})[k] = 1; got.push(src); };
  if (a) put('desc', a.description, 'asset list');
  const bt = (J.bha || []).flatMap(b => b.tools || []).find(x => akey(x.sn) === s);
  if (bt) { ['od', 'id', 'fnOd', 'fnLen', 'len'].forEach(k => put(k, bt[k], 'BHA')); put('desc', bt.desc, 'BHA'); }
  const rt = DLREG && (DLREG.tools || []).find(x => akey(x.serial) === s);
  if (rt) { put('od', rt.od, 'tool register'); put('id', rt.id_size, 'tool register'); put('desc', rt.name, 'tool register'); }
  put('od', odFromDesc(t.desc), 'description');
  if (num(t.q) == null) { t.q = '1'; (t.auto = t.auto || {}).q = 1; }
  return [...new Set(got)];
}
async function dlSerialChanged(t, a) {
  const got = dlFillRow(t, a); touch(); render();
  toast(a ? `${a.serial}: ${a.description}${got.filter(x => x !== 'asset list').length ? ' — sizes from ' + got.filter(x => x !== 'asset list').join(', ') : ''}` : got.length ? `${t.sn}: filled from ${got.join(', ')}` : `${String(t.sn).trim()} is not in the asset list — fill the line in by hand.`);
}
/* a BHA tool's serial typed: take sizes from the dispatch log line with that serial */
function bhaFromDispatch(bt) {
  const s = akey(bt.sn), d = s && J.dl && (J.dl.tools || []).find(x => akey(x.sn) === s); if (!d) return 0;
  let n = 0; ['od', 'id', 'fnOd', 'fnLen', 'len', 'desc'].forEach(k => { if (!String(bt[k] ?? '').trim() && String(d[k] ?? '').trim()) { bt[k] = d[k]; n++; } });
  if (!bt.tid) { const g = guessTid(bt.desc); if (g) { bt.tid = g; n++; } }
  return n;
}
/* best drawing in the BHA library for a description (crossover sub, junk mill, safety joint...) */
function guessTid(desc) {
  const W = v => String(v || '').toLowerCase().replace(/[^a-z]+/g, ' ').split(' ').filter(w => w.length > 2 && !['rental', 'sale', 'with', 'pin', 'box', 'the', 'and'].includes(w));
  const d = new Set(W(desc)); if (!d.size) return '';
  let best = '', score = 0;
  for (const id in TOOL) { const n = W(TOOL[id].name); if (!n.length) continue; const hit = n.filter(w => d.has(w) || d.has(w.replace(/s$/, ''))).length, sc = hit / n.length + hit * 0.01; if (hit && sc > score) { score = sc; best = id; } }
  return score >= 0.6 ? best : '';
}

V.dl = () => {
  const d = dlEnsure(), sz = dlSizes(d.tools), drift = dlDrift();
  const minId = num(d.minId) ?? sz.minId, maxOd = num(d.maxOd) ?? sz.maxOd, n = d.tools.filter(dlFilled).length;
  outs = () => { const z = dlSizes(J.dl.tools); return { n: String(J.dl.tools.filter(dlFilled).length), minid: z.minId != null ? f3(z.minId) : '—', maxod: z.maxOd != null ? f3(z.maxOd) : '—' }; };
  if (!DLREG || Date.now() - DLREG.at > 60000) setTimeout(dlLoadReg, 0);
  const fld = ([p, l, t]) => `<label for="f-${p}">${H(l)}</label><div class="f">${inp(p, t || 'text', { label: l, ph: dlHint(p), need: p.startsWith('gi.'), rows: 3 })}</div>`;
  const sec = (title, list, note) => `<div><div class="sec">${title}</div>${note ? `<p class="small muted" style="margin:2px 0 6px">${note}</p>` : ''}<div class="form">${list.map(fld).join('')}</div></div>`;
  const clash = drift && maxOd && maxOd >= drift ? `<div class="costchk bad" style="margin:8px 0"><b>⚠ Largest OD ${f3(maxOd)}" will not pass the casing drift ID ${f3(drift)}".</b> Check the tool sizes or the drift.</div>` : '';
  const used = J.daily ? new Set((J.daily.days || []).flatMap(x => (x.costs || []).map(c => akey(c.sn)).filter(Boolean))) : new Set();
  const canMove = DLREG && DLREG.jt && DLREG.jt.can_move, toOut = d.tools.filter(t => { const r = dlRegOf(t.sn); return r && r.k === 'avail'; });
  return `${J.sample ? sampleBanner() : ''}
  <div class="head"><div><h1>Dispatch log</h1><p>Load-out record for the tools leaving the shop — step 2, after job setup. Customer, well and pipe details are the same fields as job setup: change them here or there. Type a serial number and the line fills from the asset list, the BHA tab and the tool register; anything can be typed over.</p></div>
   <div class="tiles"><div class="tile k"><span>Tools out</span><b data-o="n"></b></div><div class="tile"><span>Min ID</span><b data-o="minid"></b></div><div class="tile"><span>Max OD</span><b data-o="maxod"></b></div></div></div>
  <div class="cols2">${sec('CALL & SHIPPING', DL_HEAD.call)}${sec('CUSTOMER & WELL', DL_HEAD.cust, 'From job setup')}</div>
  <div class="cols2">${sec('CASING, TUBING & WORKSTRING', DL_HEAD.pipe, 'Shaded hints come from the tubing tally and BHA tabs')}${sec('INSPECTED BY', DL_HEAD.insp, 'Each inspector initials the tools below (1st, 2nd, 3rd)')}</div>
  <h2>Tools loaded out</h2>
  <div class="row" style="gap:16px;align-items:flex-end;margin-bottom:6px">
    <div><label class="small" for="f-dl.minId"><b>Min. restriction BHA must pass through — MIN ID</b></label><div>${inp('dl.minId', 'num', { ph: sz.minId != null ? f3(sz.minId) + ' (smallest tool ID)' : 'smallest tool ID', label: 'Min ID' })}</div></div>
    <div><label class="small" for="f-dl.maxOd"><b>Maximum fishable OD — MAX OD</b></label><div>${inp('dl.maxOd', 'num', { ph: sz.maxOd != null ? f3(sz.maxOd) + ' (largest tool OD)' : 'largest tool OD', label: 'Max OD' })}</div></div>
    <div class="small muted" style="max-width:26em">Worked out from the tools below; type a value to override.${drift ? ` Casing drift ID ${f3(drift)}".` : ''}</div></div>
  ${clash}${serialNoteDl()}
  ${grid('dl.tools', DL_COLS, { num: 1, add: 'Add tool line', extraLabel: 'Tool register',
    rowCls: t => t.used === 'No' ? 'dl-unused' : '',
    extra: t => `${dlRegTag(t.sn)}${t.sn && used.has(akey(t.sn)) ? ' <span class="tag st-in" title="This serial is on a daily cost estimate">charged</span>' : ''}` })}
  <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px">
    ${canMove && toOut.length ? `<button type="button" class="btn pri" data-act="dlcheckout">Check ${toOut.length} tool${toOut.length > 1 ? 's' : ''} out to this job</button>` : ''}
    <button type="button" class="btn" data-act="dlfill">Fill sizes from BHA / tool register</button>
    ${J.mods.bha ? '<button type="button" class="btn" data-act="dlbha">Send tools to a BHA…</button>' : ''}
    ${J.mods.daily ? '<button type="button" class="btn" data-act="dlcost">Add tools to a daily cost estimate…</button>' : ''}
    <span style="flex:1"></span>${J.mods.daily ? '<button type="button" class="btn y" data-act="nextstep" data-to="daily">Next: Daily reports ›</button>' : ''}</div>
  <p class="small muted">Tool register column: <b>On this job</b> = checked out to this workbook; <b>Not checked out</b> = in the register and available — use the button to check it out; <b>Back in</b> = returned (the date fills in). <b>charged</b> = on a daily cost estimate.</p>
  <h2>Dispatched by</h2>
  <div class="form" style="max-width:40em">${fld(['dl.signName', 'Signature (name)'])}${fld(['dl.signDate', 'Date', 'date'])}</div>`;
};
function serialNoteDl() {
  const seen = {}; (J.dl.tools || []).forEach((t, i) => { const s = akey(t.sn); if (s) (seen[s] = seen[s] || []).push(i + 1); });
  const dup = Object.entries(seen).filter(([, r]) => r.length > 1);
  return dup.length ? `<div class="costchk bad" style="margin:0 0 8px"><b>⚠ Serial number on more than one line:</b> ${dup.map(([s, r]) => `${H(s)} (lines ${r.join(', ')})`).join(' · ')}.</div>` : '';
}

/* ----- actions ----- */
async function dlCheckout() {
  const ids = J.dl.tools.map(t => dlRegOf(t.sn)).filter(r => r && r.k === 'avail').map(r => r.t.id);
  if (!ids.length) return;
  try { const r = await API.checkout(META.id, ids); const ok = (r.results || []).filter(x => x.ok), bad = (r.results || []).filter(x => !x.ok);
    toast(`${ok.length} tool${ok.length === 1 ? '' : 's'} checked out to this job${bad.length ? ' · ' + bad.map(x => x.error).join('; ') : ''}`); DLREG = null; dlLoadReg(); }
  catch (e) { toast(e.message); }
}
function dlFillAll() {
  let n = 0; J.dl.tools.forEach(t => { if (akey(t.sn) && dlFillRow(t, (typeof assetFind === 'function' ? assetFind(t.sn) : null)).length) n++; });
  touch(); render(); toast(n ? `${n} line${n > 1 ? 's' : ''} filled in` : 'Nothing new to fill in — no matching serials in the BHA tab or tool register');
}
function dlPickDialog(title, intro, rows, extraHtml, goLabel, onGo) {
  const dlg = $('#dlg');
  dlg.innerHTML = `<h2 style="margin-top:0">${title}</h2><p class="small muted" style="margin-top:0">${intro}</p>${extraHtml || ''}
    <div style="max-height:46vh;overflow:auto"><table class="grid carry"><thead><tr><th><input type="checkbox" id="dp-all" aria-label="Select all"></th><th>Serial #</th><th>Description</th><th class="n">OD</th><th class="n">ID</th><th class="n">Length</th><th>Note</th></tr></thead><tbody>
    ${rows.map((o, k) => `<tr class="${o.off ? 'muted' : ''}"><td><input type="checkbox" class="dpk" value="${k}"${o.on && !o.off ? ' checked' : ''}${o.off ? ' disabled' : ''}></td><td>${H(o.t.sn || '')}</td><td>${H(o.t.desc || '')}</td><td class="n">${H(o.t.od || '')}</td><td class="n">${H(o.t.id || '')}</td><td class="n">${H(o.t.len || '')}</td><td class="small">${o.note || ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn ghost" data-close>Cancel</button> <button type="button" class="btn pri" id="dp-go">${goLabel}</button></div>`;
  const sync = () => { const b = [...dlg.querySelectorAll('input.dpk:not(:disabled)')], n = b.filter(x => x.checked).length; $('#dp-all').checked = b.length && n === b.length; $('#dp-go').disabled = !n; };
  dlg.onchange = ev => { if (ev.target.id === 'dp-all') dlg.querySelectorAll('input.dpk:not(:disabled)').forEach(x => { x.checked = ev.target.checked; }); sync(); };
  dlg.onclick = ev => { if (ev.target.closest('[data-close]')) return dlg.close(); if (ev.target.id !== 'dp-go') return; const pick = [...dlg.querySelectorAll('input.dpk:checked')].map(x => rows[+x.value]); dlg.close(); onGo(pick, dlg); };
  sync(); dlg.classList.add('wide'); dlg.addEventListener('close', () => dlg.classList.remove('wide'), { once: true }); dlg.showModal();
}
function dlToBha() {
  const tools = J.dl.tools.filter(t => dlFilled(t) && t.used !== 'No');
  if (!tools.length) { toast('No tool lines to send yet'); return; }
  const opts = J.bha.map((b, i) => `<option value="${i}">BHA ${H(b.name || i + 1)}${b.tools.length ? ` (${b.tools.length} tools)` : ' (empty)'}</option>`).join('') + '<option value="new">New BHA</option>';
  const rows = tools.map(t => { const inB = J.bha.some(b => (b.tools || []).some(x => akey(x.sn) && akey(x.sn) === akey(t.sn))); return { t, on: !inB, note: inB ? 'already on a BHA' : guessTid(t.desc) ? 'drawing picked automatically' : 'pick a drawing on the BHA tab' }; });
  dlPickDialog('Send tools to a BHA', 'Adds the ticked tools to the BHA with serial number, description and sizes. A drawing is picked from the library when the description matches; change it on the BHA tab. Put them in order (bottom first) there.',
    rows, `<div class="row" style="margin-bottom:8px"><label for="dp-bha"><b>BHA</b></label> <select id="dp-bha">${opts}</select></div>`, 'Add to BHA', (pick, dlg) => {
      const sel = document.getElementById('dp-bha'), v = sel ? sel.value : '0';
      let bi = v === 'new' ? J.bha.push(newBha(J.bha.length + 1)) - 1 : +v; const b = J.bha[bi];
      pick.forEach(o => { const t = o.t; b.tools.push({ tid: guessTid(t.desc), desc: t.desc || '', sn: t.sn || '', od: t.od || '', id: t.id || '', fnOd: t.fnOd || '', fnLen: t.fnLen || '', top: '', bot: '', len: t.len || '', rem: '' }); });
      touch(); ui.bha = bi; toast(`${pick.length} tool${pick.length > 1 ? 's' : ''} added to BHA ${b.name || bi + 1}`); view = 'bha'; render();
    });
}
function dlToCost() {
  const days = J.daily.days || [];
  const tools = J.dl.tools.filter(t => dlFilled(t) && String(t.desc || t.sn || '').trim());
  if (!tools.length) { toast('No tool lines to add yet'); return; }
  const dayOpts = days.map((d, i) => `<option value="${i}"${i === (ui.day || 0) ? ' selected' : ''}>Day ${i + 1}${d.date ? ' · ' + usDate(d.date) : ''}</option>`).join('');
  const build = di => tools.map(t => { const on = (days[di].costs || []).some(c => sameItem(c, t)); return { t, on: !on && t.used !== 'No', off: on, note: on ? `already on day ${di + 1}` : t.used === 'No' ? 'marked not used' : priceFor(t, di).note }; });
  const priceFor = (t, di) => { const a = typeof assetFind === 'function' ? assetFind(t.sn) : null; if (!a) return { p: '', note: 'no price in the asset list — enter it on the day' };
    const r = assetRates(a), before = days.slice(0, di).some(d => (d.costs || []).some(c => akey(c.sn) === akey(t.sn))); const p = before && r.add !== '' ? r.add : r.min;
    return { p, note: p !== '' ? `${money(num(p))} ${before ? 'additional-day' : 'first-day'} rate` : 'not priced in the asset list' }; };
  const open = di => dlPickDialog('Add tools to a daily cost estimate', 'Adds the ticked tools as cost lines with quantity, serial number and description; the price comes from the asset list (first-day or additional-day rate). Check the lines on the day afterwards.',
    build(di), `<div class="row" style="margin-bottom:8px"><label for="dp-day"><b>Day</b></label> <select id="dp-day">${dayOpts}</select></div>`, 'Add to day', pick => {
      const d = days[di], keep = (d.costs || []).filter(c => Object.keys(c).some(k => String(c[k] ?? '').trim()));
      d.costs = keep.concat(pick.map(o => ({ sn: o.t.sn || '', desc: o.t.desc || '', q: o.t.q || '1', p: priceFor(o.t, di).p, d: '' })));
      touch(); ui.day = di; toast(`${pick.length} line${pick.length > 1 ? 's' : ''} added to day ${di + 1}'s cost estimate`); view = 'daily'; render();
    });
  open(Math.min(ui.day || 0, days.length - 1));
  const sel = document.getElementById('dp-day'); if (sel) sel.onchange = () => { const v = +sel.value; $('#dlg').close(); setTimeout(() => { open(v); const s2 = document.getElementById('dp-day'); if (s2) { s2.value = String(v); s2.onchange = sel.onchange; } }, 0); };
}

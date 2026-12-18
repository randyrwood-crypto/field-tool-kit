/* ================= tool inventory and billing (screens, workbook tabs, demo storage) ================= */
const TOOL_ST = PERMS.TOOL_STATUS;
const toolTag = s => `<span class="tag ts-${H(s)}">${H(TOOL_ST[s] || s)}</span>`;
const catalog = () => (typeof TL !== 'undefined' ? TL.tools : []).map(t => ({ id: t[0], name: t[1], cat: t[2] }));
const catOf = id => catalog().find(c => c.id === id);
const statusTag = s => ({ submitted: '<span class="tag st-sub">Waiting for approval</span>', returned: '<span class="tag warn">Sent back</span>', billing: '<span class="tag st-bill">Sent to billing</span>', invoiced: '<span class="tag st-inv">Invoiced</span>', approved: '<span class="tag">Archived</span>' })[s] || '';
const dt = v => v ? new Date(v).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';

/* ----- server calls (through the offline layer: these need a connection, so two jobs can never grab the same tool) ----- */
if (MODE === 'server') {
  const n = (m, u, b) => OfflineApi.net(m, u, b).catch(e => { if (e && e.status === 0) e.message = 'You are offline. Tools and billing need an internet connection, so the register stays right for everyone.'; throw e; });
  const jid = id => encodeURIComponent(id);
  Object.assign(OfflineApi, {
    listTools: () => n('GET', '/api/tools'), addTool: b => n('POST', '/api/tools', b), updateTool: (id, b) => n('PATCH', '/api/tools/' + id, b), toolHistory: id => n('GET', `/api/tools/${id}/history`),
    jobTools: id => n('GET', `/api/jobs/${jid(id)}/tools`), checkout: (id, ids) => n('POST', `/api/jobs/${jid(id)}/tools/checkout`, { tool_ids: ids }), checkin: (id, items) => n('POST', `/api/jobs/${jid(id)}/tools/checkin`, { items }),
    toolCharges: id => n('GET', `/api/jobs/${jid(id)}/tool-charges`),
    getPriceBook: () => n('GET', '/api/pricebook'), savePriceBook: pb => n('PUT', '/api/pricebook', pb),
    archiveJob: (id, on) => n('POST', `/api/jobs/${jid(id)}/archive`, { archived: on }),
    listInvoices: () => n('GET', '/api/invoices'), getInvoice: id => n('GET', `/api/jobs/${jid(id)}/invoice`), saveInvoice: (id, invoice) => n('PUT', `/api/jobs/${jid(id)}/invoice`, { invoice })
  });
}

/* ----- demo: the same rules, kept in this browser ----- */
function demoInvSummary(r) { const inv = r.invoice || {}; if (!inv.lines) return null; return { number: inv.number || '', total: OPS.invoiceTotals(inv).total, date: inv.date || '' }; }
function demoInvoiceStep(st, r, action, u) {
  const pb = st.pricebook || {}, now = new Date().toISOString().slice(0, 10);
  if (action === 'approve' && !(r.invoice && r.invoice.lines)) r.invoice = OPS.draftInvoice(r.data, pb, now);
  if (action === 'invoice') {
    if (!(r.invoice && r.invoice.lines)) r.invoice = OPS.draftInvoice(r.data, pb, now);
    if (!r.invoice.lines.length) throw { status: 400, message: 'The invoice has no lines.' };
    if (!r.invoice.number) { const k = Number(pb.nextInvoice) || 10001; r.invoice.number = (pb.prefix ?? 'INV-') + k; pb.nextInvoice = k + 1; }
    r.invoice.finalized_at = new Date().toISOString(); r.invoice.finalized_by = u.id;
  }
  if (action === 'reopen' && r.status === 'invoiced' && r.invoice) r.invoice = { ...r.invoice, number: '', finalized_at: null, finalized_by: null, voided: r.invoice.number };
}
function demoSeedOps(st, ids) {
  const at = (d, h = 14) => { const x = new Date(); x.setDate(x.getDate() - d); x.setHours(h, 0, 0, 0); return x.toISOString(); };
  const T = (serial, catalog_id, name, district, od, conn, status = 'available') => ({ id: 0, serial, catalog_id, name, category: (catOf(catalog_id) || {}).cat || '', district, status, job_id: null, od, id_size: '', conn, notes: '' });
  const tools = [T('JA-318-04', 'T191', 'Jar, accelerator 3-1/8"', 'East Texas', '3.125', '2-3/8 REG'), T('JA-318-07', 'T191', 'Jar, accelerator 3-1/8"', 'East Texas', '3.125', '2-3/8 REG'),
    T('OS-375-12', 'T235', 'Overshot S150 3-3/4"', 'East Texas', '3.75', '2-3/8 REG'), T('OS-375-15', 'T235', 'Overshot S150 3-3/4"', 'East Texas', '3.75', '2-3/8 REG'),
    T('BS-318-02', 'T040', 'Bumper sub 3-1/8"', 'East Texas', '3.125', '2-3/8 REG'), T('JM-450-03', 'T150', 'Junk mill 4-1/2"', 'East Texas', '4.5', '2-3/8 REG', 'inspection'),
    T('SP-275-01', 'T300', 'Spear, releasing 2-3/4"', 'East Texas', '2.75', '2-3/8 REG', 'repair'),
    T('JA-318-21', 'T191', 'Jar, accelerator 3-1/8"', 'West Texas', '3.125', '2-3/8 REG'), T('OS-375-30', 'T235', 'Overshot S150 3-3/4"', 'West Texas', '3.75', '2-3/8 REG'), T('BS-318-11', 'T040', 'Bumper sub 3-1/8"', 'West Texas', '3.125', '2-3/8 REG')];
  tools.forEach((t, i) => { t.id = i + 1; t.updated_at = at(30); });
  const cat = { 'T191': 'T161', 'T235': 'T105', 'T040': 'T159', 'T150': 'T036', 'T300': 'T119' };   // drawing-library ids: fishing jar, overshot, bumper sub, junk mill, releasing spear
  tools.forEach(t => { t.catalog_id = cat[t.catalog_id] || t.catalog_id; t.category = (catOf(t.catalog_id) || {}).cat || ''; });
  const ev = []; let eid = 1; const E = (tool, job, action, d, by, note = '') => ev.push({ id: eid++, tool_id: tool, job_id: job, action, at: at(d), by_user: by, note });
  tools.forEach(t => E(t.id, null, 'created', 60, 3));
  /* a finished job last month: jar back, overshot sold */
  E(2, ids.billing, 'checkout', 45, 6); E(4, ids.billing, 'checkout', 45, 6); E(2, ids.billing, 'return', 42, 6); E(4, ids.billing, 'sold', 42, 6, 'Left with customer at their request'); E(2, null, 'inspected', 40, 3, 'Passed');
  tools[3].status = 'sold';
  /* open jobs: tools out now */
  const daysA = Math.min(new Date().getDate(), 3) - 1, daysC = Math.min(new Date().getDate(), 2) - 1;
  E(1, ids.east, 'checkout', daysA, 5); E(3, ids.east, 'checkout', daysA, 5); tools[0].status = tools[2].status = 'on_job'; tools[0].job_id = tools[2].job_id = ids.east;
  E(8, ids.west, 'checkout', daysC, 8); tools[7].status = 'on_job'; tools[7].job_id = ids.west;
  E(6, ids.billing, 'checkout', 45, 6); E(6, ids.billing, 'return', 42, 6);
  st.tools = tools; st.toolEvents = ev.sort((a, b) => a.at.localeCompare(b.at)); st.nextTool = tools.length + 1; st.nextToolEvent = eid;
  const item = (code, description, type, price, add_price, sale_price, lih_price, catalog_id, taxable = true) => ({ code, description, type, unit: type === 'rental' ? 'day' : 'ea', price, add_price, sale_price, lih_price, account: '', taxable, catalog: catalog_id || '' });
  st.pricebook = { items: [item('JARA-318', 'JAR, ACCELERATOR, 3-1/8" OD WITH 2-3/8" REG CONN.', 'rental', 1800, 900, '', 28500, tools[0].catalog_id), item('S161', 'OVERSHOT, S150, 3-3/4" 2-3/8" REG BOX', 'rental', 500, 250, 9800, 9800, tools[2].catalog_id),
    item('BSUB-318', 'BUMPER SUB, 3-1/8" OD', 'rental', 650, 325, '', 14200, tools[4].catalog_id), item('JM-450', 'JUNK MILL, 4-1/2"', 'rental', 450, 225, 3800, 3800, tools[5].catalog_id), item('SPR-275', 'SPEAR, RELEASING, 2-3/4"', 'rental', 700, 350, '', 16500, tools[6].catalog_id),
    item('SUP12', 'FISHING TOOL SUPERVISOR', 'service', 1850, 1850, '', ''), item('MILEAGE', 'OPERATOR MILEAGE, TRUCK & FUEL', 'charge', 385, 385, '', ''), item('INSP', 'INSPECTION OF TOOLS, PER CONNECTION', 'service', 36, '', '', ''), item('DIESEL', 'DIESEL FUEL CHARGES PER GALLON', 'consumable', 7, '', '', '', '', false)],
    defaultAccount: '', terms: 'Net 30', prefix: 'INV-', nextInvoice: 10001, accounting: { package: '' } };
  const r = st.jobs[ids.billing]; if (r) r.invoice = OPS.draftInvoice(r.data, st.pricebook, at(30).slice(0, 10));
  (ids.invoiced || []).forEach((id, i) => { const x = st.jobs[id]; if (!x) return; x.invoice = { ...OPS.draftInvoice(x.data, st.pricebook, x.data.gi.end), number: 'INV-' + (10001 - ids.invoiced.length + i), finalized_at: x.data.gi.end + 'T16:00:00Z', finalized_by: 9 }; x.archived = true; });
}
function demoOps(S, need, persist, names, out, fail, clone) {
  const st = () => { const s = S(); s.tools = s.tools || []; s.toolEvents = s.toolEvents || []; s.pricebook = s.pricebook || { items: [], terms: 'Net 30', prefix: 'INV-', nextInvoice: 10001 }; return s; };
  const job = (u, id) => { const r = st().jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.'); return r; };
  const label = id => { const r = st().jobs[id]; if (!r) return null; const s = jobSummary(r.data); return { id, ticket: s.ticket, customer: s.customer, well: s.well, district: r.district, owner_id: r.owner_id, crew: r.crew || [], status: r.status || 'active' }; };
  const tOut = (t, u) => ({ ...clone(t), job: t.job_id ? label(t.job_id) : null, can_manage: PERMS.canManageTools(u, t.district) });
  const event = (tool_id, job_id, action, by, note) => { const s = st(); s.toolEvents.push({ id: s.nextToolEvent = (s.nextToolEvent || 1) + 1, tool_id, job_id: job_id || null, action, at: new Date().toISOString(), by_user: by, note: String(note || '').slice(0, 500) }); };
  const day = () => new Date().toISOString().slice(0, 10);
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  const serialTaken = (serial, not) => st().tools.some(t => t.id !== not && t.status !== 'retired' && t.serial.toLowerCase() === serial.toLowerCase());
  return {
    async listTools() { const u = need(); return st().tools.filter(t => PERMS.canSeeTools(u, t.district) || (t.job_id && st().jobs[t.job_id] && PERMS.canViewJob(u, st().jobs[t.job_id]))).sort((a, b) => a.district.localeCompare(b.district) || a.name.localeCompare(b.name) || a.serial.localeCompare(b.serial)).map(t => tOut(t, u)); },
    async addTool(b) { const u = need(), district = u.role === 'admin' ? str(b.district, 80) : u.district; if (!PERMS.canManageTools(u, district)) fail(403, 'Only a dispatcher, manager or admin can add tools.');
      const serial = str(b.serial, 60), name = str(b.name, 120); if (!serial || !name) fail(400, 'Enter the serial number and the tool.'); if (serialTaken(serial)) fail(409, `Serial ${serial} is already in the register.`);
      const s = st(), t = { id: s.nextTool = (s.nextTool || s.tools.length + 1), serial, catalog_id: str(b.catalog_id, 10), name, category: str(b.category, 60), district, status: 'available', job_id: null, od: str(b.od, 20), id_size: str(b.id_size, 20), conn: str(b.conn, 60), notes: str(b.notes, 500), updated_at: new Date().toISOString() };
      s.nextTool++; s.tools.push(t); event(t.id, null, 'created', u.id); persist(); return tOut(t, u); },
    async updateTool(id, b) { const u = need(), t = st().tools.find(x => x.id === Number(id)); if (!t) fail(404, 'Tool not found.'); if (!PERMS.canManageTools(u, t.district)) fail(403, 'Only a dispatcher, manager or admin of this district can change this tool.');
      const f = {}; for (const [k, n] of [['serial', 60], ['catalog_id', 10], ['name', 120], ['category', 60], ['od', 20], ['id_size', 20], ['conn', 60], ['notes', 500]]) if (b[k] !== undefined) f[k] = str(b[k], n);
      if (u.role === 'admin' && b.district !== undefined) f.district = str(b.district, 80);
      let action = 'edited';
      if (b.status !== undefined && b.status !== t.status) { const from = t.status, to = String(b.status), ok = { inspection: ['available', 'repair'], repair: ['available', 'retired'], available: ['repair', 'retired'], lost: ['available'], retired: ['available'] }[from] || [];
        if (!ok.includes(to)) fail(400, from === 'on_job' ? 'This tool is on a job. Check it in from that workbook first.' : `A tool that is ${TOOL_ST[from]} cannot be set to ${TOOL_ST[to] || to}.`);
        f.status = to; action = from === 'inspection' && to === 'available' ? 'inspected' : to === 'repair' ? 'repair' : to === 'retired' ? 'retired' : from === 'lost' ? 'recovered' : 'available'; }
      if (f.serial && serialTaken(f.serial, t.id)) fail(409, `Serial ${f.serial} is already in the register.`);
      Object.assign(t, f, { updated_at: new Date().toISOString() }); event(t.id, null, action, u.id, b.note); persist(); return tOut(t, u); },
    async toolHistory(id) { const u = need(), t = st().tools.find(x => x.id === Number(id)); if (!t) fail(404, 'Tool not found.');
      const ev = st().toolEvents.filter(e => e.tool_id === t.id), used = {};
      ev.filter(e => e.job_id).forEach(e => { const j = label(e.job_id) || { id: e.job_id, ticket: '(deleted workbook)' }; used[e.job_id] = used[e.job_id] || { ...j, from: e.at, to: null, end: null, visible: !!st().jobs[e.job_id] && PERMS.canViewJob(u, st().jobs[e.job_id]) }; if (['return', 'sold', 'lost'].includes(e.action)) { used[e.job_id].to = e.at; used[e.job_id].end = e.action; } });
      const jl = Object.values(used).map(j => ({ ...j, days: OPS.daysBetween(j.from, j.to || day()) }));
      return { tool: tOut(t, u), events: ev.map(e => ({ action: e.action, at: e.at, by_name: names(e.by_user), note: e.note, job: e.job_id ? (label(e.job_id) || { id: e.job_id, ticket: '(deleted)' }) : null })).reverse(), jobs: jl.reverse(), totals: { jobs: jl.length, days: jl.reduce((a, j) => a + j.days, 0), customers: new Set(jl.map(j => j.customer).filter(Boolean)).size } }; },
    async jobTools(id) { const u = need(), r = job(u, id), ev = st().toolEvents.filter(e => e.job_id === id), byId = Object.fromEntries(st().tools.map(t => [t.id, t]));
      return { can_move: PERMS.canMoveTools(u, r), tools: OPS.toolStints(ev, day()).map(s => { const t = byId[s.tool_id] || {}; return { tool_id: s.tool_id, serial: t.serial, name: t.name, catalog_id: t.catalog_id, od: t.od, status: t.status, out: s.from, back: s.to, end: s.end, days: s.days, on_job_now: t.job_id === id }; }),
        events: ev.map(e => ({ tool_id: e.tool_id, action: e.action, at: e.at, by_name: names(e.by_user), note: e.note })).reverse() }; },
    async checkout(id, ids) { const u = need(), r = job(u, id); if (!PERMS.canMoveTools(u, r)) fail(403, 'You cannot check tools out to this workbook.');
      const res = ids.map(Number).map(tid => { const t = st().tools.find(x => x.id === tid); if (!t) return { id: tid, ok: false, error: 'not found' };
        if (t.status !== 'available') return { id: tid, ok: false, error: t.status === 'on_job' ? `${t.serial} is already on another job` : `${t.serial} is ${TOOL_ST[t.status]}` };
        if (!PERMS.canSeeTools(u, t.district)) return { id: tid, ok: false, error: `${t.serial} belongs to another district` };
        t.status = 'on_job'; t.job_id = id; t.updated_at = new Date().toISOString(); event(t.id, id, 'checkout', u.id); return { id: tid, ok: true, serial: t.serial }; });
      persist(); return { results: res }; },
    async checkin(id, items) { const u = need(), r = job(u, id); if (!PERMS.canMoveTools(u, r) && !PERMS.canManageTools(u, r.district)) fail(403, 'You cannot check tools in on this workbook.');
      const next = { return: 'inspection', sold: 'sold', lost: 'lost' };
      const res = items.map(it => { const t = st().tools.find(x => x.id === Number(it.tool_id)); if (!next[it.action]) return { id: it.tool_id, ok: false, error: 'pick Returned, Sold or Lost in hole' };
        if (!t || t.job_id !== id || t.status !== 'on_job') return { id: it.tool_id, ok: false, error: 'not checked out to this workbook' };
        t.status = next[it.action]; t.job_id = null; t.updated_at = new Date().toISOString(); event(t.id, id, it.action, u.id, it.note); return { id: t.id, ok: true, serial: t.serial }; });
      persist(); return { results: res }; },
    async toolCharges(id) { const u = need(); job(u, id); return { lines: OPS.toolCharges(st().toolEvents.filter(e => e.job_id === id), Object.fromEntries(st().tools.map(t => [t.id, t])), st().pricebook, day()) }; },
    async getPriceBook() { need(); return clone(st().pricebook); },
    async savePriceBook(pb) { const u = need(); if (!PERMS.canEditPriceBook(u)) fail(403, 'Only billing or an admin can change the price book.');
      const seen = new Set(); for (const i of pb.items) { const k = String(i.code || '').trim().toLowerCase(); if (!k) continue; if (seen.has(k)) fail(400, `Item ${i.code} is listed twice.`); seen.add(k); }
      st().pricebook = { ...st().pricebook, ...clone(pb), items: clone(pb.items).filter(i => String(i.code || '').trim()) }; persist(); return clone(st().pricebook); },
    async archiveJob(id, on) { const u = need(), r = job(u, id); if (!PERMS.canArchive(u, r)) fail(403, 'Only a manager of this district, billing or an admin can archive workbooks.');
      r.archived = !!on; r.status_log = [...(r.status_log || []), { action: on ? 'archive' : 'unarchive', status: r.status || 'active', by: u.id, at: new Date().toISOString(), note: '' }]; r.updated_at = new Date().toISOString(); persist(); return out(r, u); },
    async listInvoices() { const u = need(); if (!PERMS.isBilling(u)) fail(403, 'Only billing and admins can see invoices.');
      return Object.values(st().jobs).filter(r => ['billing', 'invoiced'].includes(r.status)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(r => { const s = jobSummary(r.data), inv = r.invoice || {}, t = inv.lines ? OPS.invoiceTotals(inv) : null;
        return { id: r.id, district: r.district, customer: s.customer, well: s.well, ticket: s.ticket, start_date: s.start, owner_name: names(r.owner_id), status: r.status, ticket_amount: s.amount, number: inv.number || '', date: inv.date || '', total: t ? t.total : s.amount, finalized_at: inv.finalized_at || null }; }); },
    async getInvoice(id) { const u = need(), r = job(u, id); if (!PERMS.isBilling(u) && !PERMS.isArchived(r)) fail(403, 'There is no invoice yet.');
      let inv = r.invoice; const fresh = !(inv && inv.lines); if (fresh) inv = OPS.draftInvoice(r.data, st().pricebook, day());
      return { invoice: { ...clone(inv), finalized_by_name: inv.finalized_by ? names(inv.finalized_by) : '' }, totals: OPS.invoiceTotals(inv), fresh }; },
    async saveInvoice(id, invoice) { const u = need(), r = job(u, id); if (!PERMS.canInvoice(u, r)) fail(403, 'Only billing can change the invoice, and only before it is finalized.');
      r.invoice = OPS.cleanInvoice({ ...invoice, number: (r.invoice || {}).number || '', finalized_at: null, finalized_by: null }); r.updated_at = new Date().toISOString(); persist(); return { ...out(r, u), invoice: clone(r.invoice) }; }
  };
}

/* ----- screen data ----- */
let TOOLS = [], TF = { status: '', district: '', q: '' }, INVOICES = [], PB = null, PB_DIRTY = false;
async function opsLoad(screen) {
  if (screen === 'tools') { TOOLS = await API.listTools(); if (PERMS.isBilling(ME) && !PB) PB = await API.getPriceBook().catch(() => null); }
  if (screen === 'billing') { [INVOICES, PB] = await Promise.all([API.listInvoices(), API.getPriceBook()]); PB_DIRTY = false; }
}

/* ----- Tools screen: the register ----- */
SCR.tools = () => {
  const manageAny = ['admin', 'manager', 'dispatcher'].includes(ME.role), admin = ME.role === 'admin';
  const q = TF.q.trim().toLowerCase(), dists = [...new Set(TOOLS.map(t => t.district))].sort();
  const list = TOOLS.filter(t => (!TF.status || t.status === TF.status) && (!TF.district || t.district === TF.district) && (!q || [t.serial, t.name, t.category, t.od, t.conn, t.job && t.job.customer, t.job && t.job.ticket].join(' ').toLowerCase().includes(q)));
  const cnt = s => TOOLS.filter(t => t.status === s).length;
  const opt = (v, l, cur) => `<option value="${H(v)}"${String(cur) === String(v) ? ' selected' : ''}>${H(l)}</option>`;
  const acts = t => {
    if (!t.can_manage) return '';
    if (t.status === 'on_job' && t.job) return `<button type="button" class="btn sm" data-sh="op" data-op="tjob" data-id="${H(t.job.id)}">Check in…</button>`;
    const b = (to, l, cls = '') => `<button type="button" class="btn sm ${cls}" data-sh="op" data-op="tstatus" data-id="${t.id}" data-to="${to}">${l}</button>`;
    return { inspection: b('available', 'Passed inspection', 'pri') + b('repair', 'Needs repair'), repair: b('available', 'Back in service') + b('retired', 'Retire', 'ghost'), available: b('repair', 'Send to repair', 'ghost') + b('retired', 'Retire', 'ghost'), lost: b('available', 'Recovered'), retired: b('available', 'Back in service', 'ghost') }[t.status] || '';
  };
  return `<div class="head"><div><h1>Tools</h1><p>Every serialized tool, where it is, and every job it has been on. A tool on one job cannot be checked out to another until it is checked back in.</p></div>
    <div class="tiles"><div class="tile"><span>Available</span><b>${cnt('available')}</b></div><div class="tile"><span>On a job</span><b>${cnt('on_job')}</b></div><div class="tile"><span>Inspection / repair</span><b>${cnt('inspection') + cnt('repair')}</b></div><div class="tile"><span>Sold / lost</span><b>${cnt('sold') + cnt('lost')}</b></div></div></div>
  ${assetPanel()}
  ${manageAny ? `<details class="panel addtool"${TOOLS.length ? '' : ' open'}><summary><b>Add a tool to the register</b></summary><form id="addtool" class="row" style="margin-top:10px">
    <div class="fld"><label for="at-serial">Serial #</label><input id="at-serial" required autocapitalize="characters" placeholder="JA-318-04"></div>
    <div class="fld grow"><label for="at-cat">Tool (from the drawing library, or type your own)</label><input id="at-cat" list="at-catlist" required placeholder="Start typing: jar, overshot, spear…"><datalist id="at-catlist">${catalog().map(c => `<option value="${H(c.name)} · ${H(c.id)}">${H(c.cat)}</option>`).join('')}</datalist></div>
    <div class="fld"><label for="at-od">OD (in)</label><input id="at-od" inputmode="decimal" style="width:6em"></div>
    <div class="fld"><label for="at-id">ID (in)</label><input id="at-id" inputmode="decimal" style="width:6em"></div>
    <div class="fld"><label for="at-conn">Connection</label><input id="at-conn" placeholder="2-3/8 REG" style="width:9em"></div>
    ${admin ? `<div class="fld"><label for="at-dist">District</label><select id="at-dist">${(SETTINGS.districts || []).map(d => opt(d.name, d.name, '')).join('')}</select></div>` : ''}
    <div class="fld grow"><label for="at-notes">Notes</label><input id="at-notes"></div>
    <button class="btn pri" type="submit">Add tool</button></form></details>` : ''}
  <div class="panel filters">
    <div class="fld"><label for="tf-status">Status</label><select id="tf-status" data-tf="status">${opt('', 'All statuses', TF.status)}${Object.entries(TOOL_ST).map(([k, l]) => opt(k, l, TF.status)).join('')}</select></div>
    ${dists.length > 1 ? `<div class="fld"><label for="tf-dist">District</label><select id="tf-dist" data-tf="district">${opt('', 'All districts', TF.district)}${dists.map(d => opt(d, d, TF.district)).join('')}</select></div>` : ''}
    <div class="fld grow"><label for="tf-q">Search</label><input id="tf-q" data-tf="q" value="${H(TF.q)}" placeholder="Serial, tool, size, customer, ticket…" autocomplete="off"></div></div>
  ${list.length ? `<div class="scroll"><table class="grid dash tools"><thead><tr><th>Serial #</th><th>Tool</th><th class="hide-sm">Size / connection</th>${dists.length > 1 ? '<th class="hide-sm">District</th>' : ''}<th>Status</th><th>Where</th><th></th></tr></thead><tbody>
    ${list.map(t => `<tr><td><button type="button" class="linkbtn" data-sh="op" data-op="thist" data-id="${t.id}"><b>${H(t.serial)}</b></button></td><td>${H(t.name)}${t.category ? `<div class="small muted">${H(t.category)}</div>` : ''}</td>
      <td class="hide-sm small">${H([t.od && t.od + '" OD', t.id_size && t.id_size + '" ID', t.conn].filter(Boolean).join(' · '))}</td>${dists.length > 1 ? `<td class="hide-sm small">${H(t.district)}</td>` : ''}<td>${toolTag(t.status)}</td>
      <td class="small">${t.job ? `<button type="button" class="linkbtn" data-sh="open" data-id="${H(t.job.id)}">${H(t.job.ticket || 'No ticket #')}</button> · ${H(t.job.customer || '')}<div class="muted">${H(t.job.well || '')}</div>` : t.status === 'available' ? '<span class="muted">In the yard</span>' : ''}</td>
      <td class="acts"><button type="button" class="btn sm" data-sh="op" data-op="thist" data-id="${t.id}">History</button>${acts(t)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty">${TOOLS.length ? 'No tools match these filters.' : manageAny ? 'No tools in the register yet. Add your serialized tools above; supervisors then check them out to their workbooks.' : 'No tools in the register yet. A dispatcher or manager adds them.'}</div>`}`;
};
async function toolHistoryDialog(id) {
  let h; try { h = await API.toolHistory(id); } catch (e) { return toast(e.message); }
  const t = h.tool, dlg = $('#dlg'), word = { created: 'Added to the register', checkout: 'Checked out', return: 'Returned — to inspection', sold: 'Sold', lost: 'Lost in hole', inspected: 'Passed inspection — available', repair: 'Sent to repair', retired: 'Retired', recovered: 'Recovered — available', available: 'Back in service', edited: 'Details edited' };
  dlg.innerHTML = `<h2 style="margin-top:0">${H(t.serial)} · ${H(t.name)}</h2><p class="muted" style="margin-top:-6px">${toolTag(t.status)} ${H(t.district)}${t.job ? ` · on ${H(t.job.ticket || '')} ${H(t.job.customer || '')}` : ''}</p>
    <div class="tiles" style="margin:8px 0 14px"><div class="tile"><span>Jobs</span><b>${h.totals.jobs}</b></div><div class="tile"><span>Days out</span><b>${h.totals.days}</b></div><div class="tile"><span>Customers</span><b>${h.totals.customers}</b></div></div>
    <h3>Jobs</h3>${h.jobs.length ? `<div class="scroll"><table class="grid dash"><thead><tr><th>Ticket</th><th>Customer / well</th><th>Out</th><th>Back</th><th class="n">Days</th><th>Ended</th></tr></thead><tbody>${h.jobs.map(j => `<tr><td>${j.visible ? `<button type="button" class="linkbtn" data-sh="open" data-id="${H(j.id)}" data-close>${H(j.ticket || 'No ticket #')}</button>` : H(j.ticket || '')}</td><td class="small">${H(j.customer || '')}<div class="muted">${H(j.well || '')}</div></td><td class="small">${dt(j.from)}</td><td class="small">${j.to ? dt(j.to) : '<b>Still out</b>'}</td><td class="n">${j.days}</td><td class="small">${j.end ? H({ return: 'Returned', sold: 'Sold', lost: 'Lost in hole' }[j.end]) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Not on any job yet.</p>'}
    <h3>Every event</h3><ul class="plist">${h.events.map(e => `<li><b>${H(word[e.action] || e.action)}</b>${e.job ? ` · ${H(e.job.ticket || '')} ${H(e.job.customer || '')}` : ''}<br><span class="small muted">${H(new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))} · ${H(e.by_name)}${e.note ? ' · “' + H(e.note) + '”' : ''}</span></li>`).join('')}</ul>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Close</button></div>`;
  dlg.showModal(); dlg.onclick = ev => { if (ev.target.closest('[data-close]') || ev.target === dlg) dlg.close(); };
}
function noteDialog(title, text, label, placeholder, required, then) {
  const dlg = $('#dlg');
  dlg.innerHTML = `<h2 style="margin-top:0">${H(title)}</h2><p>${H(text)}</p><form id="ndform"><textarea id="nd-note" rows="3" style="width:100%" placeholder="${H(placeholder)}"${required ? ' required' : ''}></textarea>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn ghost" data-close>Cancel</button><button type="submit" class="btn pri">${H(label)}</button></div></form>`;
  dlg.showModal(); setTimeout(() => $('#nd-note').focus(), 30);
  dlg.onclick = ev => { if (ev.target.closest('[data-close]')) dlg.close(); };
  $('#ndform').onsubmit = ev => { ev.preventDefault(); const n = $('#nd-note').value.trim(); if (required && !n) return; dlg.close(); then(n); };
}

/* ----- workbook tab: tools on this job ----- */
let JT = null;
function toolsView() {
  setTimeout(loadJobTools, 0);
  return `<div class="head"><div><h1>Tools on this job</h1><p>Check serialized tools out to this workbook and back in when the job is done. Each tool can be on only one job at a time; returned tools go to inspection before they are available again.</p></div></div><div id="jtbox" class="muted">Loading tools…</div>`;
}
async function loadJobTools() {
  const box = $('#jtbox'); if (!box || !META) return;
  let avail = [];
  try { JT = await API.jobTools(META.id); if (JT.can_move) avail = (await API.listTools()).filter(t => t.status === 'available' && PERMS.same(t.district, META.district)); }
  catch (e) { box.textContent = e.message; return; }
  box.classList.remove('muted');
  const now = JT.tools.filter(t => t.on_job_now), past = JT.tools.filter(t => !t.on_job_now), can = JT.can_move, canIn = can || PERMS.canManageTools(ME, META.district);
  const tab = document.querySelector('[data-view="tools"] .cnt'); if (tab) tab.textContent = now.length || '';
  const endW = { return: 'Returned', sold: 'Sold', lost: 'Lost in hole' };
  box.innerHTML = `<h2>On location now${now.length ? ` <span class="count">${now.length}</span>` : ''}</h2>
  ${now.length ? `<div class="scroll"><table class="grid dash"><thead><tr>${canIn ? '<th style="width:2em"></th>' : ''}<th>Serial #</th><th>Tool</th><th>Out since</th><th class="n">Days</th>${canIn ? '<th>Check in as</th><th>Note</th>' : ''}</tr></thead><tbody>
    ${now.map(t => `<tr><td${canIn ? '' : ' hidden'}><input type="checkbox" class="ci-pick" value="${t.tool_id}" data-keep aria-label="Check in ${H(t.serial)}"></td><td><button type="button" class="linkbtn" data-sh="op" data-op="thist" data-id="${t.tool_id}"><b>${H(t.serial)}</b></button></td><td>${H(t.name)}</td><td class="small">${H(usDate(t.out))}</td><td class="n">${t.days}</td>
      ${canIn ? `<td><select class="ci-act" data-t="${t.tool_id}" data-keep aria-label="How ${H(t.serial)} comes back"><option value="return">Returned</option><option value="sold">Sold to customer</option><option value="lost">Lost in hole</option></select></td><td><input class="ci-note" data-t="${t.tool_id}" data-keep placeholder="optional" aria-label="Note for ${H(t.serial)}"></td>` : ''}</tr>`).join('')}</tbody></table></div>
    ${canIn ? '<div class="row" style="margin-top:8px"><button type="button" class="btn pri" data-sh="op" data-op="checkin">Check in selected</button><span class="small muted">Returned tools go to inspection. Sold and lost tools come off the register and add their own line to the tool charges.</span></div>' : ''}`
    : '<p class="muted">No tools checked out to this job.</p>'}
  ${can ? `<h2>Check out tools</h2>${avail.length ? `<div class="panel"><div class="fld grow" style="margin-bottom:8px"><label for="co-q">Find</label><input id="co-q" data-keep placeholder="Serial, tool or size" autocomplete="off"></div>
    <div class="colist">${avail.map(t => `<label class="crewpick" data-s="${H([t.serial, t.name, t.od, t.conn].join(' ').toLowerCase())}"><input type="checkbox" class="co-pick" value="${t.id}" data-keep> <b>${H(t.serial)}</b> ${H(t.name)}<small>${H([t.od && t.od + '" OD', t.conn].filter(Boolean).join(' · '))}</small></label>`).join('')}</div>
    <div class="row" style="margin-top:10px"><button type="button" class="btn pri" data-sh="op" data-op="checkout">Check out selected</button><span class="small muted">Only tools that are available in the ${H(META.district)} yard are listed.</span></div></div>` : `<p class="muted">No tools are available in the ${H(META.district)} yard right now.</p>`}` : ''}
  ${past.length ? `<h2>Back from this job</h2><div class="scroll"><table class="grid dash"><thead><tr><th>Serial #</th><th>Tool</th><th>Out</th><th>Back</th><th class="n">Days</th><th>Came back as</th><th>Now</th></tr></thead><tbody>${past.map(t => `<tr><td><button type="button" class="linkbtn" data-sh="op" data-op="thist" data-id="${t.tool_id}">${H(t.serial)}</button></td><td>${H(t.name)}</td><td class="small">${H(usDate(t.out))}</td><td class="small">${H(usDate(t.back))}</td><td class="n">${t.days}</td><td>${H(endW[t.end] || '')}</td><td>${toolTag(t.status)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${JT.tools.length && J.mods.ft && !RO ? `<div class="panel" style="margin-top:16px"><h3 style="margin-top:0">Tool charges</h3><p class="small" style="margin-top:0">Adds a rental line for each tool (first day plus additional days, priced from the price book), and a line for any tool sold or lost in hole. Lines added before are replaced, so you can run it again as the job goes on.</p><button type="button" class="btn" data-sh="op" data-op="charges">Add tool charges to the field ticket</button></div>` : ''}`;
}

/* ----- workbook tab: invoice (after approval) ----- */
let INV = null;
function invoiceView() {
  setTimeout(loadInvoice, 0);
  return `<div class="head"><div><h1>Invoice</h1><p>Built from the approved field ticket. Billing checks it, adjusts it if needed, and finalizes it.</p></div></div><div id="invbox" class="muted">Loading invoice…</div>`;
}
async function loadInvoice() {
  const box = $('#invbox'); if (!box || !META) return;
  try { INV = await API.getInvoice(META.id); } catch (e) { box.textContent = e.message; return; }
  drawInvoice();
}
function drawInvoice() {
  const box = $('#invbox'); if (!box || !INV) return;
  box.classList.remove('muted');
  const inv = INV.invoice, ed = !!META.can_invoice, t = OPS.invoiceTotals(inv), k = ed ? ' data-keep' : ' disabled';
  const f = (key, label, type = 'text', w = '') => `<div class="fld"${w ? ` style="flex:0 1 ${w}"` : ''}><label for="iv-${key}">${label}</label><input id="iv-${key}" data-iv="${key}" type="${type}" value="${H(inv[key] ?? '')}"${k}></div>`;
  const fin = META.status === 'invoiced';
  box.innerHTML = `${fin ? `<div class="banner st-b arc"><b>Invoice ${H(inv.number)}</b> finalized ${inv.finalized_at ? H(new Date(inv.finalized_at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })) : ''}${inv.finalized_by_name ? ' by ' + H(inv.finalized_by_name) : ''}. It is locked; an admin can reopen the workbook, which voids the number.</div>` : ''}
  ${!fin && !ed ? '<div class="banner">With billing — not invoiced yet.</div>' : ''}
  <div class="panel"><div class="row">${fin ? `<div class="fld"><label>Invoice #</label><input value="${H(inv.number)}" disabled></div>` : ''}${f('date', 'Invoice date', 'date', '11em')}${f('terms', 'Terms', 'text', '8em')}${f('due', 'Due date', 'date', '11em')}${f('po', 'PO / AFE', 'text', '10em')}${f('taxRate', 'Tax rate %', 'text', '6em')}</div>
    <div class="row" style="margin-top:8px">${f('customer', 'Bill to')}<div class="fld grow"><label for="iv-memo">Memo</label><input id="iv-memo" data-iv="memo" value="${H(inv.memo || '')}"${k}></div></div></div>
  <div class="scroll"><table class="grid inv"><thead><tr><th>Item</th><th>Description</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th><th>Tax</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
    ${inv.lines.map((l, i) => `<tr><td><input data-il="${i}.item" value="${H(l.item)}" style="width:7em"${k} aria-label="Item"></td><td><input data-il="${i}.desc" value="${H(l.desc)}" style="min-width:22em"${k} aria-label="Description"></td>
      <td><input class="n" data-il="${i}.qty" value="${H(l.qty)}" inputmode="decimal" style="width:5em"${k} aria-label="Quantity"></td><td><input class="n" data-il="${i}.rate" value="${H(l.rate)}" inputmode="decimal" style="width:7em"${k} aria-label="Rate"></td>
      <td class="n"><input class="n" data-il="${i}.amount" value="${H(Number(l.amount).toFixed(2))}" inputmode="decimal" style="width:8em"${k} aria-label="Amount"></td><td style="text-align:center"><input type="checkbox" data-il="${i}.taxable"${l.taxable ? ' checked' : ''}${k} aria-label="Taxable"></td>
      ${ed ? `<td class="x"><button type="button" class="del keep" data-sh="op" data-op="ivdel" data-i="${i}" aria-label="Remove line">×</button></td>` : ''}</tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="4" class="n">Subtotal</td><td class="n" id="iv-sub">${money(t.subtotal)}</td><td colspan="${ed ? 2 : 1}"></td></tr><tr><td colspan="4" class="n">Tax ${t.rate ? H(t.rate) + '% on ' + money(t.taxable) : ''}</td><td class="n" id="iv-tax">${money(t.tax)}</td><td colspan="${ed ? 2 : 1}"></td></tr><tr class="tot"><td colspan="4" class="n"><b>Invoice total</b></td><td class="n"><b id="iv-tot">${money(t.total)}</b></td><td colspan="${ed ? 2 : 1}"></td></tr></tfoot></table></div>
  ${META.amount != null && Math.abs(META.amount - t.total) > 0.005 ? `<p class="small warn-t">The field ticket's amount due is ${money(META.amount)}; this invoice is ${money(t.total)} (${t.total > META.amount ? '+' : ''}${money(t.total - META.amount)}).</p>` : ''}
  <div class="row" style="margin-top:10px">${ed ? `<button type="button" class="btn sm add keep" data-sh="op" data-op="ivadd">+ Add line</button><button type="button" class="btn" data-sh="op" data-op="ivsave">Save draft</button><button type="button" class="btn ghost" data-sh="op" data-op="ivrebuild">Rebuild from the ticket</button><button type="button" class="btn ghost" data-sh="op" data-op="ivreturn">Return to manager</button><button type="button" class="btn pri" data-sh="op" data-op="ivfinal">Finalize invoice</button>` : ''}<button type="button" class="btn" data-sh="op" data-op="ivpdf">Invoice PDF</button></div>`;
}
function readInvoiceInputs() {
  if (!INV) return; const inv = INV.invoice;
  document.querySelectorAll('[data-iv]').forEach(el => { inv[el.dataset.iv] = el.value; });
  document.querySelectorAll('[data-il]').forEach(el => { const [i, key] = el.dataset.il.split('.'); const l = inv.lines[+i]; if (!l) return; l[key] = el.type === 'checkbox' ? el.checked : ['qty', 'rate', 'amount'].includes(key) ? (num(el.value) ?? 0) : el.value; });
}
function invTotalsLive() { readInvoiceInputs(); const t = OPS.invoiceTotals(INV.invoice); $('#iv-sub').textContent = money(t.subtotal); $('#iv-tax').textContent = money(t.tax); $('#iv-tot').textContent = money(t.total); }
async function saveInvoiceNow(quiet) { readInvoiceInputs(); const r = await API.saveInvoice(META.id, INV.invoice); INV.invoice = { ...r.invoice, finalized_by_name: '' }; if (!quiet) toast('Invoice draft saved'); return r; }
async function invoicePdf() {
  readInvoiceInputs();
  const inv = INV.invoice, t = OPS.invoiceTotals(inv), c = SETTINGS.company || {};
  const S = [{ title: inv.number ? 'Invoice ' + inv.number : 'Invoice (draft)', sub: [jobName(J), J.gi.ticket ? 'Field ticket ' + J.gi.ticket : ''].filter(Boolean).join(' · '), land: false, blocks: [
    { kv: [['Bill to', inv.customer], ['Invoice date', usDate(inv.date)], ['PO / AFE', inv.po], ['Terms', inv.terms], ['Memo', inv.memo], ['Due date', usDate(inv.due)], ['Remit to', (c.remit || []).join(', ')], ['District', META.district]], cols: 4 },
    { t: { head: ['Item', 'Description', 'Qty', 'Rate', 'Amount', 'Tax'], rows: inv.lines.map(l => [l.item, l.desc, String(l.qty), f2(Number(l.rate)), f2(Number(l.amount)), l.taxable ? 'T' : '']), num: [2, 3, 4], foot: [['Subtotal', money(t.subtotal)], [`Tax ${t.rate ? t.rate + '%' : ''}`, money(t.tax)], ['Invoice total', money(t.total), true]] } }] }];
  try { const buf = await buildPdf(S, S[0].title); await save(`${S[0].title} ${jobName(J)}.pdf`.replace(/[^\w #.-]+/g, ' ').replace(/\s+/g, ' ').trim(), buf); } catch (e) { toast('Could not build the PDF (' + (e.message || 'error') + ')'); }
}

/* ----- Billing screen: queue and price book ----- */
SCR.billing = () => {
  const waiting = INVOICES.filter(i => i.status === 'billing'), done = INVOICES.filter(i => i.status === 'invoiced');
  const sum = a => money(a.reduce((s, i) => s + (i.total || 0), 0));
  const row = (i, fin) => `<tr><td><button type="button" class="linkbtn" data-sh="op" data-op="openinv" data-id="${H(i.id)}">${H(fin ? i.number : i.ticket || 'No ticket #')}</button>${fin ? `<div class="small muted">Ticket ${H(i.ticket || '')}</div>` : ''}</td><td>${H(i.customer || '')}<div class="small muted">${H(i.well || '')}</div></td><td class="hide-sm small">${H(i.district || '')}<br><span class="muted">${H(i.owner_name)}</span></td><td class="small">${fin ? H(usDate(i.date)) : H(usDate(i.start_date))}</td><td class="n">${money(i.total)}</td><td class="acts"><button type="button" class="btn sm${fin ? '' : ' pri'}" data-sh="op" data-op="openinv" data-id="${H(i.id)}">${fin ? 'View' : 'Review invoice'}</button></td></tr>`;
  const tbl = (a, fin) => `<div class="scroll"><table class="grid dash"><thead><tr><th>${fin ? 'Invoice #' : 'Ticket #'}</th><th>Customer</th><th class="hide-sm">District / lead</th><th>${fin ? 'Invoice date' : 'Job start'}</th><th class="n">Total</th><th></th></tr></thead><tbody>${a.map(i => row(i, fin)).join('')}</tbody></table></div>`;
  return `<div class="head"><div><h1>Billing</h1><p>Workbooks a manager has approved come here as a draft invoice built from the field ticket. Review each one, adjust it if needed, and finalize it — that gives it the next invoice number and locks it.</p></div>
    <div class="tiles"><div class="tile k"><span>Waiting to invoice</span><b>${waiting.length}</b></div><div class="tile"><span>Value waiting</span><b>${sum(waiting)}</b></div><div class="tile"><span>Invoiced</span><b>${done.length}</b></div><div class="tile"><span>Next invoice #</span><b>${H((PB && PB.prefix) || '')}${H(PB ? PB.nextInvoice : '')}</b></div></div></div>
  <h2>Sent to billing <span class="count">${waiting.length}</span></h2>${waiting.length ? tbl(waiting, false) : '<div class="empty">Nothing waiting. Workbooks arrive here when a manager approves them.</div>'}
  <h2>Invoiced</h2>${done.length ? tbl(done, true) : '<p class="muted">No finalized invoices yet.</p>'}
  ${pbPanel()}`;
};
function pbPanel() {
  if (!PB) return '';
  const ed = PERMS.canEditPriceBook(ME), k = ed ? '' : ' disabled';
  const sel = (v, i) => `<select data-pb="${i}.type"${k} aria-label="Type">${Object.entries(OPS.PB_TYPES).map(([x, l]) => `<option value="${x}"${x === v ? ' selected' : ''}>${H(l)}</option>`).join('')}</select>`;
  const inp = (i, key, w, n) => `<input data-pb="${i}.${key}" value="${H(PB.items[i][key] ?? '')}"${n ? ' class="n" inputmode="decimal"' : ''} style="width:${w}"${k}>`;
  return `<h2 id="pricebook">Price book</h2><p class="muted" style="margin-top:-4px">Prices for tool charges and invoice items. Link a rental item to a tool from the drawing library and every tool of that kind is charged at these rates when a supervisor adds tool charges to the ticket.</p>
  <div class="panel row" style="margin-bottom:10px"><div class="fld"><label for="pb-terms">Default terms</label><input id="pb-terms" data-pbs="terms" value="${H(PB.terms || '')}" style="width:8em"${k}></div><div class="fld"><label for="pb-prefix">Invoice # prefix</label><input id="pb-prefix" data-pbs="prefix" value="${H(PB.prefix ?? '')}" style="width:6em"${k}></div><div class="fld"><label for="pb-next">Next invoice #</label><input id="pb-next" data-pbs="nextInvoice" value="${H(PB.nextInvoice)}" inputmode="numeric" style="width:8em"${k}></div></div>
  <datalist id="pb-catlist">${catalog().map(c => `<option value="${H(c.id)}">${H(c.name)}</option>`).join('')}</datalist>
  <div class="scroll"><table class="grid pb"><thead><tr><th>Item code</th><th>Description</th><th>Type</th><th class="n">Price</th><th class="n">Add'l day</th><th class="n">Sale price</th><th class="n">Lost-in-hole</th><th>Tax</th><th>Linked tool</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
    ${PB.items.map((it, i) => `<tr><td>${inp(i, 'code', '7em')}</td><td>${inp(i, 'description', '20em')}</td><td>${sel(it.type, i)}</td><td>${inp(i, 'price', '6em', 1)}</td><td>${inp(i, 'add_price', '6em', 1)}</td><td>${inp(i, 'sale_price', '6em', 1)}</td><td>${inp(i, 'lih_price', '6em', 1)}</td>
      <td style="text-align:center"><input type="checkbox" data-pb="${i}.taxable"${it.taxable ? ' checked' : ''}${k} aria-label="Taxable"></td><td><input data-pb="${i}.catalog" list="pb-catlist" value="${H(it.catalog || '')}" style="width:5em"${k} aria-label="Linked tool"> <span class="small muted">${H((catOf(it.catalog) || {}).name || '')}</span></td>
      ${ed ? `<td class="x"><button type="button" class="del" data-sh="op" data-op="pbdel" data-i="${i}" aria-label="Remove item">×</button></td>` : ''}</tr>`).join('')}</tbody></table></div>
  ${ed ? `<div class="row"><button type="button" class="btn sm add" data-sh="op" data-op="pbadd">+ Add item</button><button type="button" class="btn pri" data-sh="op" data-op="pbsave">Save price book</button>${PB_DIRTY ? '<span class="small warn-t">Unsaved changes</span>' : ''}</div>` : ''}`;
}
function readPb() {
  if (!PB) return;
  document.querySelectorAll('[data-pb]').forEach(el => { const [i, key] = el.dataset.pb.split('.'); const it = PB.items[+i]; if (!it) return; it[key] = el.type === 'checkbox' ? el.checked : ['price', 'add_price', 'sale_price', 'lih_price'].includes(key) ? (el.value.trim() === '' ? '' : num(el.value) ?? '') : el.value; });
  document.querySelectorAll('[data-pbs]').forEach(el => { PB[el.dataset.pbs] = el.value; });
}

/* ----- events ----- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sh="op"]'); if (!b) return;
  const op = b.dataset.op, id = b.dataset.id;
  const busy = async fn => { b.disabled = true; try { await fn(); } catch (x) { toast(x.message || 'Something went wrong'); } finally { b.disabled = false; } };
  if (op === 'thist') { if ($('#dlg').open) $('#dlg').close(); return toolHistoryDialog(id); }
  if (op === 'tstatus') { const t = TOOLS.find(x => String(x.id) === id), to = b.dataset.to;
    const go2 = note => busy(async () => { await API.updateTool(id, { status: to, note }); toast(`${t.serial}: ${TOOL_ST[to]}`); await go('tools'); });
    if (['repair', 'retired', 'available'].includes(to) && t.status !== 'inspection') return noteDialog(`${t.serial} — ${TOOL_ST[to]}`, to === 'repair' ? 'What needs fixing?' : to === 'retired' ? 'Why is it being retired? It stays in the register with its history.' : 'Anything to note?', TOOL_ST[to] === 'Available' ? 'Make available' : 'Save', to === 'repair' ? 'e.g. Worn grapple, re-thread pin' : '', to !== 'available', go2);
    return go2('Passed inspection'); }
  if (op === 'checkout') { const ids = [...document.querySelectorAll('.co-pick:checked')].map(x => Number(x.value)); if (!ids.length) return toast('Tick the tools to check out.');
    return busy(async () => { const r = await API.checkout(META.id, ids), bad = r.results.filter(x => !x.ok); toast(bad.length ? `Checked out ${r.results.length - bad.length}. Not checked out: ${bad.map(x => x.error).join('; ')}` : `${ids.length} tool${ids.length > 1 ? 's' : ''} checked out to this job`); loadJobTools(); }); }
  if (op === 'checkin') { const ids = [...document.querySelectorAll('.ci-pick:checked')].map(x => x.value); if (!ids.length) return toast('Tick the tools coming back.');
    const items = ids.map(tid => ({ tool_id: Number(tid), action: document.querySelector(`.ci-act[data-t="${tid}"]`).value, note: document.querySelector(`.ci-note[data-t="${tid}"]`).value }));
    const lost = items.filter(i => i.action !== 'return').length;
    const run = () => busy(async () => { const r = await API.checkin(META.id, items), bad = r.results.filter(x => !x.ok); toast(bad.length ? 'Some tools were not checked in: ' + bad.map(x => x.error).join('; ') : `${items.length} tool${items.length > 1 ? 's' : ''} checked in`); loadJobTools(); });
    return lost ? ask('Check in with sold or lost tools?', `${lost} tool${lost > 1 ? 's are' : ' is'} marked sold or lost in hole. ${lost > 1 ? 'They come' : 'It comes'} off the available register, and the tool charges will include ${lost > 1 ? 'them' : 'it'}.`, 'Check in', run) : run(); }
  if (op === 'charges') return busy(async () => { const r = await API.toolCharges(META.id); if (!r.lines.length) return toast('No tool charges yet.');
    const keep = J.ft.lines.filter(l => !l.tool_id); J.ft.lines = keep.concat(r.lines); touch(); const miss = r.lines.filter(l => !num(l.min)).length;
    toast(`${r.lines.length} tool charge line${r.lines.length > 1 ? 's' : ''} on the field ticket${miss ? ` — ${miss} without a price; add ${miss > 1 ? 'them' : 'it'} to the price book or type the rate` : ''}`); view = 'ft'; render(); });
  if (op === 'tjob') { await openJob(id, 'tools'); return; }
  if (op === 'openinv') { await openJob(id, 'invoice'); return; }
  if (op === 'ivadd') { readInvoiceInputs(); INV.invoice.lines.push({ item: '', desc: '', qty: 1, rate: 0, amount: 0, taxable: false }); drawInvoice(); document.querySelector(`[data-il="${INV.invoice.lines.length - 1}.item"]`)?.focus(); return; }
  if (op === 'ivdel') { readInvoiceInputs(); INV.invoice.lines.splice(+b.dataset.i, 1); drawInvoice(); return; }
  if (op === 'ivsave') return busy(() => saveInvoiceNow());
  if (op === 'ivrebuild') return ask('Rebuild the invoice from the field ticket?', 'Your changes to the lines are replaced with the ticket as it stands, priced from the price book.', 'Rebuild', () => busy(async () => { const pb = await API.getPriceBook(); INV.invoice = { ...OPS.draftInvoice(J, pb, today()), number: '' }; await API.saveInvoice(META.id, INV.invoice); drawInvoice(); toast('Rebuilt from the ticket'); }));
  if (op === 'ivreturn') return noteDialog('Return to the manager?', 'It goes back to the manager’s approval queue. They can send it on to the supervisor if the ticket needs changing.', 'Return to manager', 'e.g. PO number missing; day 3 mileage looks doubled', true,
    note => busy(async () => { await API.setStatus(META.id, 'return_billing', note); toast('Returned to the manager'); go('billing'); }));
  if (op === 'ivfinal') { readInvoiceInputs(); const t = OPS.invoiceTotals(INV.invoice); if (!INV.invoice.lines.length) return toast('The invoice has no lines.');
    return ask('Finalize this invoice?', `${INV.invoice.customer || 'Customer'} · ${money(t.total)}. It gets the next invoice number (${(PB && PB.prefix) || ''}${PB ? PB.nextInvoice : ''}) and is locked.`, 'Finalize invoice', () => busy(async () => { await saveInvoiceNow(true); const r = await API.setStatus(META.id, 'invoice'); toast(`Invoice ${(r.invoice_summary || {}).number || ''} finalized`); await openJob(META.id, 'invoice'); })); }
  if (op === 'ivpdf') return busy(invoicePdf);
  if (op === 'pbadd') { readPb(); PB.items.push({ code: '', description: '', type: 'rental', unit: 'day', price: '', add_price: '', sale_price: '', lih_price: '', account: '', taxable: true, catalog: '' }); PB_DIRTY = true; render(); return; }
  if (op === 'pbdel') { readPb(); PB.items.splice(+b.dataset.i, 1); PB_DIRTY = true; render(); return; }
  if (op === 'pbsave') { readPb(); return busy(async () => { PB = await API.savePriceBook(PB); PB_DIRTY = false; toast('Price book saved'); render(); document.getElementById('pricebook')?.scrollIntoView(); }); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.tf) { TF[t.dataset.tf] = t.value; if (t.dataset.tf === 'q') { clearTimeout(TF.t); TF.t = setTimeout(() => { const pos = t.selectionStart; render(); const q = $('#tf-q'); q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) { } }, 250); } else render(); return; }
  if (t.id === 'co-q') { const q = t.value.trim().toLowerCase(); document.querySelectorAll('.colist [data-s]').forEach(l => { l.hidden = q && !l.dataset.s.includes(q); }); return; }
  if (t.dataset.il) { const [i, key] = t.dataset.il.split('.'); if (key === 'qty' || key === 'rate') { const l = INV.invoice.lines[+i], q = num(document.querySelector(`[data-il="${i}.qty"]`).value) ?? 0, r = num(document.querySelector(`[data-il="${i}.rate"]`).value) ?? 0; document.querySelector(`[data-il="${i}.amount"]`).value = (Math.round(q * r * 100) / 100).toFixed(2); if (l) l.amount = Math.round(q * r * 100) / 100; } invTotalsLive(); return; }
  if (t.dataset.iv === 'taxRate') { invTotalsLive(); return; }
  if (t.dataset.iv === 'terms' || t.dataset.iv === 'date') { readInvoiceInputs(); const d = OPS.dueDate(INV.invoice.date, INV.invoice.terms); const due = $('#iv-due'); if (due && d) { due.value = d; INV.invoice.due = d; } return; }
  if (t.dataset.pb || t.dataset.pbs) PB_DIRTY = true;
});
document.addEventListener('change', e => { if (e.target.dataset.il && e.target.type === 'checkbox') invTotalsLive(); if (e.target.dataset.pb && e.target.type === 'checkbox') PB_DIRTY = true; });
document.addEventListener('submit', async e => {
  if (e.target.id !== 'addtool') return;
  const raw = $('#at-cat').value.trim(), m = / · (T\d{3})$/.exec(raw), c = m ? catOf(m[1]) : null;
  try { const t = await API.addTool({ serial: $('#at-serial').value, catalog_id: c ? c.id : '', name: c ? raw.replace(/ · T\d{3}$/, '') : raw, category: c ? c.cat : '', od: $('#at-od').value, id_size: $('#at-id').value, conn: $('#at-conn').value, district: $('#at-dist') ? $('#at-dist').value : '', notes: $('#at-notes').value });
    toast(`${t.serial} added — available`); await go('tools'); $('details.addtool')?.setAttribute('open', ''); $('#at-serial')?.focus(); } catch (x) { toast(x.message); }
});

/* ================= FTS utilization: this month, any past month, the year tally, and correcting days ================= */
const UF = { month: '', year: '', view: 'month' };   // month '' = this month
let UTILY = null, UYEARS = null;
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monName = m => new Date(m + '-15T12:00:00').toLocaleDateString([], { month: 'long', year: 'numeric' });
async function utilLoad() {
  try {
    if (UF.view === 'year') UTILY = await API.utilYear(UF.year || today().slice(0, 4), today());
    else UTIL = await API.utilization(today(), UF.month);
    if (UTILY && UTILY.years) UYEARS = UTILY.years;
  } catch (e) { toast(e.message); }
  if (SCREEN === 'dash') render();
}
const borrowTag = (u, district) => u && u.role === 'fts' && u.district && district && !PERMS.same(u.district, district) ? ` · from ${H(u.district)}` : '';
function utilPanel2() {
  const cur = today().slice(0, 7), year = UF.year || (UF.month || cur).slice(0, 4);
  if (!UYEARS && API.utilYear) { UYEARS = [cur.slice(0, 4)]; API.utilYear(cur.slice(0, 4), today()).then(r => { UYEARS = r.years; if (SCREEN === 'dash') render(); }).catch(() => { }); }
  const years = UYEARS || [cur.slice(0, 4)], lastM = year === cur.slice(0, 4) ? Number(cur.slice(5, 7)) : 12;
  const opt = (v, l, c) => `<option value="${H(v)}"${v === c ? ' selected' : ''}>${H(l)}</option>`;
  const fd = DF.district ? ` · ${H(DF.district)}` : '';
  const ctl = `<div class="uctl" role="group" aria-label="Utilization period">
    <button type="button" class="btn sm${UF.view === 'month' ? ' pri' : ''}" data-sh="op" data-op="uview" data-v="month">Month</button><button type="button" class="btn sm${UF.view === 'year' ? ' pri' : ''}" data-sh="op" data-op="uview" data-v="year">Year tally</button>
    <select id="uf-year" aria-label="Year">${years.map(y => opt(y, y, year)).join('')}</select>
    ${UF.view === 'month' ? `<select id="uf-month" aria-label="Month">${Array.from({ length: lastM }, (_, i) => { const m = `${year}-${String(i + 1).padStart(2, '0')}`; return opt(m, MONTHS[i] + (m === cur ? ' (this month)' : ''), UF.month || cur); }).reverse().join('')}</select>` : ''}</div>`;
  if (UF.view === 'year') return `<section class="panel util" aria-labelledby="util-h"><div class="utilhead"><h2 id="util-h">FTS utilization — ${H(year)}${fd}</h2>${ctl}</div>${utilYearTable(year)}</section>`;
  if (!UTIL || !UTIL.rows) return '';
  if (!UTIL.rows.length) return ME.role === 'fts' ? '' : `<section class="panel util"><div class="utilhead"><h2 id="util-h">FTS utilization</h2>${ctl}</div><p class="muted">No supervisors yet.</p></section>`;
  const past = !!UTIL.past, inDist = d => !DF.district || PERMS.same(d, DF.district);
  const all = UTIL.rows, dists = (UTIL.districts || []).filter(d => inDist(d.district)), r = all.filter(x => inDist(x.district));
  const edit = r.some(x => x.can_edit), inN = r.filter(x => x.status === 'in').length, outN = r.filter(x => x.out).length, avg = r.length ? Math.round(r.reduce((a, x) => a + x.pct, 0) / r.length) : 0;
  const bar = p => `<span class="ubar${p > 100 ? ' over' : ''}" aria-hidden="true"><i style="width:${Math.min(100, p || 0)}%"></i></span>`;
  const elsewhere = x => { const o = Object.entries(x.byDistrict || {}).filter(([d]) => !PERMS.same(d, x.district)); return o.length ? `<div class="small muted">Worked in ${o.map(([d, n]) => `${H(d)} ${n}`).join(', ')}</div>` : ''; };
  const days = x => `${x.daysWorked} <span class="small muted">/ ${x.daysElapsed}</span>${elsewhere(x)}${x.adjusted ? `<div class="small muted" title="Days a manager added or took off">${x.adjusted} corrected</div>` : ''}${x.can_edit ? `<div><button type="button" class="linkbtn small" data-sh="op" data-op="udays" data-id="${x.id}">Edit days</button></div>` : ''}`;
  const cols = past ? 3 : 6;
  const handRow = x => `<tr${x.out ? ' class="isout"' : ''}><td><b>${H(x.name)}</b></td>${past ? '' : `<td>${statusCell(x)}</td>`}
    <td class="n">${days(x)}</td><td><div class="upct">${bar(x.pct)}<b>${x.pct}%</b></div></td>
    ${past ? '' : `<td>${x.current ? `<button type="button" class="linkbtn" data-sh="open" data-id="${H(x.current.id)}">${H(x.current.customer || 'No customer yet')}</button> · ${H([x.current.lease, x.current.well].filter(Boolean).join(' ') || 'no lease')}<div class="small muted">${H(x.current.jobType || 'Job')}${x.current.ticket ? ' · ticket ' + H(x.current.ticket) : ''} · started ${H(usDate(x.current.start) || '—')} · day ${x.current.dayOnJob}${x.current.lastReport ? ' · last report ' + H(usDate(x.current.lastReport)) : ''}${x.current.lead ? '' : ' · on crew'}${x.openJobs > 1 ? ` · +${x.openJobs - 1} more open` : ''}</div>` : '<span class="muted">Not assigned to a job</span>'}</td>
    <td class="n">${x.current ? money(x.current.total) : ''}</td>`}</tr>`;
  const distHead = d => `<tr class="dsum"><td colspan="${past ? 1 : 2}"><b>${H(d.district || 'No district')}</b><div class="small muted">${d.hands} hand${d.hands === 1 ? '' : 's'}${d.borrowedDays ? ` · ${d.borrowedDays} day${d.borrowedDays === 1 ? '' : 's'} by borrowed hands` : ''}${d.lent ? ` · ${d.lent} day${d.lent === 1 ? '' : 's'} worked in other districts` : ''}</div>${d.revMonth != null ? `<div class="small revline">Revenue: <b>${money(d.revMonth)}</b> ${past ? 'in ' + H(MONTHS[+UTIL.month.slice(5) - 1]) : 'this month'} · <b>${money(d.revYtd)}</b> year to date</div>` : ''}</td>
    <td class="n"><b>${d.days}</b> <span class="small muted">/ ${d.capacity}</span></td><td><div class="upct">${bar(d.pct)}<b>${d.pct == null ? '—' : d.pct + '%'}</b></div></td>${past ? '' : '<td colspan="2" class="small muted">District total — includes borrowed hands</td>'}</tr>`;
  const borrowedRow = (b, d) => `<tr class="borrowed"><td><b>${H(b.name)}</b><div class="small muted">Borrowed from ${H(b.home)}</div></td>${past ? '' : '<td></td>'}<td class="n">${b.days} <span class="small muted">here</span></td><td class="small muted">Counted in ${H(d.district)}</td>${past ? '' : '<td></td><td></td>'}</tr>`;
  const groups = ME.role === 'fts' ? r.map(handRow).join('') : dists.map(d => distHead(d) + r.filter(x => PERMS.same(x.district, d.district)).map(handRow).join('') + d.borrowed.map(b => borrowedRow(b, d)).join('')).join('')
    + r.filter(x => !dists.some(d => PERMS.same(d.district, x.district))).map(handRow).join('');
  return `<section class="panel util" aria-labelledby="util-h"><div class="utilhead"><h2 id="util-h">FTS utilization — ${H(monName(UTIL.today.slice(0, 7)))}${fd}</h2>${ctl}<span class="small muted" style="flex-basis:100%">${ME.role === 'fts' || past ? '' : `${inN} of ${r.length} on a job${outN ? ` · ${outN} out` : ''} · `}${ME.role === 'fts' ? '' : `average ${avg}% per hand · `}days worked ÷ ${all[0].daysElapsed} days ${past ? 'in the month' : 'so far this month'}${ME.role === 'fts' ? '' : ' · a borrowed hand\'s days count for the district they worked in, so a district can pass 100%'}${edit ? ' · managers can correct days with Edit days' : ''}${UTIL.cached ? ' · offline copy' : ''}</span></div>
  ${r.length || dists.length ? `<div class="scroll"><table class="grid dash utab${past ? ' past' : ''}"><thead><tr><th>Supervisor</th>${past ? '' : '<th>Status</th>'}<th class="n">Days worked</th><th>Utilization</th>${past ? '' : '<th>Current job</th><th class="n">Job total to date</th>'}</tr></thead><tbody>${groups}</tbody></table></div>` : '<p class="muted">No supervisors in this district.</p>'}</section>`;
}
function utilYearTable(year) {
  if (!UTILY || UTILY.year !== year) { setTimeout(utilLoad, 0); return '<p class="muted">Loading…</p>'; }
  const inDist = d => !DF.district || PERMS.same(d, DF.district), rows = UTILY.rows.filter(x => inDist(x.district)), dists = (UTILY.districts || []).filter(d => inDist(d.district));
  if (!rows.length && !dists.length) return '<p class="muted">No supervisors here.</p>';
  const ms = UTILY.months;
  const hand = x => `<tr><td><b>${H(x.name)}</b></td>${ms.map(m => { const c = x.months[m]; return `<td class="n">${c.days}<div class="small muted">${c.pct}%</div></td>`; }).join('')}<td class="n"><b>${x.days}</b><div class="small muted">of ${x.elapsed}</div></td><td class="n"><b>${x.pct}%</b></td></tr>`;
  const dsum = d => `<tr class="dsum"><td><b>${H(d.district || 'No district')}</b><div class="small muted">district total</div></td>${ms.map(m => { const c = d.months[m] || { days: 0, pct: null }; return `<td class="n"><b>${c.days}</b><div class="small muted${c.pct > 100 ? ' over-t' : ''}">${c.pct == null ? '—' : c.pct + '%'}</div>${c.borrowedDays ? `<div class="small muted" title="Days by hands borrowed from other districts">+${c.borrowedDays} borrowed</div>` : ''}</td>`; }).join('')}<td class="n"><b>${d.days}</b><div class="small muted">of ${d.capacity}</div></td><td class="n"><b>${d.pct == null ? '—' : d.pct + '%'}</b></td></tr>`;
  const drev = d => d.revMonths ? `<tr class="drev"><td><span class="small"><b>Revenue</b> turned in</span></td>${ms.map(m => `<td class="n small">${d.revMonths[m] ? money(d.revMonths[m]) : '<span class="muted">—</span>'}</td>`).join('')}<td class="n small"><b>${money(d.revYtd)}</b></td><td class="small muted">YTD</td></tr>` : '';
  const body = ME.role === 'fts' ? rows.map(hand).join('') : dists.map(d => dsum(d) + drev(d) + rows.filter(x => PERMS.same(x.district, d.district)).map(hand).join('')).join('') + rows.filter(x => !dists.some(d => PERMS.same(d.district, x.district))).map(hand).join('');
  return `<p class="small muted" style="margin-top:0">Days worked each month (utilization % underneath), year to date. District rows count every day worked on that district's workbooks, including hands borrowed from other districts, so they can pass 100%. Click a month to open it.</p><div class="scroll"><table class="grid dash ytab"><thead><tr><th>Supervisor</th>${ms.map(m => `<th class="n"><button type="button" class="linkbtn" data-sh="op" data-op="umonth" data-m="${year}-${m}">${MON3[+m - 1]}</button></th>`).join('')}<th class="n">Total</th><th class="n">Util.</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

/* correcting one supervisor's days: click a day to switch it between worked and not worked */
const REASONS = ['Yard / shop', 'Training', 'Travel', 'Standby', 'Office', 'Sick', 'Vacation / PTO', 'Not on location', 'Reported in error', 'Other'];
/* status: On a job / Available come from the workbooks; PTO and other time out is set by hand and ends by itself */
function statusCell(x) {
  const span = o => o.to ? (o.from === o.to ? usDate(o.from) : `${usDate(o.from)} – ${usDate(o.to)}`) : `since ${usDate(o.from)}`;
  const tag = x.out ? `<span class="tag st-out">${H(x.statusLabel)}</span>` : x.status === 'in' ? '<span class="tag st-in">On a job</span>' : '<span class="tag st-av">Available</span>';
  const info = x.out ? `<div class="small muted">${H(span(x.out))}${x.out.to ? ` · back ${H(usDate(addDays(x.out.to, 1)))}` : ''}${x.out.note ? ' · ' + H(x.out.note) : ''}</div>${x.auto === 'in' ? '<div class="small muted">Still has an open workbook</div>' : ''}`
    : x.upcoming ? `<div class="small muted">${H(x.upcoming.label)} ${H(span(x.upcoming))}</div>` : '';
  return tag + info + (x.can_status ? `<div><button type="button" class="linkbtn small" data-sh="op" data-op="ustatus" data-id="${x.id}">Change status</button></div>` : '');
}
function statusDialog(uid) {
  const x = (UTIL && UTIL.rows || []).find(r => String(r.id) === String(uid)); if (!x) return;
  const cur = x.out || x.upcoming || null, dlg = $('#dlg'), t0 = today();
  const opt = (v, l) => `<label class="radio"><input type="radio" name="us-st" value="${v}"${(cur ? cur.status : '') === v ? ' checked' : ''}> ${H(l)}</label>`;
  dlg.innerHTML = `<h2 style="margin-top:0">${H(x.name)} — status</h2>
    <p class="small muted">Right now: <b>${H(x.statusLabel)}</b>. Without a time-out entry the status follows the workbooks: <b>On a job</b> while the supervisor has an open workbook, <b>Available</b> when not.</p>
    <fieldset class="plain ustat"><legend class="small"><b>Set status</b></legend>${opt('', x.auto === 'in' ? 'Automatic (On a job)' : 'Automatic (Available)')}${Object.entries(FTS_OUT).map(([k, l]) => opt(k, l === 'Unavailable' ? 'Other — out for another reason' : l)).join('')}</fieldset>
    <div class="row" id="us-dates"><div class="fld"><label for="us-from">First day out</label><input type="date" id="us-from" value="${H(cur ? cur.from : t0)}"></div><div class="fld"><label for="us-to">Last day out <span class="muted">(blank = until changed)</span></label><input type="date" id="us-to" value="${H(cur ? cur.to : '')}"></div>
    <div class="fld grow"><label for="us-note">Note</label><input id="us-note" maxlength="200" value="${H(cur ? cur.note : '')}" placeholder="e.g. Family vacation, back Monday"></div></div>
    ${cur && cur.by_name ? `<p class="small muted">Set by ${H(cur.by_name)}${cur.at ? ' on ' + H(usDate(String(cur.at).slice(0, 10))) : ''}.</p>` : ''}
    <p class="small muted">When the last day out passes, the status goes back to automatic by itself. Days worked and utilization are not changed by this — use Edit days for that.</p>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn ghost" data-close>Cancel</button><button type="button" class="btn pri" data-save>Save status</button></div>`;
  const sync = () => { const v = (dlg.querySelector('input[name=us-st]:checked') || {}).value || ''; $('#us-dates').style.display = v ? '' : 'none'; };
  sync(); dlg.showModal();
  dlg.onchange = sync;
  dlg.onclick = async ev => {
    if (ev.target.closest('[data-close]')) return dlg.close();
    if (!ev.target.closest('[data-save]')) return;
    const status = (dlg.querySelector('input[name=us-st]:checked') || {}).value || '';
    try { await API.setFtsStatus(uid, status ? { status, from: $('#us-from').value, to: $('#us-to').value, note: $('#us-note').value } : { status: '' }); dlg.close(); toast(status ? `${x.name}: ${FTS_OUT[status]}` : `${x.name}: status back to automatic`); utilLoad(); }
    catch (e) { toast(e.message); }
  };
}
async function daysDialog(uid, month) {
  let g; try { g = await API.personDays(uid, month, today()); } catch (e) { return toast(e.message); }
  const dlg = $('#dlg'), ch = {}, base = d => d.jobs.length > 0;
  const state = d => d.date in ch ? (ch[d.date] === null ? base(d) : ch[d.date]) : d.worked;
  const draw = () => {
    const first = new Date(g.month + '-01T12:00:00').getDay(), cnt = g.days.filter(state).length, n = Object.keys(ch).length;
    const prev = (() => { const d = new Date(g.month + '-15T12:00:00'); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })(), next = (() => { const d = new Date(g.month + '-15T12:00:00'); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 7); })();
    const cell = d => { const w = state(d), b = base(d), changed = w !== b, pend = d.date in ch;
      const why = d.jobs.length ? d.jobs.map(j => H(j.ticket || j.customer || 'Job')).join(', ') : '';
      const note = changed && !pend && d.adj ? H(d.adj.note || '') : '';
      return `<button type="button" class="dcell${w ? ' on' : ''}${changed ? ' fix' : ''}${pend ? ' pend' : ''}" data-d="${d.date}"${d.future || !g.can_edit ? ' disabled' : ''} aria-pressed="${w}" aria-label="${H(usDate(d.date))}: ${w ? 'worked' : 'not worked'}${why ? ', on ' + why : ''}${changed ? ', corrected' : ''}">
        <b>${+d.date.slice(8)}</b><span>${w ? (b ? why : 'Added') : b ? '<s>' + why + '</s>' : ''}</span>${note ? `<small>${note}</small>` : ''}</button>`; };
    dlg.innerHTML = `<h2 style="margin-top:0">${H(g.person.name)} — days worked</h2>
      <div class="row" style="justify-content:space-between;align-items:center"><button type="button" class="btn sm" data-nav="${prev}">‹ ${H(MON3[+prev.slice(5) - 1])}</button><b>${H(monName(g.month))} · ${cnt} day${cnt === 1 ? '' : 's'} worked</b><button type="button" class="btn sm" data-nav="${next}"${next > today().slice(0, 7) ? ' disabled' : ''}>${H(MON3[+next.slice(5) - 1])} ›</button></div>
      <div class="dgrid">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => `<div class="dh">${x}</div>`).join('')}${'<div></div>'.repeat(first)}${g.days.map(cell).join('')}</div>
      <p class="small muted">Blue days come from the workbooks (ticket shown). ${g.can_edit ? 'Click a day to switch it between worked and not worked; a corrected day has an orange edge. Click it again to go back to what the workbooks say.' : ''}</p>
      ${g.can_edit ? `<div class="row"><div class="fld"><label for="dd-why">Reason for the changes</label><select id="dd-why">${REASONS.map(r => `<option>${H(r)}</option>`).join('')}</select></div><div class="fld grow"><label for="dd-note">Note (optional)</label><input id="dd-note" placeholder="e.g. Rig-up crew, Kilgore yard"></div></div>` : ''}
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn ghost" data-close>${n ? 'Cancel' : 'Close'}</button>${g.can_edit ? `<button type="button" class="btn pri" data-save${n ? '' : ' disabled'}>${n ? `Save ${n} change${n === 1 ? '' : 's'}` : 'Save changes'}</button>` : ''}</div>`;
  };
  draw(); dlg.showModal();
  dlg.onclick = async ev => {
    const t = ev.target;
    if (t.closest('[data-close]')) return dlg.close();
    const nav = t.closest('[data-nav]'); if (nav && !nav.disabled) { if (Object.keys(ch).length && !confirmLeave()) return; try { g = await API.personDays(uid, nav.dataset.nav, today()); Object.keys(ch).forEach(k => delete ch[k]); draw(); } catch (e) { toast(e.message); } return; }
    const c = t.closest('.dcell'); if (c && !c.disabled) { const d = g.days.find(x => x.date === c.dataset.d), want = !state(d); if (want === d.worked) delete ch[d.date]; else ch[d.date] = want === base(d) ? null : want; const why = $('#dd-why')?.value, note = $('#dd-note')?.value; draw(); if (why) { $('#dd-why').value = why; $('#dd-note').value = note; } return; }
    if (t.closest('[data-save]')) {
      const why = $('#dd-why').value, note = $('#dd-note').value.trim(), reason = note ? `${why} — ${note}` : why;
      try { g = await API.savePersonDays(uid, { month: g.month, today: today(), changes: Object.entries(ch).map(([date, worked]) => ({ date, worked, note: reason })) }); Object.keys(ch).forEach(k => delete ch[k]); toast('Days worked updated'); draw(); utilLoad(); }
      catch (e) { toast(e.message); }
    }
  };
  function confirmLeave() { return window.confirm('Discard the changes you have not saved?'); }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sh="op"]'); if (!b) return;
  if (b.dataset.op === 'ustatus') return statusDialog(b.dataset.id);
  if (b.dataset.op === 'udays') return daysDialog(b.dataset.id, UF.view === 'month' ? (UF.month || today().slice(0, 7)) : today().slice(0, 7));
  if (b.dataset.op === 'uview') { UF.view = b.dataset.v; if (UF.view === 'year') UF.year = (UF.month || today()).slice(0, 4); utilLoad(); return; }
  if (b.dataset.op === 'umonth') { UF.view = 'month'; UF.month = b.dataset.m === today().slice(0, 7) ? '' : b.dataset.m; utilLoad(); return; }
});
document.addEventListener('change', e => {
  if (e.target.id === 'uf-year') { const y = e.target.value, cur = today().slice(0, 7); UF.year = y; if (UF.view === 'month') { const m = y === cur.slice(0, 4) ? '' : `${y}-12`; UF.month = m; } utilLoad(); }
  if (e.target.id === 'uf-month') { UF.month = e.target.value === today().slice(0, 7) ? '' : e.target.value; utilLoad(); }
});

/* demo: the same, kept in this browser */
function demoUtilOps(S, need, persist, fail) {
  const st = () => { const s = S(); s.workAdj = s.workAdj || {}; s.ftsStatus = s.ftsStatus || {}; return s; };
  const allFts = () => st().users.filter(p => p.active && p.role === 'fts'), sees = (u, p) => ['admin', 'manager'].includes(u.role) || (u.role === 'fts' ? p.id === u.id : PERMS.same(p.district, u.district));
  const seesD = (u, d) => ['admin', 'manager'].includes(u.role) || (u.role !== 'fts' && PERMS.same(d, u.district));
  const people = u => allFts().filter(p => sees(u, p));
  const jobs = () => Object.values(st().jobs).map(r => ({ ...r, crew: r.crew || [] }));
  const revRows = () => Object.values(st().jobs).map(r => ({ id: r.id, district: r.district, status: r.status || 'active', status_log: r.status_log || [], amount: jobSummary(r.data).amount, invoice: r.invoice || {} }));
  const mEnd = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
  const adjOf = (ids, prefix) => { const o = {}; ids.forEach(id => { const a = st().workAdj[id] || {}; Object.keys(a).filter(d => d.startsWith(prefix)).forEach(d => { (o[id] = o[id] || {})[d] = a[d]; }); }); return o; };
  const person = (u, uid) => { const p = people(u).find(x => x.id === Number(uid)); if (!p) fail(404, 'Supervisor not found.'); return p; };
  const grid = (p, month, now) => { const last = month < now.slice(0, 7) ? mEnd(month) : now, js = jobs(), jd = personJobDays(p, js, month, last), adj = adjOf([p.id], month)[p.id] || {}, worked = workedDays(jd, adj, month, last);
    const lab = Object.fromEntries(js.map(j => { const s = jobSummary(j.data); return [j.id, { id: j.id, ticket: s.ticket, customer: s.customer, well: s.well }]; }));
    const n = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
    return { person: { id: p.id, name: p.name, district: p.district }, month, today: now, worked: worked.size, days: Array.from({ length: n }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`; return { date: d, future: d > last, jobs: (jd[d] || []).map(id => lab[id]).filter(Boolean), adj: adj[d] || null, worked: worked.has(d) }; }) }; };
  return {
    async utilization(now, month) { const u = need(), m = month && month < now.slice(0, 7) ? month : now.slice(0, 7), t = m === now.slice(0, 7) ? now : mEnd(m), all = allFts(), rows = utilization(all, jobs(), t, adjOf(all.map(p => p.id), m));
      const ry = OPS.revenueYear(revRows(), m.slice(0, 4), +m.slice(5, 7)), revOf = d => { const x = ry.districts.find(r => r.district === d); return x ? { revMonth: (x.months[m.slice(5)] || {}).amount || 0, revYtd: x.amount } : { revMonth: 0, revYtd: 0 }; };
      return { today: t, month: m, past: m !== now.slice(0, 7), districts: districtUtil(rows).filter(d => seesD(u, d.district)).map(d => ({ ...d, ...revOf(d.district) })), rows: rows.filter(r => sees(u, r)).map(r => { const p = all.find(x => x.id === r.id), past = m !== now.slice(0, 7); return { ...r, ...(past ? {} : ftsStatus(r, st().ftsStatus[r.id], t)), can_edit: PERMS.canEditUtil(u, p), can_status: !past && PERMS.canSetFtsStatus(u, p) }; }) }; },
    async setFtsStatus(uid, b) { const u = need(), p = allFts().find(x => x.id === Number(uid)); if (!p) fail(404, 'Supervisor not found.'); if (!PERMS.canSetFtsStatus(u, p)) fail(403, 'Only this district’s manager or dispatcher, or an admin, can change a supervisor’s status.');
      const s = String(b.status || ''); if (!s) { delete st().ftsStatus[p.id]; persist(); return { ok: true, status: null }; }
      if (!FTS_OUT[s]) fail(400, 'Pick a status.'); const from = b.from || '', to = b.to || '', note = String(b.note || '').trim().slice(0, 200);
      if (!from) fail(400, 'Enter the first day out.'); if (to && to < from) fail(400, 'The last day out cannot be before the first day.'); if (s === 'other' && !note) fail(400, 'Add a note saying why the supervisor is out.');
      st().ftsStatus[p.id] = { status: s, from, to, note, by_name: u.name, at: new Date().toISOString() }; persist(); return { ok: true, status: st().ftsStatus[p.id] }; },
    async utilYear(year, now) { const u = need(), all = allFts(), ps = people(u), js = jobs(), y = String(year) <= now.slice(0, 4) ? String(year) : now.slice(0, 4), adj = adjOf(all.map(p => p.id), y);
      const last = y < now.slice(0, 4) ? 12 : +now.slice(5, 7), ms = Array.from({ length: last }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`), perAll = ms.map(m => utilization(all, js, m === now.slice(0, 7) ? now : mEnd(m), adj)), per = perAll.map(rs => ps.map(p => rs.find(r => r.id === p.id)));
      const dm = {}; perAll.forEach((rs, k) => districtUtil(rs).filter(d => seesD(u, d.district)).forEach(d => { const o = dm[d.district] = dm[d.district] || { district: d.district, months: {}, days: 0, capacity: 0 }; o.months[ms[k].slice(5)] = { days: d.days, capacity: d.capacity, pct: d.pct, hands: d.hands, borrowedDays: d.borrowedDays }; o.days += d.days; o.capacity += d.capacity; }));
      const ry = OPS.revenueYear(revRows(), y, last);
      const districts = Object.values(dm).sort((a, b) => a.district.localeCompare(b.district)).map(d => { const x = ry.districts.find(r => r.district === d.district) || { months: {}, amount: 0 }; return { ...d, pct: d.capacity ? Math.round(d.days / d.capacity * 100) : null, revMonths: Object.fromEntries(ms.map(k => [k.slice(5), (x.months[k.slice(5)] || {}).amount || 0])), revYtd: x.amount }; });
      let first = now.slice(0, 4); js.forEach(j => Object.keys(j.work || {}).forEach(d => { if (d.slice(0, 4) < first) first = d.slice(0, 4); }));
      const years = []; for (let k = +now.slice(0, 4); k >= +first; k--) years.push(String(k));
      return { year: y, years, months: ms.map(m => m.slice(5)), districts, rows: ps.map((p, i) => { const o = {}; let d = 0, e = 0; ms.forEach((m, k) => { const r = per[k][i]; o[m.slice(5)] = { days: r.daysWorked, elapsed: r.daysElapsed, pct: r.pct }; d += r.daysWorked; e += r.daysElapsed; }); return { id: p.id, name: p.name, district: p.district || '', months: o, days: d, elapsed: e, pct: e ? Math.round(d / e * 100) : 0 }; }) }; },
    async personDays(uid, month, now) { const u = need(), p = person(u, uid), m = /^\d{4}-\d{2}$/.test(month || '') && month <= now.slice(0, 7) ? month : now.slice(0, 7); return { ...grid(p, m, now), can_edit: PERMS.canEditUtil(u, p) }; },
    async savePersonDays(uid, b) { const u = need(), p = person(u, uid), now = b.today || today(); if (!PERMS.canEditUtil(u, p)) fail(403, 'Only this district’s manager or an admin can change days worked.');
      const a = st().workAdj[p.id] = st().workAdj[p.id] || {};
      for (const c of b.changes || []) { if (c.date > now) fail(400, 'Days worked can only be changed for days up to today.'); delete a[c.date]; if (c.worked === true || c.worked === false) a[c.date] = { worked: c.worked, note: String(c.note || '').slice(0, 200), by_name: u.name, at: new Date().toISOString() }; }
      persist(); return { ...grid(p, b.month, now), can_edit: true }; }
  };
}
if (MODE === 'server') Object.assign(OfflineApi, {
  utilYear: (year, now) => OfflineApi.net('GET', `/api/utilization/year?year=${year}&today=${now}`),
  personDays: (uid, month, now) => OfflineApi.net('GET', `/api/people/${uid}/days?month=${month}&today=${now}`),
  savePersonDays: (uid, b) => OfflineApi.net('PUT', `/api/people/${uid}/days`, b),
  setFtsStatus: (uid, b) => OfflineApi.net('PUT', `/api/people/${uid}/status`, b)
});

/* ================= revenue turned in, per district: live this month, recallable as a report ================= */
const RF = { view: 'month', month: '', year: '' };
let REV = null, REVY = null, REVLOAD = false;
async function revLoad() {
  if (REVLOAD) return; REVLOAD = true;
  try { if (RF.view === 'year') REVY = await API.revenueYear(RF.year || today().slice(0, 4), today()); else REV = await API.revenue(RF.month, today()); }
  catch (e) { if (e.status !== 403) toast(e.message); REV = REV || { districts: [], hidden: true }; }
  REVLOAD = false; if (SCREEN === 'dash') render();
}
function revenuePanel() {
  if (!ME || ME.role === 'fts' || !API.revenue) return '';
  const cur = today().slice(0, 7);
  if (RF.view === 'month' && (!REV || REV.month !== (RF.month || cur))) { if (!REVLOAD) setTimeout(revLoad, 0); if (!REV) return ''; }
  if (REV && REV.hidden) return '';
  const year = RF.year || (RF.month || cur).slice(0, 4), years = (REVY && REVY.years) || UYEARS || [cur.slice(0, 4)], lastM = year === cur.slice(0, 4) ? +cur.slice(5, 7) : 12;
  const opt = (v, l, c) => `<option value="${H(v)}"${v === c ? ' selected' : ''}>${H(l)}</option>`, inDist = d => !DF.district || PERMS.same(d, DF.district);
  const ctl = `<div class="uctl" role="group" aria-label="Revenue period"><button type="button" class="btn sm${RF.view === 'month' ? ' pri' : ''}" data-sh="op" data-op="rview" data-v="month">Month</button><button type="button" class="btn sm${RF.view === 'year' ? ' pri' : ''}" data-sh="op" data-op="rview" data-v="year">Year report</button>
    <select id="rf-year" aria-label="Year">${years.map(y => opt(y, y, year)).join('')}</select>
    ${RF.view === 'month' ? `<select id="rf-month" aria-label="Month">${Array.from({ length: lastM }, (_, i) => { const m = `${year}-${String(i + 1).padStart(2, '0')}`; return opt(m, MONTHS[i] + (m === cur ? ' (this month)' : ''), RF.month || cur); }).reverse().join('')}</select>` : `<button type="button" class="btn sm" data-sh="op" data-op="rcsv">Download CSV</button>`}</div>`;
  const fd = DF.district ? ` · ${H(DF.district)}` : '';
  if (RF.view === 'year') {
    if (!REVY || REVY.year !== year) { if (!REVLOAD) setTimeout(revLoad, 0); return `<section class="panel rev"><div class="utilhead"><h2>Revenue turned in — ${H(year)}${fd}</h2>${ctl}</div><p class="muted">Loading…</p></section>`; }
    const ds = REVY.districts.filter(d => inDist(d.district)), ms = REVY.months, mt = k => ds.reduce((a, d) => a + ((d.months[k] || {}).amount || 0), 0);
    return `<section class="panel rev" aria-labelledby="rev-h"><div class="utilhead"><h2 id="rev-h">Revenue turned in — ${H(year)}${fd}</h2>${ctl}</div>
      ${ds.length ? `<div class="scroll"><table class="grid dash ytab rtab"><thead><tr><th>District</th>${ms.map(m => `<th class="n"><button type="button" class="linkbtn" data-sh="op" data-op="rmonth" data-m="${year}-${m}">${MON3[+m - 1]}</button></th>`).join('')}<th class="n">Year to date</th></tr></thead><tbody>
        ${ds.map(d => `<tr><td><b>${H(d.district || 'No district')}</b><div class="small muted">${d.count} workbook${d.count === 1 ? '' : 's'}</div></td>${ms.map(m => { const c = d.months[m] || { amount: 0, count: 0 }; return `<td class="n">${c.amount ? money(c.amount) : '<span class="muted">—</span>'}${c.count ? `<div class="small muted">${c.count}</div>` : ''}</td>`; }).join('')}<td class="n"><b>${money(d.amount)}</b></td></tr>`).join('')}</tbody>
        ${ds.length > 1 ? `<tfoot><tr><td><b>All districts</b></td>${ms.map(m => `<td class="n"><b>${mt(m) ? money(mt(m)) : '—'}</b></td>`).join('')}<td class="n"><b>${money(ds.reduce((a, d) => a + d.amount, 0))}</b></td></tr></tfoot>` : ''}</table></div>` : '<p class="muted">Nothing turned in this year yet.</p>'}
      <p class="small muted">A workbook counts in the month its crew finalized it, at its field ticket amount. Workbooks sent back drop out until they are finalized again. Click a month to see it.</p></section>`;
  }
  const ds = REV.districts.filter(d => inDist(d.district)), tot = ds.reduce((a, d) => a + d.amount, 0), cnt = ds.reduce((a, d) => a + d.count, 0);
  return `<section class="panel rev" aria-labelledby="rev-h"><div class="utilhead"><h2 id="rev-h">Revenue turned in — ${H(monName(REV.month))}${fd}</h2>${ctl}<span class="small muted" style="flex-basis:100%">${REV.current ? 'Live — finalized workbooks at their field ticket amount. Starts over on the 1st; past months stay here under Month and Year report.' : 'Finalized workbooks at their field ticket amount.'}</span></div>
    <div class="revgrid">${ds.map(d => `<div class="revcard"><span>${H(d.district || 'No district')}</span><b>${money(d.amount)}</b><small>${d.count} workbook${d.count === 1 ? '' : 's'} turned in${d.invoicedCount ? ` · ${money(d.invoiced)} invoiced` : ''}</small></div>`).join('')}
      ${ds.length > 1 ? `<div class="revcard tot"><span>All districts</span><b>${money(tot)}</b><small>${cnt} workbook${cnt === 1 ? '' : 's'}</small></div>` : ''}</div></section>`;
}
function revCsv() {
  const ds = REVY.districts.filter(d => !DF.district || PERMS.same(d.district, DF.district)), ms = REVY.months, q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const rows = [['District', ...ms.map(m => `${MON3[+m - 1]} ${REVY.year}`), 'Year to date'], ...ds.map(d => [d.district, ...ms.map(m => ((d.months[m] || {}).amount || 0).toFixed(2)), d.amount.toFixed(2)])];
  if (ds.length > 1) rows.push(['All districts', ...ms.map(m => ds.reduce((a, d) => a + ((d.months[m] || {}).amount || 0), 0).toFixed(2)), ds.reduce((a, d) => a + d.amount, 0).toFixed(2)]);
  return rows.map(r => r.map(q).join(',')).join('\r\n');
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sh="op"]'); if (!b) return;
  if (b.dataset.op === 'rview') { RF.view = b.dataset.v; if (RF.view === 'year') RF.year = (RF.month || today()).slice(0, 4); render(); revLoad(); }
  if (b.dataset.op === 'rmonth') { RF.view = 'month'; RF.month = b.dataset.m === today().slice(0, 7) ? '' : b.dataset.m; render(); revLoad(); }
  if (b.dataset.op === 'rcsv') { try { await save(`Revenue turned in ${REVY.year}${DF.district ? ' ' + DF.district : ''}.csv`, new TextEncoder().encode(revCsv())); } catch (x) { toast(x.message); } }
});
document.addEventListener('change', e => {
  if (e.target.id === 'rf-year') { const y = e.target.value; RF.year = y; if (RF.view === 'month') RF.month = y === today().slice(0, 4) ? '' : `${y}-12`; revLoad(); }
  if (e.target.id === 'rf-month') { RF.month = e.target.value === today().slice(0, 7) ? '' : e.target.value; revLoad(); }
});

/* ================= alerts: no activity on an open workbook for 24 hours (in the app, and as push notifications) ================= */
let ALERTS = { unread: 0, items: [] }, ALERT_TIMER = null, ALERT_SEEN = new Set(), ALERT_FIRST = true;
const staleTag = j => { if (!['active', 'returned'].includes(j.status) || j.archived || !j.last_open_at) return ''; const h = Math.floor((Date.now() - new Date(j.last_open_at).getTime()) / 3600e3); return h >= 24 ? `<span class="tag warn" title="Nobody on the crew has opened it since ${H(new Date(j.last_open_at).toLocaleString())}">No activity ${h >= 48 ? Math.floor(h / 24) + ' days' : h + ' h'}</span>` : ''; };
function alertsBtn() { return ALERTS.unread ? ` <button type="button" class="btn sm warnbtn" data-sh="op" data-op="alerts" aria-label="${ALERTS.unread} unread alerts">Alerts <span class="badge">${ALERTS.unread}</span></button>` : ''; }
async function alertsPoll() {
  if (!ME || !API.notifications) return;
  try { ALERTS = await API.notifications(); } catch (e) { return; }
  const fresh = ALERTS.items.filter(n => !n.read_at && !ALERT_SEEN.has(n.id));
  fresh.forEach(n => ALERT_SEEN.add(n.id));
  if (!ALERT_FIRST && fresh.length && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {   // a tab or the desktop app left open still gets a system notification
    fresh.slice(0, 3).forEach(n => { try { const x = new Notification(n.title, { body: n.body, tag: 'ftk-' + n.id, icon: 'icons/icon-192.png' }); x.onclick = () => { window.focus(); if (n.job_id) openJob(n.job_id); }; } catch (err) { } });
  }
  ALERT_FIRST = false;
  if (['dash', 'job'].includes(SCREEN) && !document.querySelector('#dlg[open]') && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) { if (SCREEN === 'dash') render(); else { const ub = document.querySelector('#userbar'); if (ub && typeof userbar === 'function') userbar(); } }
}
function alertsStart() { clearInterval(ALERT_TIMER); ALERT_FIRST = true; alertsPoll(); ALERT_TIMER = setInterval(alertsPoll, 5 * 60e3); }
const pushSupported = () => MODE === 'server' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function alertsPanel() {
  if (!ME) return '';
  const un = ALERTS.items.filter(n => !n.read_at), perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const offer = pushSupported() && perm === 'default' ? `<button type="button" class="btn sm" data-sh="op" data-op="pushon">Turn on notifications on this device</button>` : '';
  if (!un.length) return offer && (ME.role === 'fts' || ['dispatcher', 'manager'].includes(ME.role)) ? `<section class="panel alerts quiet"><div class="row" style="align-items:center"><span class="small">Get a notification on this phone or computer when a supervisor has not opened an open workbook for 24 hours.</span>${offer}</div></section>` : '';
  return `<section class="panel alerts" id="alerts" aria-labelledby="al-h"><div class="utilhead"><h2 id="al-h">Alerts <span class="count">${un.length}</span></h2><div class="uctl">${offer}<button type="button" class="btn sm ghost" data-sh="op" data-op="alread">Mark all read</button></div></div>
    <ul class="plist">${un.slice(0, 8).map(n => `<li><b>${H(n.title)}</b> — ${H(n.body)}<br><span class="small muted">${H(new Date(n.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span>
      ${n.job_id ? ` <button type="button" class="btn sm" data-sh="op" data-op="alopen" data-id="${H(n.job_id)}" data-n="${n.id}">Open workbook</button>` : ''} <button type="button" class="btn sm ghost" data-sh="op" data-op="alone" data-n="${n.id}">Dismiss</button></li>`).join('')}</ul>
    ${un.length > 8 ? `<p class="small muted">+${un.length - 8} more</p>` : ''}</section>`;
}
async function pushOn() {
  try {
    const perm = await Notification.requestPermission(); if (perm !== 'granted') return toast('Notifications were not allowed. You can allow them in the browser’s site settings.');
    const { key } = await API.pushKey(); if (!key) return toast('Notifications are on for this browser while the app is open.');
    const reg = await navigator.serviceWorker.ready, b64 = key.replace(/-/g, '+').replace(/_/g, '/'), raw = atob(b64 + '='.repeat((4 - b64.length % 4) % 4));
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
    await API.pushSubscribe(sub.toJSON()); await API.pushTest().catch(() => { }); toast('Notifications are on for this device'); render();
  } catch (e) { toast('Could not turn on notifications here (' + (e.message || 'not supported') + '). On iPhone, add the app to the Home Screen first.'); }
}
function openFromHash() { const m = /^#job=(.+)$/.exec(location.hash || ''); if (m && ME) { history.replaceState(null, '', location.pathname); openJob(decodeURIComponent(m[1])); } }
window.addEventListener('hashchange', openFromHash);
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'open') { const u = new URL(e.data.url); if (u.hash) { location.hash = u.hash; openFromHash(); } } });
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sh="op"]'); if (!b) return;
  const op = b.dataset.op;
  if (op === 'alerts') { if (SCREEN !== 'dash') await go('dash'); document.getElementById('alerts')?.scrollIntoView({ behavior: 'smooth' }); }
  if (op === 'pushon') pushOn();
  if (op === 'alread') { try { await API.notificationsRead(); } catch (x) { } alertsPoll(); }
  if (op === 'alone' || op === 'alopen') { try { await API.notificationsRead([+b.dataset.n]); } catch (x) { } if (op === 'alopen') openJob(b.dataset.id); else alertsPoll(); }
});
if (MODE === 'server') Object.assign(OfflineApi, {
  revenue: (month, now) => OfflineApi.net('GET', `/api/revenue?today=${now}${month ? '&month=' + month : ''}`),
  revenueYear: (year, now) => OfflineApi.net('GET', `/api/revenue/year?year=${year}&today=${now}`),
  notifications: () => OfflineApi.net('GET', '/api/notifications'),
  notificationsRead: ids => OfflineApi.net('POST', '/api/notifications/read', ids ? { ids } : {}),
  pushKey: () => OfflineApi.net('GET', '/api/push/key'), pushSubscribe: subscription => OfflineApi.net('POST', '/api/push/subscribe', { subscription }), pushTest: () => OfflineApi.net('POST', '/api/push/test', {})
});

/* demo: the same, worked out in this browser */
function demoRevOps(S, need, fail) {
  const rows = () => Object.values(S().jobs).map(r => ({ id: r.id, district: r.district, status: r.status || 'active', status_log: r.status_log || [], amount: jobSummary(r.data).amount, invoice: r.invoice || {} }));
  const sees = (u, d) => ['admin', 'billing', 'manager'].includes(u.role) || PERMS.same(d, u.district);
  const ST = 24 * 3600e3;
  return {
    async revenue(month, now) { const u = need(); if (u.role === 'fts') fail(403, 'Revenue is for managers, dispatchers, sales, billing and admins.'); const m = month && month <= now.slice(0, 7) ? month : now.slice(0, 7), r = OPS.revenueMonth(rows(), m);
      const ds = r.districts.filter(d => sees(u, d.district)); ['East Texas', 'West Texas'].filter(d => sees(u, d) && !ds.some(x => x.district === d)).forEach(d => ds.push({ district: d, count: 0, amount: 0, invoiced: 0, invoicedCount: 0 }));
      ds.sort((a, b) => a.district.localeCompare(b.district)); return { month: m, today: now, current: m === now.slice(0, 7), districts: ds, total: ds.reduce((a, d) => a + d.amount, 0), count: ds.reduce((a, d) => a + d.count, 0) }; },
    async revenueYear(year, now) { const u = need(); if (u.role === 'fts') fail(403, 'Revenue is for managers, dispatchers, sales, billing and admins.'); const y = String(year) <= now.slice(0, 4) ? String(year) : now.slice(0, 4), js = rows(), r = OPS.revenueYear(js, y, y < now.slice(0, 4) ? 12 : +now.slice(5, 7));
      let first = now.slice(0, 4); js.forEach(j => { const d = OPS.turnedInAt(j); if (d && d.slice(0, 4) < first) first = d.slice(0, 4); }); const years = []; for (let k = +now.slice(0, 4); k >= +first; k--) years.push(String(k));
      const ds = r.districts.filter(d => sees(u, d.district)); return { ...r, years, districts: ds, total: ds.reduce((a, d) => a + d.amount, 0) }; },
    async notifications() { const u = need(), s = S(), read = s.readNotes = s.readNotes || {}, items = [];
      Object.values(s.jobs).forEach(r => { if (!['active', 'returned'].includes(r.status || 'active') || r.archived) return; const last = new Date(r.last_open_at || r.updated_at).getTime(); if (Date.now() - last < ST) return;
        const mine = PERMS.onCrew(u, r) || (['dispatcher', 'manager'].includes(u.role) && PERMS.same(r.district, u.district)); if (!mine) return;
        const sm = jobSummary(r.data), h = Math.floor((Date.now() - last) / 3600e3), lead = s.users.find(x => x.id === r.owner_id), id = Math.abs([...r.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7));
        items.push({ id, job_id: r.id, kind: 'stale', title: `No activity for ${h >= 48 ? Math.floor(h / 24) + ' days' : h + ' hours'}`, body: `${[sm.ticket && 'Ticket ' + sm.ticket, sm.customer].filter(Boolean).join(' · ')} — ${lead ? lead.name : 'the supervisor'} has not opened it since ${new Date(last).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`, created_at: new Date(last + ST).toISOString(), read_at: read[u.id + ':' + id] || null }); });
      return { unread: items.filter(i => !i.read_at).length, items }; },
    async notificationsRead(ids) { const u = need(), s = S(), read = s.readNotes = s.readNotes || {}; const all = ids || (await this.notifications()).items.map(i => i.id); all.forEach(id => { read[u.id + ':' + id] = new Date().toISOString(); }); return { ok: true }; },
    async pushKey() { return { key: null }; }, async pushSubscribe() { return { ok: true }; }, async pushTest() { return { sent: 0 }; }
  };
}

/* ================= company asset list: type a serial number, the line fills itself (works offline) ================= */
let ASSETS = null, ASSET_META = null, ASSET_LOADING = null;
const akey = v => String(v ?? '').trim().toUpperCase();
const aidb = () => new Promise((ok, no) => { const r = indexedDB.open('ftk-assets', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const aget = async k => { const d = await aidb(); return new Promise(ok => { const t = d.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => ok(t.result); t.onerror = () => ok(null); }); };
const aput = async (k, v) => { const d = await aidb(); return new Promise(ok => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = ok; }); };
function assetsFrom(pack) { const m = new Map(), c = pack.cols; pack.rows.forEach(r => { const o = {}; c.forEach((k, i) => { o[k] = r[i]; }); m.set(akey(o.serial), o); }); return m; }
/* after sign-in: keep a copy of the whole list on this device, refreshed when an admin loads a new one */
async function assetsSync() {
  if (!API.assetsMeta) return;
  try {
    const cached = await aget('pack').catch(() => null);
    if (cached && !ASSETS) { ASSETS = assetsFrom(cached); ASSET_META = { count: cached.rows.length, version: cached.version }; }
    const meta = await API.assetsMeta(); ASSET_META = { ...meta };
    if (!meta.count) { ASSETS = new Map(); return; }
    if (cached && cached.version === meta.version) return;
    const pack = await API.assetsAll(); ASSETS = assetsFrom(pack); await aput('pack', pack).catch(() => { });
  } catch (e) { /* offline: keep using the copy on this device */ }
}
function assetFind(serial) { const k = akey(serial); return k && ASSETS ? ASSETS.get(k) || null : null; }
const DAYLY = b => /day/i.test(b || '') && !/^first day$/i.test(b || '') && !/ft\./i.test(b || '');
function assetUom(b) {
  b = b || ''; if (/ft\. per day/i.test(b)) return 'Ft/day'; if (/footage/i.test(b)) return 'Ft (30 ft min)'; if (/5 day/i.test(b)) return 'Day (5-day min)';
  if (DAYLY(b)) return 'Day'; if (/cut/i.test(b)) return 'Cut'; if (/job/i.test(b)) return 'Run/job'; if (/run/i.test(b)) return 'Run'; if (/first day/i.test(b)) return 'Each'; return b ? b : '';
}
const freeDays = b => /5 day/i.test(b || '') ? 5 : 1;
const nstr = v => v == null || v === '' ? '' : String(v);
function assetRates(a) { const b = a.basis || '', r1 = a.rate1, r2 = a.rate2; const add = r2 != null ? r2 : (/^per day$|ft\. per day/i.test(b) ? r1 : null); return { min: nstr(r1), add: nstr(add) }; }
function fillTicketLine(l, a) {
  const { min, add } = assetRates(a);
  Object.assign(l, { item: a.serial, desc: a.description || l.desc, uom: assetUom(a.basis), min, add, minDays: '1' });
  if (DAYLY(a.basis) && l.start && l.stop) { const d = Math.round((new Date(l.stop + 'T12:00:00') - new Date(l.start + 'T12:00:00')) / 864e5) + 1; l.addDays = String(Math.max(0, d - freeDays(a.basis))); }
  else if (!DAYLY(a.basis)) l.addDays = '0';
}
function fillCostLine(c, a, dayIdx) {
  const { min, add } = assetRates(a), before = (J.daily.days || []).slice(0, dayIdx).some(d => (d.costs || []).some(x => akey(x.sn) === akey(a.serial)));
  Object.assign(c, { sn: a.serial, desc: a.description || c.desc, p: before && add !== '' ? add : min }); if (num(c.q) == null) c.q = '1';
}
const assetNote = a => [a.basis && assetUom(a.basis), a.rate1 == null ? 'not priced' : null, a.notes].filter(Boolean).join(' · ');
async function assetLookup(serial) { let a = assetFind(serial); if (!a && !ASSETS && API.assetLookup) a = await API.assetLookup(serial).catch(() => null); return a; }
/* suggestions while typing a serial */
function assetSuggest(el) {
  let dl = document.getElementById('assetlist'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'assetlist'; document.body.appendChild(dl); }
  el.setAttribute('list', 'assetlist'); const k = akey(el.value);
  if (!ASSETS || k.length < 2) { dl.innerHTML = ''; return; }
  const out = []; for (const [s, a] of ASSETS) { if (s.startsWith(k)) { out.push(`<option value="${H(a.serial)}">${H(a.description)}${a.rate1 != null ? ' · ' + H(money(a.rate1)) : ''}</option>`); if (out.length >= 15) break; } }
  dl.innerHTML = out.join('');
}
const isSerialField = p => /^ft\.lines\.\d+\.item$/.test(p || '') || /^daily\.days\.\d+\.costs\.\d+\.sn$/.test(p || '') || /^dl\.tools\.\d+\.sn$/.test(p || '') || /^bha\.\d+\.tools\.\d+\.sn$/.test(p || '');
document.addEventListener('input', e => { const el = e.target; if (isSerialField(el.dataset.p) || el.id === 'at-serial') assetSuggest(el); });
document.addEventListener('change', async e => {
  const el = e.target, p = el.dataset.p;
  if (el.id === 'at-serial') { const a = await assetLookup(el.value); if (a) { const c = $('#at-cat'); if (c && !c.value) c.value = a.description; toast(`${a.serial}: ${a.description}`); } return; }
  if (!isSerialField(p) || RO || !J) return;
  const a = await assetLookup(el.value);
  let m0;
  /* dispatch log: asset list + BHA + tool register + the OD in the description */
  if ((m0 = /^dl\.tools\.(\d+)\.sn$/.exec(p))) { const t = J.dl.tools[+m0[1]]; if (t) dlSerialChanged(t, a); return; }
  /* BHA tool: sizes from the dispatch log line with that serial, description from the asset list */
  if ((m0 = /^bha\.(\d+)\.tools\.(\d+)\.sn$/.exec(p))) { const bt = J.bha[+m0[1]] && J.bha[+m0[1]].tools[+m0[2]]; if (!bt) return;
    let n = bhaFromDispatch(bt); if (a && !String(bt.desc || '').trim()) { bt.desc = a.description; n++; }
    if (n) { touch(); render(); toast(`${String(bt.sn).trim()}: filled from the ${a ? 'asset list and ' : ''}dispatch log`); } return; } if (!a) { if (el.value.trim() && ASSETS && ASSETS.size) toast(`${el.value.trim()} is not in the asset list — fill the line in by hand.`); return; }
  let m;
  if ((m = /^ft\.lines\.(\d+)\.item$/.exec(p))) fillTicketLine(J.ft.lines[+m[1]], a);
  else if ((m = /^daily\.days\.(\d+)\.costs\.(\d+)\.sn$/.exec(p))) fillCostLine(J.daily.days[+m[1]].costs[+m[2]], a, +m[1]);
  touch(); render();
  toast(`${a.serial}: ${a.description}${assetNote(a) ? ' — ' + assetNote(a) : ''}`);
});

/* admin: load the asset list from the Excel file (Tools page) */
function assetPanel() {
  if (!API.assetsMeta) return '';
  const m = ASSET_META || {}, admin = ME.role === 'admin';
  if (!admin) return m.count ? `<p class="small muted">Asset list: ${Number(m.count).toLocaleString()} serial numbers${ASSETS && ASSETS.size ? ' — on this device for offline lookup' : ''}. Type a serial on a field ticket or daily cost line and it fills in.</p>` : '';
  return `<details class="panel" id="assetpanel"${m.count ? '' : ' open'}><summary><b>Asset list (serial number lookup)</b> — ${m.count ? `${Number(m.count).toLocaleString()} assets${m.imported_at ? ', loaded ' + H(new Date(m.imported_at).toLocaleDateString()) : ''}${m.file ? ' from ' + H(m.file) : ''}` : 'not loaded yet'}</summary>
    <p class="small" style="margin-top:8px">Load the company asset list (.xlsx). When anyone types a serial number on a field ticket (Item #) or a daily cost line, the description, unit and rates fill in. The list is kept on each device so it works offline. Expected columns: <i>Asset Serial Number, Asset Description, Location, Price Region, Price Book, Price Book Category, Price Book Line Item, Rate Basis, Rate 1, Rate 2, Pricing Notes</i>. Loading a file replaces the whole list.</p>
    <div class="row"><input type="file" id="asset-file" accept=".xlsx" aria-label="Asset list Excel file"><button type="button" class="btn pri" data-sh="op" data-op="assetload">Load asset list</button><span id="asset-prog" class="small muted"></span></div></details>`;
}
async function assetImport() {
  const f = $('#asset-file').files[0]; if (!f) return toast('Choose the asset list .xlsx file first.');
  const prog = t => { const el = $('#asset-prog'); if (el) el.textContent = t; };
  try {
    prog('Reading the file…'); if (!window.ExcelJS) await loadScript('lib/exceljs.min.js');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
    const ws = wb.worksheets.find(w => /serial/i.test(String(w.getRow(1).values.join('|')))) || wb.worksheets[0];
    const head = (ws.getRow(1).values || []).map(v => String(v || '').toLowerCase());
    const col = re => head.findIndex(h => re.test(h));
    const C = { serial: col(/serial/), description: col(/description/), location: col(/location/), region: col(/region/), book: col(/^price book$/), category: col(/category/), line_item: col(/line item/), basis: col(/basis/), rate1: col(/rate 1/), rate2: col(/rate 2/), notes: col(/notes/) };
    if (C.serial < 0 || C.description < 0) return prog('This file has no "Asset Serial Number" / "Asset Description" columns.');
    const cell = v => v && typeof v === 'object' ? (v.result ?? v.text ?? (v.richText ? v.richText.map(t => t.text).join('') : '')) : v;
    const rows = []; ws.eachRow((row, n) => { if (n === 1) return; const v = row.values, o = {}; for (const [k, i] of Object.entries(C)) o[k] = i < 0 ? '' : cell(v[i]) ?? ''; if (String(o.serial).trim()) rows.push(o); });
    if (!rows.length) return prog('No rows found.');
    for (let i = 0; i < rows.length; i += 4000) {
      prog(`Loading ${Math.min(i + 4000, rows.length).toLocaleString()} of ${rows.length.toLocaleString()}…`);
      const r = await API.assetsImport({ rows: rows.slice(i, i + 4000), first: i === 0, last: i + 4000 >= rows.length, file: f.name });
      if (r.meta && r.meta.count) ASSET_META = r.meta;
    }
    prog(''); toast(`Asset list loaded: ${Number(ASSET_META.count).toLocaleString()} assets`); await assetsSync(); render();
  } catch (e) { prog(''); toast('Could not load the asset list: ' + (e.message || e)); }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-sh="op"][data-op="assetload"]'); if (b) { b.disabled = true; assetImport().finally(() => { b.disabled = false; }); } });
if (MODE === 'server') Object.assign(OfflineApi, {
  assetsMeta: () => OfflineApi.net('GET', '/api/assets/meta'), assetsAll: () => OfflineApi.net('GET', '/api/assets/all'),
  assetLookup: s => OfflineApi.net('GET', '/api/assets/lookup/' + encodeURIComponent(akey(s))), assetsImport: b => OfflineApi.net('POST', '/api/assets/import', b)
});
/* demo: a small made-up list (the real one loads on the live site) */
function demoAssetOps() {
  const rows = [['DEMO-0031', 'SUB, CROSSOVER, 2-3/8" PH6 BOX X 2-3/8" IF PIN', 'Kilgore, TX - Fishing & Rental', 'Lower 48', 'Fishing L48', 'Subs - Crossover', 'Thru 2-7/8" Connections', 'First Day / Add Day', 135, 93.75, '+50% premium/high-torque connection'],
    ['DEMO-A387', 'BUSHING TOP, 5-3/4" WP PIN x 2-7/8" IF BOX', 'Hobbs, NM - Fishing & Rental', 'Lower 48', 'Fishing L48', 'Bushings - Top Sub / Washpipe', 'Thru 5-3/4" Washpipe Pin', 'First Day / Add Day', 850, 550, ''],
    ['DEMO-M450', 'MILL, BLADED 4-1/2" OD W/ 2-7/8" REG PIN', 'Midland - Fishing & Rental', 'Lower 48', 'Fishing L48', 'Mills', 'Thru 4-1/2" OD', 'Per Run/Job (OD-inch rate applied)', 3622.5, null, 'Rate $805.00/OD inch x 4.5" OD'],
    ['DEMO-P700', 'PACKER, SERVICE 7" 32-A', 'Kilgore, TX - Fishing & Rental', 'Lower 48', 'Rental Tools', 'Packers', 'Thru 7" Casing', 'First 5 Days / Add Days', 1312.5, 125, ''],
    ['DEMO-SW27', 'SWIVEL, TUBING, 2-7/8" EUE 8RD CONNS.', 'Sibley - Fishing & Rental', 'Lower 48', 'Rental Tools', 'Swivels', 'Thru 2-7/8" EUE', 'First Day / Add Days', 687.5, 218.75, ''],
    ['DEMO-LS01', 'SUB, LIFT, 2-3/8" REG CONNS.', 'Kilgore, TX - Fishing & Rental', 'Lower 48', '', '', '', '', null, null, 'NOT PRICED - No size found in description']];
  const pack = { version: 'demo1', cols: ['serial', 'description', 'location', 'region', 'book', 'category', 'line_item', 'basis', 'rate1', 'rate2', 'notes'], rows };
  return { async assetsMeta() { return { count: rows.length, version: 'demo1', imported_at: null, file: 'sample list' }; }, async assetsAll() { return pack; }, async assetLookup(s) { const m = assetsFrom(pack).get(akey(s)); if (!m) throw { status: 404, message: 'Not found' }; return m; }, async assetsImport() { throw { message: 'The demo uses a small sample list. Load the real list on the live site.' }; } };
}

/* ================= field ticket: customer sign-off — electronic signature (draw or type) and the customer's stamp ================= */
const SIG_FONT = '"Segoe Script","Brush Script MT","Snell Roundhand","Apple Chancery","Dancing Script","Lucida Handwriting",cursive';
let SIGMODE = 'draw', SIGPAD = null;
function signoffSection() {
  const ft = J.ft, st = ft.stamp = ft.stamp || { required: false, title: '', lines: [] }, sg = ft.sign || {}, g = J.gi;
  if (!Array.isArray(st.lines)) st.lines = [];
  const stampBox = st.required ? `<div class="stampbox">
      <div class="row" style="align-items:flex-end"><div class="fld grow"><label for="st-title">Stamp heading (customer)</label><input id="st-title" data-p="ft.stamp.title" value="${H(st.title || '')}" placeholder="${H(g.customer || 'Customer name')}"></div>
        ${g.customer ? `<button type="button" class="btn sm" data-act="stampload">Use last ${H(g.customer)} stamp</button>` : ''}</div>
      <p class="small muted" style="margin:6px 0">Column 1 is the customer's coding or description (AFE, GL code, cost center, approver…); column 2 is what goes in it.</p>
      ${grid('ft.stamp.lines', [{ k: 'k', l: 'Coding / description', w: '14em' }, { k: 'v', l: 'Entry', w: '16em' }], { add: 'Add stamp line' })}</div>` : '';
  const signed = !!sg.img;
  return `<h2 id="signoff">Customer sign-off</h2>
  <div class="cols2 signoff" style="align-items:start">
   <div class="panel">
    <div class="row" style="align-items:center;justify-content:space-between"><h3 style="margin:0">Customer stamp</h3>
      <label class="toggle"><input type="checkbox" id="st-req"${st.required ? ' checked' : ''}><span>Stamp required</span></label></div>
    ${st.required ? stampBox : '<p class="small muted">Turn on <b>Stamp required</b> when this customer needs their stamp on the ticket. It prints in a box above the signature.</p>'}
   </div>
   <div class="panel">
    <h3 style="margin-top:0">Customer signature</h3>
    ${signed ? `<div class="sigshow"><img src="${sg.img}" alt="Customer signature"></div>
      <p class="small">${H(sg.name || '')}${sg.title ? ', ' + H(sg.title) : ''} · ${H(usDate(sg.date))} · ${sg.how === 'type' ? 'typed' : 'drawn'}${sg.at ? ' · ' + H(new Date(sg.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : ''}</p>
      <button type="button" class="btn sm ghost" data-act="sigclear">Clear signature</button>`
    : `<div class="row" role="tablist" aria-label="How to sign"><button type="button" class="btn sm${SIGMODE === 'draw' ? ' pri' : ''}" data-act="sigmode" data-m="draw" role="tab" aria-selected="${SIGMODE === 'draw'}">Draw</button><button type="button" class="btn sm${SIGMODE === 'type' ? ' pri' : ''}" data-act="sigmode" data-m="type" role="tab" aria-selected="${SIGMODE === 'type'}">Type</button></div>
      ${SIGMODE === 'draw' ? `<canvas id="sigpad" class="sigpad" width="900" height="260" aria-label="Sign here with a finger, stylus or mouse"></canvas><div class="row" style="justify-content:space-between"><span class="small muted">Sign above with a finger, stylus or mouse.</span><button type="button" class="btn sm ghost" data-act="sigpadclear">Clear</button></div>`
        : `<div class="fld"><label for="sig-typed">Type the signature</label><input id="sig-typed" autocomplete="off" placeholder="Full name"></div><div class="sigprev" id="sig-prev" style="font-family:${H(SIG_FONT)}"></div>`}
      <div class="row" style="margin-top:8px"><div class="fld grow"><label for="sig-name">Printed name</label><input id="sig-name" autocomplete="off" value="${H(g.dayCo || '')}"></div><div class="fld grow"><label for="sig-title">Title (optional)</label><input id="sig-title" autocomplete="off" placeholder="Company man, foreman…"></div><div class="fld"><label for="sig-date">Date</label><input id="sig-date" type="date" value="${today()}"></div></div>
      <p class="small muted">By signing, the customer accepts the work and charges on this ticket.</p>
      <button type="button" class="btn pri" data-act="sigaccept">Accept signature</button>`}
   </div></div>`;
}
/* drawing pad */
function sigPadInit() {
  const c = document.getElementById('sigpad'); if (!c || c.dataset.ready) return; c.dataset.ready = '1';
  const x = c.getContext('2d'); x.lineWidth = 4.5; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0B0B0B';
  let down = false, last = null; SIGPAD = { c, ink: false };
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.addEventListener('pointerdown', e => { if (RO) return; down = true; last = pt(e); c.setPointerCapture(e.pointerId); x.beginPath(); x.arc(last[0], last[1], 2, 0, 7); x.fill(); SIGPAD.ink = true; e.preventDefault(); });
  c.addEventListener('pointermove', e => { if (!down) return; const p = pt(e); x.beginPath(); x.moveTo(last[0], last[1]); x.lineTo(p[0], p[1]); x.stroke(); last = p; e.preventDefault(); });
  const up = () => { down = false; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('pointerleave', up);
}
new MutationObserver(() => { if (document.getElementById('sigpad')) sigPadInit(); }).observe(document.documentElement, { childList: true, subtree: true });
/* crop to the ink and export a PNG */
function sigCrop(c) {
  const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let a = c.width, b = c.height, r = 0, s = 0;
  for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) if (d[(yy * c.width + xx) * 4 + 3] > 20) { if (xx < a) a = xx; if (xx > r) r = xx; if (yy < b) b = yy; if (yy > s) s = yy; }
  if (r <= a || s <= b) return null;
  const pad = 8, w = r - a + pad * 2, h = s - b + pad * 2, o = document.createElement('canvas'); o.width = w; o.height = h;
  o.getContext('2d').drawImage(c, a - pad, b - pad, w, h, 0, 0, w, h); return { img: o.toDataURL('image/png'), ratio: w / h };
}
function sigFromText(t) {
  const c = document.createElement('canvas'); c.width = 900; c.height = 260; const x = c.getContext('2d');
  x.fillStyle = '#0B0B0B'; let size = 120; x.font = `${size}px ${SIG_FONT}`; while (x.measureText(t).width > 860 && size > 40) { size -= 6; x.font = `${size}px ${SIG_FONT}`; }
  x.textBaseline = 'middle'; x.fillText(t, 20, 135); return sigCrop(c);
}
document.addEventListener('input', e => { if (e.target.id === 'sig-typed') { const p = $('#sig-prev'); if (p) p.textContent = e.target.value; } });
document.addEventListener('change', e => {
  if (e.target.id !== 'st-req' || !J || RO) return;
  J.ft.stamp = J.ft.stamp || { lines: [] }; J.ft.stamp.required = e.target.checked;
  if (e.target.checked && !(J.ft.stamp.lines || []).length) J.ft.stamp.lines = [{ k: 'AFE #', v: J.gi.afe || '' }, { k: 'GL / cost code', v: '' }, { k: 'Approved by', v: '' }];
  if (e.target.checked && !J.ft.stamp.title) J.ft.stamp.title = J.gi.customer || '';
  touch(); render(); toast(e.target.checked ? 'Stamp required — it prints on the ticket' : 'Stamp turned off — it will not print');
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || !J) return; const a = b.dataset.act;
  if (a === 'sigmode') { SIGMODE = b.dataset.m; render(); return; }
  if (a === 'sigpadclear') { const c = $('#sigpad'); c.getContext('2d').clearRect(0, 0, c.width, c.height); if (SIGPAD) SIGPAD.ink = false; return; }
  if (a === 'sigaccept') {
    const name = $('#sig-name').value.trim(), title = $('#sig-title').value.trim(), date = $('#sig-date').value || today();
    let out = null;
    if (SIGMODE === 'draw') { if (!SIGPAD || !SIGPAD.ink) return toast('Sign in the box first.'); out = sigCrop($('#sigpad')); }
    else { const t = $('#sig-typed').value.trim(); if (!t) return toast('Type the signature first.'); out = sigFromText(t); }
    if (!out) return toast('Sign in the box first.');
    if (!name) { $('#sig-name').focus(); return toast('Add the printed name of the person signing.'); }
    J.ft.sign = { img: out.img, ratio: Math.round(out.ratio * 100) / 100, how: SIGMODE, name, title, date, at: new Date().toISOString(), by: ME.id };
    touch(); render(); toast('Signature saved on the ticket'); return;
  }
  if (a === 'sigclear') return ask('Clear the customer signature?', 'The ticket will need to be signed again.', 'Clear signature', () => { delete J.ft.sign; touch(); render(); });
  if (a === 'stampload') {
    try { const r = await API.stampTemplate(J.gi.customer, META && META.id);
      if (!r || !r.lines || !r.lines.length) return toast(`No earlier ${J.gi.customer} ticket has a stamp yet.`);
      const go2 = () => { J.ft.stamp.title = r.title || J.ft.stamp.title; J.ft.stamp.lines = r.lines.map(l => ({ k: l.k, v: l.keep ? l.v : '' })); touch(); render(); toast(`Stamp lines from ${r.ticket ? 'ticket ' + r.ticket : 'the last ticket'} — fill in the entries`); };
      return (J.ft.stamp.lines || []).some(l => l.v) ? ask('Replace the stamp lines?', 'The lines here will be replaced with the coding from the last stamp for this customer.', 'Replace', go2) : go2();
    } catch (x) { toast(x.message); }
  }
});
/* finalize: say what is missing */
function signoffWarn() {
  if (!J || !J.mods.ft) return '';
  const st = J.ft.stamp || {}, miss = [];
  if (!(J.ft.sign && J.ft.sign.img)) miss.push('the customer has not signed the field ticket');
  if (st.required && (!(st.lines || []).length || (st.lines || []).some(l => String(l.k || '').trim() && !String(l.v || '').trim()))) miss.push('the customer stamp has blank entries');
  return miss.length ? `Note: ${miss.join(' and ')}. ` : '';
}
if (MODE === 'server') Object.assign(OfflineApi, { stampTemplate: (customer, not) => OfflineApi.net('GET', `/api/stamp-template?customer=${encodeURIComponent(customer || '')}${not ? '&not=' + encodeURIComponent(not) : ''}`) });
function demoStampOps(S, need) {
  return { async stampTemplate(customer, not) { const u = need(), c = String(customer || '').trim().toLowerCase();
    const r = Object.values(S().jobs).filter(r => r.id !== not && PERMS.canViewJob(u, r) && String((r.data.gi || {}).customer || '').trim().toLowerCase() === c && r.data.ft && r.data.ft.stamp && (r.data.ft.stamp.lines || []).length).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    return r ? { title: r.data.ft.stamp.title, lines: r.data.ft.stamp.lines.map(l => ({ k: l.k })), ticket: (r.data.gi || {}).ticket } : { lines: [] }; } };
}

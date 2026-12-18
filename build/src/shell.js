/* ---------- app shell: sign-in, dashboard, team, saving ---------- */
const MODE = window.YJ_MODE || 'demo';              // 'server' on the deployed site, 'demo' in the Claude preview
let BRAND = { name: '', logo: '' }, SETTINGS = { company: { remit: [], disclaimer: '' }, districts: [] }, ME = null, USERS = [], JOBS = [], META = null, SCREEN = 'login', RO = false;
let jobs = {}, J = null, db = null, dl = null, view = 'setup', ui = { day: 0, bha: 0 };
const dirty = new Set(); let writing = false, timer = null;
const DF = { fts: '', district: '', customer: '', from: '', to: '', year: '', month: '', q: '' };
function status(t) { $('#status').textContent = t; }
function toast(t) { const el = $('#toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => el.style.display = 'none', 3600); }
const roleName = r => (PERMS.ROLE_NAMES[r] || r).replace(/ \(.*/, '');

/* ----- API: the deployed server ----- */
async function http(method, url, body) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-YJ': '1' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.json().catch(() => ({}));
  if (!r.ok) throw { status: r.status, message: t.error || 'Request failed (' + r.status + ')', body: t };
  return t;
}
const HttpApi = {
  brand: () => http('GET', '/api/brand'), me: () => http('GET', '/api/me'), login: (u, p) => http('POST', '/api/login', { username: u, password: p }), logout: () => http('POST', '/api/logout'),
  changePassword: (current, next) => http('POST', '/api/me/password', { current, next }),
  listUsers: () => http('GET', '/api/users'), addUser: b => http('POST', '/api/users', b), updateUser: (id, b) => http('PATCH', '/api/users/' + id, b),
  resetPassword: (id, password) => http('POST', `/api/users/${id}/password`, { password }), deleteUser: id => http('DELETE', '/api/users/' + id),
  saveSettings: s => http('PUT', '/api/settings', s),
  listJobs: () => http('GET', '/api/jobs'), getJob: id => http('GET', '/api/jobs/' + encodeURIComponent(id)),
  createJob: b => http('POST', '/api/jobs', b), saveJob: (id, b) => http('PUT', '/api/jobs/' + encodeURIComponent(id), b), deleteJob: id => http('DELETE', '/api/jobs/' + encodeURIComponent(id))
};

/* ----- API: demo, kept in this browser, same rules as the server ----- */
const DemoApi = (() => {
  const KEY = 'ftk-demo-v12', SKEY = 'ftk-demo-session';
  const fail = (status, message) => { throw { status, message }; };
  const hash = async s => { try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('yj:' + s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (e) { return 'p:' + s; } };
  let st = null, uid = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } };
  async function seed() {
    const pw = await hash('demo1234');
    const users = [['admin', 'Demo Admin', 'admin', 'East Texas'], ['mgr.east', 'East Texas Manager', 'manager', 'East Texas'], ['disp.east', 'East Texas Dispatch', 'dispatcher', 'East Texas'], ['sales.east', 'East Texas Sales', 'sales', 'East Texas'],
      ['fts.wells', 'J. Wells', 'fts', 'East Texas'], ['fts.ortiz', 'C. Ortiz', 'fts', 'East Texas'], ['mgr.west', 'West Texas Manager', 'manager', 'West Texas'], ['fts.carter', 'B. Carter', 'fts', 'West Texas'], ['bill.office', 'Billing Office', 'billing', '']]
      .map(([username, name, role, district], i) => ({ id: i + 1, username, name, role, district, pw, active: true, must_change: false }));
    st = { users, nextId: users.length + 1, settings: { company: { name: 'Yellowjacket Oilfield Services', logo: '/*YJLOGO*/', logoW: 640, logoH: 224, remit: ['Yellowjacket Oilfield Services', 'Kilgore, TX'], disclaimer: 'THIS IS NOT AN INVOICE. SIGNATURE COPY ONLY. THIS COPY WILL BE RESUBMITTED WITH INVOICE FOR PAYMENT.' },
      districts: [{ name: 'East Texas', lines: ['East Texas Yard', '100 Industrial Blvd.', 'Anytown TX 75000'], taxRate: '8.25' }, { name: 'West Texas', lines: ['West Texas Yard', '200 County Rd. 100', 'Anytown TX 79700'], taxRate: '8.25' }] }, jobs: {} };
    const put = (data, owner, district) => { data.id = uid0(); data.gi.district = district; st.jobs[data.id] = { id: data.id, owner_id: owner, district, data, version: 1, updated_at: new Date().toISOString(), updated_by: owner }; };
    const a = sampleJob(); delete a.sample; put(a, 5, 'East Texas'); st.jobs[a.id].crew = [6];   // C. Ortiz works nights on this one
    const b = sampleJob(); delete b.sample; Object.assign(b.gi, { customer: 'Rusk County Operating (sample)', lease: 'Henderson Unit', well: '7', ticket: '25-1191', start: '2025-12-12', end: '2025-12-13', daySup: 'C. Ortiz' }); put(b, 6, 'East Texas');
    const c = blankJob('Fishing'); Object.assign(c.gi, { customer: 'Permian Ridge Operating (sample)', address: '400 W. Illinois Ave.', cityState: 'Midland TX', zip: '79701', lease: 'Duck Pond', well: '4HM', county: 'Midland', state: 'TX', ticket: '124601', start: '2026-10-16', end: '2026-10-17', jobType: 'Fishing & Rental - Repairs and Maintenance Cased Hole', salesman: 'R. Wood', orderedBy: 'B. Gustus', daySup: 'B. Carter' });
    const L = (q, item, desc, min, add, d, tax, s = '2026-10-16', e = '2026-10-17') => ({ q, item, desc, po: '', min, add, start: s, stop: e, minDays: '1', addDays: add ? '1' : '0', d, tax });
    c.ft = { v: 2, taxRate: '8.25', lines: [L('1', 'SUP12', 'FISHING TOOL SUPERVISOR, B. CARTER', '1850', '1850', '10', true), L('1', 'MILEAGE', 'OPERATOR MILEAGE, TRUCK & FUEL', '385', '385', '10', true), L('1', 'REVPKG', 'REVERSE UNIT PACKAGE - 10K PUMP', '2500', '2500', '', true),
      L('1', 'JARA-318', 'JAR, ACCELERATOR, 3-1/8" OD WITH 2-3/8" REG CONN.', '1800', '1800', '', true), L('1', 'S161', 'OVERSHOT, S150, 3-3/4" 2-3/8" REG BOX', '500', '500', '10', true), L('103', 'INSP', 'INSPECTION OF TOOLS, PER CONNECTION', '36', '', '10', true, '2026-10-17', '2026-10-17'),
      L('326', 'DIESEL', 'DIESEL FUEL CHARGES PER GALLON', '7', '', '', false, '2026-10-17', '2026-10-17'), L('1', 'ENVS', 'ENVIRONMENTAL SURCHARGE', '325', '', '', false, '2026-10-17', '2026-10-17')] };
    put(c, 8, 'West Texas');
    /* keep the demo's open jobs current, so utilization has something to show */
    const recent = (id, n) => { const j = st.jobs[id].data, t = new Date(), iso = k => { const x = new Date(t); x.setDate(t.getDate() - k); return x.toISOString().slice(0, 10); };
      j.gi.start = iso(n - 1); j.gi.end = ''; (j.daily.days || []).forEach((d, i) => { d.date = iso(Math.max(0, n - 1 - i)); }); (j.ft.lines || []).forEach(l => { l.start = j.gi.start; l.stop = iso(0); }); };
    recent(a.id, Math.min(new Date().getDate(), 3)); recent(b.id, Math.min(new Date().getDate(), 2)); recent(c.id, 1);
    const d = sampleJob(); delete d.sample; Object.assign(d.gi, { customer: 'Cypress Creek Resources (sample)', lease: 'Bell Ranch', well: '1H', ticket: '25-1177', start: '2025-11-18', end: '2025-11-20', daySup: 'J. Wells' }); put(d, 5, 'East Texas');
    st.jobs[d.id].status = 'submitted'; st.jobs[d.id].status_log = [{ action: 'finalize', status: 'submitted', by: 5, at: new Date(Date.now() - 36e5).toISOString(), note: '' }];
    const e = sampleJob(); delete e.sample; Object.assign(e.gi, { customer: 'Pinewood Energy Partners', lease: 'Smith Lease', well: '1H', ticket: '25-1102', start: '2025-10-06', end: '2025-10-09', daySup: 'C. Ortiz' }); put(e, 6, 'East Texas');
    st.jobs[e.id].status = 'billing'; st.jobs[e.id].status_log = [{ action: 'finalize', status: 'submitted', by: 6, at: '2025-10-09T20:00:00Z', note: '' }, { action: 'approve', status: 'billing', by: 2, at: '2025-10-10T15:00:00Z', note: '' }];
    /* finished, invoiced jobs already in the archive */
    const inv = [['Pinewood Energy Partners', 'Smith Lease', '2H', '25-0874', '2025-08-11', '2025-08-14', 5, 'East Texas'], ['Cypress Creek Resources (sample)', 'Bell Ranch', '3H', '25-0951', '2025-09-02', '2025-09-05', 6, 'East Texas'],
      ['Pinewood Energy Partners', 'Smith Lease', '4H', '25-0990', '2025-09-22', '2025-09-24', 5, 'East Texas'], ['Mesa Verde Operating (sample)', 'Hagan Unit', '12', '26-0215', '2026-03-09', '2026-03-12', 8, 'West Texas']].map(([customer, lease, well, ticket, start, end, owner, dist]) => {
      const x = sampleJob(); delete x.sample; Object.assign(x.gi, { customer, lease, well, ticket, start, end }); put(x, owner, dist);
      st.jobs[x.id].status = 'invoiced'; st.jobs[x.id].status_log = [{ action: 'finalize', status: 'submitted', by: owner, at: end + 'T20:00:00Z', note: '' }, { action: 'approve', status: 'billing', by: dist === 'East Texas' ? 2 : 7, at: end + 'T22:00:00Z', note: '' }, { action: 'invoice', status: 'invoiced', by: 9, at: end + 'T23:00:00Z', note: '' }];
      return x.id; });
    Object.values(st.jobs).forEach(r => credit(r, r.data));
    { const w = st.jobs[b.id].work || {}, d0 = Object.keys(w).sort()[0]; if (d0 && d0 < today()) { w[d0] = [...w[d0], 8]; st.jobs[b.id].crew = [8]; } }   // B. Carter, borrowed from West Texas for a day: it counts for East Texas
    demoSeedOps(st, { east: a.id, west: c.id, billing: e.id, invoiced: inv });
    const ago = h => new Date(Date.now() - h * 3600e3).toISOString(); Object.values(st.jobs).forEach(r => { r.last_open_at = ago(2); }); st.jobs[c.id].last_open_at = ago(30);   // West Texas: nobody has opened 124601 for 30 hours
    persist();
  }
  const uid0 = () => 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  async function load() {
    if (st) return;
    try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
    if (!st) await seed();
    try { uid = Number(sessionStorage.getItem(SKEY)) || null; } catch (e) { uid = null; }
  }
  const me = () => st.users.find(u => u.id === uid && u.active);
  const pub = u => ({ id: u.id, username: u.username, name: u.name, role: u.role, district: u.district, must_change: !!u.must_change });
  const need = () => { const u = me(); if (!u) fail(401, 'Please sign in.'); return u; };
  const names = id => { const u = st.users.find(x => x.id === id); return u ? u.name + (u.active ? '' : ' (removed)') : 'Unassigned'; };
  const out = (r, u) => { const s = jobSummary(r.data); r.crew = r.crew || []; return { id: r.id, owner_id: r.owner_id, owner_name: names(r.owner_id), crew: r.crew.slice(), crew_names: r.crew.map(names), can_set_crew: PERMS.canSetCrew(u, r), district: r.district, customer: s.customer, well: s.well, ticket: s.ticket, start_date: s.start, job_type: s.jobType, amount: s.amount, version: r.version, updated_at: r.updated_at, updated_by_name: names(r.updated_by), can_edit: PERMS.canEditJob(u, r), can_dispatch: PERMS.canEditDispatch(u, r), can_delete: PERMS.canDeleteJob(u, r), work_summary: workSum(r), status: r.status || 'active', status_log: (r.status_log || []).map(e => ({ ...e, by_name: names(e.by) })), file_count: ((st.files || {})[r.id] || []).length, can_finalize: PERMS.canFinalize(u, r), can_approve: PERMS.canApprove(u, r), can_reopen: PERMS.canReopen(u, r), can_reassign: PERMS.canReassign(u, r), can_attach: PERMS.canAttach(u, r), can_invoice: PERMS.canInvoice(u, r), can_move_tools: PERMS.canMoveTools(u, r), invoice_summary: demoInvSummary(r), archived: !!r.archived, can_archive: PERMS.canArchive(u, r), last_open_at: r.last_open_at || r.updated_at }; };
  const clone = x => JSON.parse(JSON.stringify(x));
  const credit = (r, data) => { const t = new Date(); t.setDate(t.getDate() + 1); r.work = creditWork(r.work || {}, jobDates(data, t.toISOString().slice(0, 10)), [r.owner_id, ...(r.crew || [])]); };
  const workSum = r => { const n = {}; Object.values(r.work || {}).forEach(ids => ids.forEach(id => { n[id] = (n[id] || 0) + 1; })); return Object.entries(n).map(([id, days]) => ({ id: Number(id), name: names(Number(id)), days })).sort((a, b) => b.days - a.days); };
  function assign(u, body, cur) {
    let ownerId = body.owner_id != null ? Number(body.owner_id) : (cur ? cur.owner_id : u.id); if (u.role === 'fts') ownerId = cur ? cur.owner_id : u.id;
    const owner = st.users.find(x => x.id === ownerId && x.active);
    const district = u.role === 'admin' ? String(body.district ?? cur?.district ?? owner?.district ?? '') : (cur && u.role === 'fts' ? cur.district : u.district);
    if (!(cur && cur.owner_id === ownerId && PERMS.same(cur.district, district)) && !PERMS.canAssign(u, owner || { id: ownerId, district }, district)) fail(403, 'You cannot assign the workbook to that tool hand or district.');
    const was = cur ? (cur.crew || []) : []; let crew = was.filter(id => id !== ownerId);
    if (Array.isArray(body.crew)) {
      const want = [...new Set(body.crew.map(Number).filter(n => n > 0 && n !== ownerId))];
      if (want.length !== was.length || want.some(id => !was.includes(id))) {
        if (!PERMS.canSetCrew(u, cur || { owner_id: ownerId, district, crew: [] })) fail(403, 'You cannot change who is assigned to this workbook.');
        for (const id of want.filter(id => !was.includes(id))) if (!PERMS.canBeOnCrew(u, st.users.find(x => x.id === id && x.active), district)) fail(403, 'Only supervisors and managers in this district can be assigned to the workbook.');
      }
      crew = want;
    }
    return { ownerId, district, crew };
  }
  return {
    async brand() { await load(); const c = st.settings.company || {}; return { name: c.name, logo: c.logo || '', logoW: c.logoW || 0, logoH: c.logoH || 0 }; },
    async me() { await load(); const u = need(); return { user: pub(u), settings: clone(st.settings) }; },
    async login(username, password) { await load(); const u = st.users.find(x => x.active && x.username === String(username).trim().toLowerCase()); if (!u || u.pw !== await hash(password)) fail(401, 'Wrong username or password.'); uid = u.id; try { sessionStorage.setItem(SKEY, uid); } catch (e) { } return { user: pub(u), settings: clone(st.settings) }; },
    async logout() { uid = null; try { sessionStorage.removeItem(SKEY); } catch (e) { } return { ok: true }; },
    async changePassword(cur, next) { const u = need(); if (u.pw !== await hash(cur)) fail(400, 'Current password is not right.'); if (String(next).length < 8) fail(400, 'New password must be at least 8 characters.'); u.pw = await hash(next); u.must_change = false; persist(); return { user: pub(u) }; },
    async listUsers() { const u = need(); return st.users.filter(x => x.active && PERMS.canSeeUser(u, x)).map(x => ({ ...pub(x), can_manage: PERMS.canManageUser(u, x) })); },
    async addUser(b) { const u = need(), role = String(b.role || ''), username = String(b.username || '').trim().toLowerCase(), name = String(b.name || '').trim(); let district = u.role === 'admin' ? String(b.district || '') : u.district;
      if (!PERMS.ROLES.includes(role)) fail(400, 'Pick a role.'); if (!PERMS.manageableRoles(u).includes(role)) fail(403, `Your account cannot add ${PERMS.ROLE_NAMES[role]} accounts.`);
      if (role !== 'admin' && !district) fail(400, 'Pick a district.'); if (!/^[a-z0-9._-]{3,40}$/.test(username)) fail(400, 'Username: 3-40 characters, letters, numbers, dot, dash or underscore.');
      if (!name) fail(400, 'Enter the person\'s name.'); if (String(b.password || '').length < 8) fail(400, 'Temporary password must be at least 8 characters.'); if (st.users.some(x => x.username === username)) fail(409, 'That username is taken.');
      const n = { id: st.nextId++, username, name, role, district, pw: await hash(b.password), active: true, must_change: true }; st.users.push(n); persist(); return { ...pub(n), can_manage: true }; },
    async updateUser(id, b) { const u = need(), t = st.users.find(x => x.id === Number(id) && x.active); if (!t || !PERMS.canManageUser(u, t)) fail(403, 'You cannot change that account.'); const role = b.role ?? t.role; if (!PERMS.manageableRoles(u).includes(role)) fail(403, 'You cannot give that role.'); t.role = role; if (b.name) t.name = String(b.name).trim(); if (u.role === 'admin' && b.district != null) t.district = String(b.district); persist(); return { ...pub(t), can_manage: true }; },
    async resetPassword(id, pw) { const u = need(), t = st.users.find(x => x.id === Number(id) && x.active); if (!t || !PERMS.canManageUser(u, t)) fail(403, 'You cannot change that account.'); if (String(pw).length < 8) fail(400, 'Temporary password must be at least 8 characters.'); t.pw = await hash(pw); t.must_change = true; persist(); return { ok: true }; },
    async deleteUser(id) { const u = need(), t = st.users.find(x => x.id === Number(id) && x.active); if (!t || !PERMS.canManageUser(u, t)) fail(403, 'You cannot change that account.'); t.active = false; t.username += '#removed-' + t.id; persist(); return { ok: true }; },
    async saveSettings(s) { const u = need(); if (!PERMS.canEditSettings(u)) fail(403, 'Only an admin can change settings.'); st.settings = clone(s); persist(); return clone(st.settings); },
    async listJobs() { const u = need(); return Object.values(st.jobs).filter(r => PERMS.canViewJob(u, r)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(r => out(r, u)); },
    async getJob(id) { const u = need(), r = st.jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.'); if (PERMS.onCrew(u, r)) { r.last_open_at = new Date().toISOString(); persist(); } return { ...out(r, u), data: clone(r.data) }; },
    async createJob(b) { const u = need(); if (!PERMS.canCreateJob(u)) fail(403, 'Your account cannot create workbooks.'); const a = assign(u, b, null), data = clone(b.data); data.id = uid0(); data.gi.district = a.district;
      st.jobs[data.id] = { id: data.id, owner_id: a.ownerId, crew: a.crew, district: a.district, data, version: 1, updated_at: new Date().toISOString(), updated_by: u.id }; credit(st.jobs[data.id], data); persist(); return out(st.jobs[data.id], u); },
    async saveJob(id, b) { const u = need(), r = st.jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.'); const ds = !PERMS.canEditJob(u, r) && PERMS.canEditDispatch(u, r); if (!PERMS.canEditJob(u, r) && !ds) fail(403, 'You can view and print this workbook but not change it.');
      if (ds) b = { ...b, data: dispatchOnly(r.data, b.data), owner_id: r.owner_id, crew: r.crew, district: r.district };
      if (Number(b.version) !== r.version) throw { status: 409, message: 'Someone else saved this workbook since you opened it.' };
      const a = ds ? { ownerId: r.owner_id, crew: r.crew || [], district: r.district } : assign(u, b, r), data = clone(b.data); data.id = id; data.gi.district = a.district; r.work = moveWorkDates(r.work, r.data, data); credit(r, data); Object.assign(r, { owner_id: a.ownerId, crew: a.crew, district: a.district, data, version: r.version + 1, updated_at: new Date().toISOString(), updated_by: u.id }); persist(); return out(r, u); },
    async deleteJob(id) { const u = need(), r = st.jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.'); if (!PERMS.canDeleteJob(u, r)) fail(403, 'Only a manager or admin can delete workbooks.'); if ((st.tools || []).some(t => t.job_id === id)) fail(400, 'Tools are still checked out to this workbook. Check them in first.'); delete st.jobs[id]; if (st.files) delete st.files[id]; persist(); return { ok: true }; },
    async setStatus(id, action, note) { const u = need(), r = st.jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.');
      const rules = { finalize: ['canFinalize', 'submitted'], approve: ['canApprove', 'billing'], return: ['canApprove', 'returned'], reopen: ['canReopen', 'active'], return_billing: ['canInvoice', 'submitted'], invoice: ['canInvoice', 'invoiced'] }, rule = rules[action];
      if (!rule || !PERMS[rule[0]](u, r)) fail(403, 'You cannot do that with this workbook right now.'); if (action === 'return' && !String(note || '').trim()) fail(400, 'Say what needs fixing so the supervisor knows.');
      if (action === 'return_billing' && !String(note || '').trim()) fail(400, 'Say what the manager needs to fix.');
      const prev = r.status; demoInvoiceStep(st, r, action, u, prev); if (action === 'invoice') r.archived = true; if (action === 'reopen') r.archived = false; if (action === 'invoice') note = 'Invoice ' + r.invoice.number;
      r.status = rule[1]; r.status_log = [...(r.status_log || []), { action, status: rule[1], by: u.id, at: new Date().toISOString(), note: String(note || '').trim() }]; r.version++; r.updated_at = new Date().toISOString(); r.updated_by = u.id; persist(); return { ...out(r, u), data: clone(r.data) }; },
    async assignJob(id, b) { const u = need(), r = st.jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.'); if (!PERMS.canReassign(u, r)) fail(403, 'Only a manager of this district or an admin can reassign this workbook.');
      const a = assign(u, { owner_id: b.owner_id ?? r.owner_id, crew: Array.isArray(b.crew) ? b.crew : r.crew, district: b.district }, r); Object.assign(r, { owner_id: a.ownerId, crew: a.crew, district: a.district, version: r.version + 1, updated_at: new Date().toISOString(), updated_by: u.id }); r.data.gi.district = a.district; persist(); return { ...out(r, u), data: clone(r.data) }; },
    async listFiles(id) { const u = need(), r = st.jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.'); return ((st.files || {})[id] || []).map(f => ({ ...f, data: undefined, uploaded_by_name: names(f.uploaded_by), can_remove: PERMS.canRemoveFile(u, r, f), offline: true })); },
    async getFile(id, f) { const x = ((st.files || {})[id] || []).find(y => y.id === f.id); if (!x) fail(404, 'File not found.'); const bin = atob(x.data), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: x.type }); },
    async uploadFile(id, file, note) { const u = need(), r = st.jobs[id]; if (!r || !PERMS.canViewJob(u, r)) fail(404, 'Workbook not found.'); if (!PERMS.canAttach(u, r)) fail(403, 'You cannot add files to this workbook.'); if (file.size > 1.5e6) fail(413, 'The demo keeps files in this browser, so it takes files up to 1.5 MB. The real site takes up to 20 MB.');
      const b64 = await new Promise((ok, no) => { const rd = new FileReader(); rd.onload = () => ok(String(rd.result).split(',')[1] || ''); rd.onerror = no; rd.readAsDataURL(file); });
      st.files = st.files || {}; const l = st.files[id] = st.files[id] || []; const f = { id: Date.now(), name: file.name, type: file.type || 'application/octet-stream', size: file.size, note: note || '', uploaded_by: u.id, created_at: new Date().toISOString(), data: b64 }; l.unshift(f);
      try { persist(); } catch (e) { l.shift(); fail(413, 'This browser is out of room for demo files.'); } return { ...f, data: undefined, uploaded_by_name: u.name, can_remove: true }; },
    async deleteFile(id, fid) { const u = need(), r = st.jobs[id], l = (st.files || {})[id] || [], f = l.find(x => x.id === Number(fid)); if (!r || !f) fail(404, 'File not found.'); if (!PERMS.canRemoveFile(u, r, f)) fail(403, 'Only the person who added it, a manager or an admin can remove this file.'); l.splice(l.indexOf(f), 1); persist(); return { ok: true }; },
    async utilization(today) { const u = need(); const people = st.users.filter(p => p.active && p.role === 'fts' && (u.role === 'admin' || (u.role === 'fts' ? p.id === u.id : PERMS.same(p.district, u.district)))); return { today, rows: utilization(people, Object.values(st.jobs).map(r => ({ ...r, crew: r.crew || [] })), today) }; },
    ...demoOps(() => st, need, persist, names, out, fail, clone),
    ...demoUtilOps(() => st, need, persist, fail),
    ...demoRevOps(() => st, need, fail),
    ...demoAssetOps(),
    ...demoStampOps(() => st, need),
    state: () => ({ online: true, pending: 0, decisions: 0 }), sync() { }, async syncNow() { return { online: true, pending: 0 }; },
    reset() { try { localStorage.removeItem(KEY); sessionStorage.removeItem(SKEY); } catch (e) { } st = null; uid = null; }
  };
})();
const API = MODE === 'server' ? OfflineApi : DemoApi;

/* ----- saving the open workbook ----- */
function touch() {
  if (!J || RO || !META) return;
  dirty.add(J.id); clearTimeout(timer); timer = setTimeout(flush, 1000); status('Saving…');
}
async function flush() {
  if (!J || !META || !dirty.size) return;
  if (writing) { timer = setTimeout(flush, 500); return; }
  writing = true; dirty.clear();
  try {
    const body = { data: J, version: META.version, district: J.gi.district }; if (META.ownerDirty) body.owner_id = META.owner_id; if (META.crewDirty) body.crew = META.crew;
    const r = await API.saveJob(META.id, body); if (!r.pending) { delete META.ownerDirty; delete META.crewDirty; }
    META = { ...META, ...r, version: r.version ?? META.version }; status(r.pending ? (API.state().online ? 'Saved — uploading…' : 'Saved on this device') : 'All changes saved · ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  } catch (e) {
    if (e.status === 401) return signedOut();
    if (e.status === 409) { conflict(); }
    else { dirty.add(J.id); status('Not saved: ' + e.message); timer = setTimeout(flush, 5000); }
  } finally { writing = false; if (dirty.size && !timer) timer = setTimeout(flush, 800); }
}
function conflict() {
  status('Not saved — someone else changed this workbook');
  const dlg = $('#dlg');
  dlg.innerHTML = `<h2 style="margin-top:0">Someone else saved this workbook</h2><p>Another person saved changes after you opened it. Load their version (your unsaved edits are lost), or keep yours and save over theirs.</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-k="reload">Load their version</button><button type="button" class="btn pri" data-k="mine">Keep mine</button></div>`;
  dlg.showModal();
  dlg.onclick = async ev => { const k = ev.target.closest('[data-k]')?.dataset.k; if (!k) return; dlg.close();
    if (k === 'reload') return openJob(META.id, view);
    try { const cur = await API.getJob(META.id); META.version = cur.version; dirty.add(J.id); flush(); } catch (e) { toast(e.message); } };
}
window.addEventListener('beforeunload', e => { if (dirty.size || writing) { flush(); e.preventDefault(); e.returnValue = ''; } });

/* ----- navigation ----- */
function signedOut(msg) { if (API.state && API.state().pending) msg = (msg ? msg + ' ' : '') + 'Work saved on this device uploads after you sign in.'; if (SETTINGS && SETTINGS.company) BRAND = { ...BRAND, name: SETTINGS.company.name, logo: SETTINGS.company.logo || '' }; ME = null; J = null; META = null; SCREEN = 'login'; dirty.clear(); status(''); render(); if (msg) toast(msg); }
async function go(screen) {
  if (SCREEN === 'job' && dirty.size) await flush();
  if (screen === 'dash' || screen === 'team' || screen === 'archive') { try { [JOBS, USERS, UTIL] = await Promise.all([API.listJobs(), API.listUsers(), screen === 'dash' && API.utilization ? API.utilization(today(), UF.month).catch(() => null) : Promise.resolve(UTIL)]); } catch (e) { if (e.status === 401) return signedOut('Your session ended — please sign in again.'); toast(e.message); } }
  if (screen === 'tools' || screen === 'billing') { try { await opsLoad(screen); } catch (e) { if (e.status === 401) return signedOut('Your session ended — please sign in again.'); toast(e.message); return; } }
  SCREEN = screen; if (screen !== 'job') { J = null; META = null; }
  render(); window.scrollTo({ top: 0 });
}
/* ----- refresh button (every page): save, upload, reload the page's data, pick up a new app version ----- */
/* new version downloaded: show a bar with Update now; if nothing is open for editing, switch over by itself */
function updateReady() {
  if ($('#updbar')) return;
  const bar = document.createElement('div'); bar.id = 'updbar'; bar.className = 'updbar'; bar.setAttribute('role', 'status');
  bar.innerHTML = '<span><b>A new version of Field Tool Kit is ready.</b> Your work is saved — update to get the latest changes.</span><button type="button" class="btn sm pri" id="updnow">Update now</button>';
  document.body.prepend(bar);
  $('#updnow').onclick = () => reloadHere();
  if (SCREEN !== 'job' && SCREEN !== 'login' && !document.querySelector('dialog[open]')) setTimeout(() => { if (SCREEN !== 'job' && !document.querySelector('dialog[open]')) reloadHere(); }, 1500);
}
async function reloadHere() {
  const here = { screen: SCREEN, job: SCREEN === 'job' && META ? META.id : null, view: SCREEN === 'job' ? view : null, day: typeof ui !== 'undefined' ? ui.day : 0, y: window.scrollY };
  try { if (SCREEN === 'job' && dirty.size) { clearTimeout(timer); await flush(); } } catch (e) { }
  try { sessionStorage.setItem('ftk-refresh', JSON.stringify(here)); } catch (e) { }
  location.reload();
}
let REFRESHING = false;
async function refreshPage() {
  if (REFRESHING) return; REFRESHING = true;
  const b = $('#refreshbtn'); if (b) { b.disabled = true; b.classList.add('spin'); }
  const here = { screen: SCREEN, job: SCREEN === 'job' && META ? META.id : null, view: SCREEN === 'job' ? view : null, day: typeof ui !== 'undefined' ? ui.day : 0, y: window.scrollY };
  try {
    if (SCREEN === 'job' && dirty.size) { clearTimeout(timer); await flush(); }
    if (MODE === 'server') { try { await API.syncNow(); } catch (e) { } }
    /* a newer version of the app: load it, then come back to this same page */
    if (MODE === 'server' && 'serviceWorker' in navigator && navigator.onLine) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) { await reg.update(); const nw = reg.installing || reg.waiting;
          if (nw) { try { sessionStorage.setItem('ftk-refresh', JSON.stringify(here)); } catch (e) { }
            await new Promise(res => { const t = setTimeout(res, 8000); navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(t); res(); }, { once: true }); if (nw.state === 'activated') { clearTimeout(t); res(); } });
            location.reload(); return; } }
      } catch (e) { }
    }
    await restorePage(here);
    toast(API.state && !API.state().online ? 'Refreshed from this device — no internet right now' : 'Refreshed');
  } catch (e) { if (e.status === 401) return signedOut(); toast('Could not refresh: ' + e.message); }
  finally { REFRESHING = false; const b2 = $('#refreshbtn'); if (b2) { b2.disabled = false; b2.classList.remove('spin'); } }
}
async function restorePage(h) {
  if (!h) return;
  if (h.job) { await openJob(h.job, h.view || 'setup'); if (SCREEN === 'job' && J && J.daily && h.day < J.daily.days.length) { ui.day = h.day; render(); } }
  else if (h.screen && h.screen !== 'login' && h.screen !== 'job') await go(h.screen);
  window.scrollTo({ top: h.y || 0 });
}
async function openJob(id, keepView) {
  try {
    const r = await API.getJob(id);
    J = r.data; J.id = r.id; delete r.data; META = r; RO = !r.can_edit;
    migrateTicket(J.ft); (J.bha || []).forEach(migrateBha);
    if (USERS.length === 0) { try { USERS = await API.listUsers(); } catch (e) { } }
    view = keepView || 'setup'; ui = { day: 0, bha: 0 }; SCREEN = 'job'; dirty.clear();
    status(RO ? 'View only' : 'All changes saved'); render(); window.scrollTo({ top: 0 });
  } catch (e) { if (e.status === 401) return signedOut(); toast(e.message); }
}
function newJob() {
  if (!PERMS.canCreateJob(ME)) return toast('Your account cannot create workbooks.');
  const dlg = $('#dlg'), dists = (SETTINGS.districts || []).map(d => d.name);
  const ftsList = USERS.filter(u => u.id === ME.id || (u.role === 'fts' && (ME.role === 'admin' || ME.role === 'manager' || PERMS.same(u.district, ME.district)))).sort((a, b) => (PERMS.same(a.district, ME.district) ? 0 : 1) - (PERMS.same(b.district, ME.district) ? 0 : 1) || a.name.localeCompare(b.name));
  dlg.innerHTML = `<h2 style="margin-top:0">New workbook</h2>
    ${ME.role !== 'fts' ? `<div class="row" style="margin-bottom:10px"><div class="fld"><label for="nj-owner">Tool hand</label><select id="nj-owner">${ftsList.map(u => `<option value="${u.id}"${u.id === ME.id ? ' selected' : ''}>${H(u.name)} · ${H(roleName(u.role))}${borrowTag(u, ME.district)}</option>`).join('')}</select></div>
      ${ME.role === 'admin' ? `<div class="fld"><label for="nj-dist">District</label><select id="nj-dist">${dists.map(d => `<option${PERMS.same(d, ME.district) ? ' selected' : ''}>${H(d)}</option>`).join('')}</select></div>` : ''}</div>` : ''}
    ${ftsList.length > 1 || ME.role === 'fts' ? `<details class="njcrew"><summary>Add other supervisors (shift work)</summary><div class="crewlist">${USERS.filter(u => ['fts', 'manager'].includes(u.role) && !(ME.role === 'fts' && u.id === ME.id) && (ME.role === 'admin' || PERMS.same(u.district, ME.district) || (ME.role === 'manager' && u.role === 'fts'))).sort((a, b) => (PERMS.same(a.district, ME.district) ? 0 : 1) - (PERMS.same(b.district, ME.district) ? 0 : 1) || a.name.localeCompare(b.name)).map(u => `<label class="crewpick"><input type="checkbox" class="nj-crew" value="${u.id}"> ${H(u.name)}<small>${H(roleName(u.role))}${borrowTag(u, ME.district)}</small></label>`).join('')}</div><p class="small muted" style="margin:6px 0 0">The lead tool hand is left off automatically. You can change this later in job setup.</p></details>` : ''}
    <p class="muted" style="margin:0 0 8px">Job type — switches on its usual forms; change them later in job setup.</p>
    <div class="chips" style="flex-direction:column">${Object.keys(PRESETS).map(p => `<button type="button" class="chip" data-np="${H(p)}" style="min-height:52px">${H(p)}<small>${PRESETS[p].map(k => MODS.find(m => m.k === k).n).join(' · ')}</small></button>`).join('')}</div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Cancel</button></div>`;
  dlg.showModal();
  dlg.onclick = async ev => { const t = ev.target.closest('[data-np],[data-close]'); if (!t) { if (ev.target === dlg) dlg.close(); return; }
    const owner = $('#nj-owner')?.value, district = $('#nj-dist')?.value, crewPick = [...dlg.querySelectorAll('.nj-crew:checked')].map(x => Number(x.value)); dlg.close(); if (!t.dataset.np) return;
    const data = blankJob(t.dataset.np), ow = USERS.find(u => String(u.id) === String(owner)) || ME;
    const dist = ME.role === 'admin' ? (district || ow.district) : ME.district;
    Object.assign(data.gi, { district: dist, daySup: ow.role === 'fts' ? ow.name : '' }); data.ft.taxRate = (SETTINGS.districts.find(d => PERMS.same(d.name, dist)) || {}).taxRate || '';
    try { const ownerN = owner ? Number(owner) : ME.id; const r = await API.createJob({ data, owner_id: ownerN, district: dist, crew: crewPick.filter(id => id !== ownerN) }); await openJob(r.id); $('#f-gi\\.customer')?.focus(); } catch (e) { toast(e.message); } };
}
async function importBackup(file) {
  try { const o = JSON.parse(await file.text()); const data = o.job || o; if (!data.gi || !data.mods) throw 0; delete data.sample;
    const r = await API.createJob({ data, owner_id: ME.id, district: ME.role === 'admin' ? data.gi.district || ME.district : ME.district }); toast('Backup imported as a new workbook'); await openJob(r.id); }
  catch (e) { toast(e && e.message ? e.message : 'That file is not a Field Tool Kit backup'); }
}

/* ----- screens ----- */
const SCR = {};
SCR.login = () => `<div class="login"><div class="loginbox">
  <img class="loginlogo" src="${BRAND.logo || 'icons/yj-logo.png'}" alt="${H(BRAND.name || 'Yellowjacket Oilfield Services')}"><h1>Sign in</h1><p class="muted">${BRAND.name && BRAND.name !== 'Your Company' ? H(BRAND.name) + ' · ' : ''}Field Tool Kit</p>
  <form id="loginform" autocomplete="on"><div class="fld"><label for="lg-u">Username</label><input id="lg-u" name="username" autocomplete="username" autocapitalize="none" required></div>
  <div class="fld" style="margin-top:10px"><label for="lg-p">Password</label><input id="lg-p" name="password" type="password" autocomplete="current-password" required></div>
  <p class="err" id="lg-err" role="alert"></p><button class="btn pri" type="submit" style="width:100%">Sign in</button></form>${MODE === 'server' && !IS_APP ? '<p class="small" style="margin:14px 0 0;text-align:center"><a href="/download.html">Get the app for offline use</a></p>' : ''}
  ${MODE === 'demo' ? `<div class="demo"><b>Demo accounts</b> — every password is <code>demo1234</code>. Data stays in this browser.<div class="demolist">${[['admin', 'Admin'], ['mgr.east', 'Manager · East Texas'], ['disp.east', 'Dispatcher · East Texas'], ['sales.east', 'Sales · East Texas'], ['fts.wells', 'FTS · East Texas'], ['fts.carter', 'FTS · West Texas'], ['mgr.west', 'Manager · West Texas'], ['bill.office', 'Billing']].map(([u, l]) => `<button type="button" class="chip" data-sh="demo-login" data-u="${u}">${u}<small>${l}</small></button>`).join('')}</div><button type="button" class="btn sm ghost" data-sh="demo-reset">Reset demo data</button></div>` : ''}
</div></div>`;

const jobDay = j => j.start_date || String(j.updated_at || '').slice(0, 10);   // archive filters go by the job start date
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function visibleJobs(archive) {
  const q = DF.q.trim().toLowerCase();
  return JOBS.filter(j => !!j.archived === !!archive).filter(j => (!DF.fts || String(j.owner_id) === DF.fts || (j.crew || []).map(String).includes(DF.fts)) && (!DF.district || PERMS.same(j.district, DF.district)) && (!DF.customer || j.customer === DF.customer)
    && (archive ? (!DF.year || jobDay(j).startsWith(DF.year)) && (!DF.month || jobDay(j).slice(5, 7) === DF.month) : (!DF.from || (j.start_date || '') >= DF.from) && (!DF.to || (j.start_date || '') <= DF.to))
    && (!q || [j.customer, j.well, j.ticket, j.owner_name, j.job_type, j.district].join(' ').toLowerCase().includes(q)));
}
function jobsScreen(archive) {
  const list = visibleJobs(archive), pool = JOBS.filter(j => !!j.archived === archive), uniq = (a, f) => [...new Set(a.map(f).filter(Boolean))].sort((x, y) => x.localeCompare(y));
  const total = list.reduce((s, j) => s + (j.amount || 0), 0), month = today().slice(0, 7);
  const fts = [...new Map(JOBS.flatMap(j => [[String(j.owner_id), j.owner_name], ...(j.crew || []).map((id, i) => [String(id), (j.crew_names || [])[i] || ''])]).filter(x => x[1])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const districtLocked = !PERMS.COMPANY_WIDE.includes(ME.role) && ME.role !== 'manager';   // managers see every district's FTS utilization
  const opt = (v, l, cur) => `<option value="${H(v)}"${String(cur) === String(v) ? ' selected' : ''}>${H(l)}</option>`;
  const grp = (arr, f) => { const m = new Map(); arr.forEach(x => { const k = f(x) || '—'; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])); };
  const sumAmt = a => money(a.reduce((s, j) => s + (j.amount || 0), 0));
  const row = j => `<tr><td><button type="button" class="linkbtn" data-sh="open" data-id="${H(j.id)}">${H(j.ticket || 'No ticket #')}</button>${j.needsDecision ? ' <span class="tag warn">Needs a decision</span>' : j.pending ? ' <span class="tag up">Not uploaded yet</span>' : ''}${(j.crew || []).length ? `<div class="small muted">+ ${H((j.crew_names || []).join(', '))}</div>` : ''}<div class="jtags">${ME.role === 'fts' && j.owner_id !== ME.id ? '<span class="tag">On crew</span>' : ''}${statusTag(j.status)}${staleTag(j)}${j.invoice_summary && j.invoice_summary.number ? `<span class="small muted">${H(j.invoice_summary.number)}</span>` : ''}${j.file_count ? `<span class="small muted" title="Attached files">${j.file_count} file${j.file_count > 1 ? 's' : ''}</span>` : ''}</div></td><td>${H(usDate(j.start_date))}</td><td class="hide-sm">${H(j.job_type || '')}</td><td class="n">${j.amount == null ? '' : money(j.amount)}</td>
    <td class="small muted hide-sm">${H(new Date(j.updated_at).toLocaleDateString())} · ${H(j.updated_by_name || '')}</td>
    <td class="acts"><button type="button" class="btn sm" data-sh="open" data-id="${H(j.id)}">${j.can_edit ? 'Open' : 'View'}</button><button type="button" class="btn sm" data-sh="tpdf" data-id="${H(j.id)}" title="Field ticket PDF">Ticket PDF</button>${j.can_archive ? `<button type="button" class="btn sm ghost" data-sh="arch" data-id="${H(j.id)}" data-on="${j.archived ? '' : '1'}">${j.archived ? 'Back to dashboard' : 'Archive'}</button>` : ''}${j.can_delete ? `<button type="button" class="btn sm danger ghost" data-sh="del" data-id="${H(j.id)}" aria-label="Delete workbook ${H(j.ticket || '')}">Delete</button>` : ''}</td></tr>`;
  const tree = grp(list, j => j.district).map(([d, a]) => `<details open class="g g1"><summary><b>${H(d)}</b><span>${a.length} workbook${a.length > 1 ? 's' : ''} · ${sumAmt(a)}</span></summary>
    ${grp(a, j => j.customer).map(([c, b]) => `<details open class="g g2"><summary><b>${H(c)}</b><span>${b.length} · ${sumAmt(b)}</span></summary>
      ${grp(b, j => j.well).map(([w, cc]) => `<details open class="g g3"><summary><b>${H(w)}</b><span>${cc.length}</span></summary>
        ${grp(cc, j => j.owner_name).map(([o, dd]) => `<div class="g4"><div class="g4h">Lead tool hand: <b>${H(o)}</b></div><div class="scroll"><table class="grid dash jobs"><thead><tr><th>Ticket #</th><th>Start</th><th class="hide-sm">Job type</th><th class="n">Amount due</th><th class="hide-sm">Last saved</th><th></th></tr></thead><tbody>${dd.map(row).join('')}</tbody></table></div></div>`).join('')}
      </details>`).join('')}</details>`).join('')}</details>`).join('');
  return `${archive ? '' : alertsPanel() + noticesPanel() + revenuePanel() + utilPanel()}<div class="head"><div><h1>${archive ? 'Archive' : 'Workbooks'}</h1><p>${H(ME.name)} · ${H(roleName(ME.role))}${ME.district && ME.role !== 'admin' ? ' · ' + H(ME.district) + ' district' : ''}${['dispatcher', 'sales'].includes(ME.role) ? ' · view and export' : ''}</p></div>
    <div class="tiles"><div class="tile"><span>Workbooks</span><b>${list.length}</b></div><div class="tile"><span>Started this month</span><b>${list.filter(j => (j.start_date || '').startsWith(month)).length}</b></div><div class="tile"><span>Customers</span><b>${uniq(list, j => j.customer).length}</b></div><div class="tile k"><span>Ticket value</span><b>${money(total)}</b></div></div></div>
  <div class="panel filters">
    ${ME.role === 'fts' ? '' : `<div class="fld"><label for="df-fts">FTS name</label><select id="df-fts" data-df="fts">${opt('', 'All tool hands', DF.fts)}${fts.map(([id, n]) => opt(id, n, DF.fts)).join('')}</select></div>`}
    <div class="fld"><label for="df-district">District</label><select id="df-district" data-df="district"${districtLocked ? ' disabled' : ''}>${districtLocked ? opt(ME.district, ME.district, ME.district) : opt('', 'All districts', DF.district) + uniq([...JOBS, ...(SETTINGS.districts || []).map(d => ({ district: d.name }))], j => j.district).map(d => opt(d, d, DF.district)).join('')}</select>${districtLocked ? '' : '<span class="small muted">Filters workbooks and FTS</span>'}</div>
    ${archive ? (() => { const years = uniq(pool, j => jobDay(j).slice(0, 4)).reverse(), months = DF.year ? uniq(pool.filter(j => jobDay(j).startsWith(DF.year)), j => jobDay(j).slice(5, 7)) : [];
      return `<div class="fld"><label for="df-year">Year</label><select id="df-year" data-df="year">${opt('', 'All years', DF.year)}${years.map(y => opt(y, y, DF.year)).join('')}</select></div>
    <div class="fld"><label for="df-month">Month</label><select id="df-month" data-df="month"${DF.year ? '' : ' disabled title="Pick a year first"'}>${opt('', DF.year ? 'All months' : 'Pick a year first', DF.month)}${months.map(m => opt(m, MONTHS[+m - 1], DF.month)).join('')}</select></div>`; })() : ''}
    <div class="fld"><label for="df-customer">Customer</label><select id="df-customer" data-df="customer">${opt('', 'All customers', DF.customer)}${uniq(pool, j => j.customer).map(c => opt(c, c, DF.customer)).join('')}</select></div>
    ${archive ? '' : `<div class="fld"><label for="df-from">From date</label><input id="df-from" type="date" data-df="from" value="${H(DF.from)}"></div>
    <div class="fld"><label for="df-to">To date</label><input id="df-to" type="date" data-df="to" value="${H(DF.to)}"></div>`}
    <div class="fld grow"><label for="df-q">Search</label><input id="df-q" data-df="q" value="${H(DF.q)}" placeholder="Ticket #, well, customer…" autocomplete="off"></div>
    <button type="button" class="btn sm ghost" data-sh="clearf">Clear filters</button>
  </div>
  <div class="row" style="margin-bottom:14px">${archive ? '<span class="small muted">Workbooks go here once their invoice is finalized' + (PERMS.isBilling(ME) || ['manager', 'admin'].includes(ME.role) ? ', or when a manager, billing or an admin archives one by hand. <b>Back to dashboard</b> brings one back' : '') + '. Open one to view or export it.</span>' : ''}${!archive && PERMS.canCreateJob(ME) ? `<button type="button" class="btn pri" data-sh="new">+ New workbook</button><button type="button" class="btn" data-sh="import">Import a backup</button>` : ''}<span class="small muted">Grouped by district › customer › well › tool hand.</span></div>
  ${list.length ? tree : `<div class="empty">${archive ? 'Nothing archived yet. Workbooks land here once their invoice is finalized.' : JOBS.length ? 'No workbooks match these filters.' : PERMS.canCreateJob(ME) ? 'No workbooks yet — start one with “New workbook”.' : 'No workbooks in your district yet.'}</div>`}`;
}
SCR.dash = () => jobsScreen(false);
SCR.archive = () => jobsScreen(true);
SCR.team = () => {
  const roles = PERMS.manageableRoles(ME), dists = (SETTINGS.districts || []).map(d => d.name), admin = ME.role === 'admin';
  const byD = {}; USERS.filter(u => admin || ME.role === 'billing' || PERMS.same(u.district, ME.district) || u.id === ME.id).forEach(u => (byD[u.district || 'All districts'] = byD[u.district || 'All districts'] || []).push(u));
  return `<div class="head"><div><h1>Team</h1><p>${admin ? 'Every account, district and company setting.' : `Accounts in the ${H(ME.district)} district. You can add and remove ${roles.map(r => roleName(r) + 's').join(' and ')}.`}</p></div></div>
  ${admin && !dists.length ? `<div class="banner"><b>Add a district first</b> (bottom of this page) — every account except admin belongs to one.</div>` : ''}
  ${roles.length ? `<div class="panel"><h3 style="margin-top:0">Add an account</h3><form id="adduser" class="row">
    <div class="fld"><label for="au-name">Full name</label><input id="au-name" required></div>
    <div class="fld"><label for="au-user">Username</label><input id="au-user" required autocapitalize="none" pattern="[A-Za-z0-9._\\-]{3,40}" placeholder="first.last"></div>
    <div class="fld"><label for="au-role">Role</label><select id="au-role">${roles.map(r => `<option value="${r}">${H(PERMS.ROLE_NAMES[r])}</option>`).join('')}</select></div>
    <div class="fld"><label for="au-dist">District</label><select id="au-dist"${admin ? '' : ' disabled'}>${(admin ? dists : [ME.district]).map(d => `<option${PERMS.same(d, ME.district) ? ' selected' : ''}>${H(d)}</option>`).join('')}</select></div>
    <div class="fld"><label for="au-pw">Temporary password</label><input id="au-pw" required minlength="8" value="${H(tempPw())}"></div>
    <button class="btn pri" type="submit">Add account</button></form>
    <p class="small muted" style="margin:6px 0 0">Give the person their username and temporary password; they are asked to choose their own the first time they sign in.</p></div>` : ''}
  ${Object.entries(byD).sort((a, b) => a[0].localeCompare(b[0])).map(([d, us]) => `<h2>${H(d)}</h2><div class="scroll"><table class="grid dash"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th></th></tr></thead><tbody>
    ${us.sort((a, b) => PERMS.ROLES.indexOf(b.role) - PERMS.ROLES.indexOf(a.role) || a.name.localeCompare(b.name)).map(u => `<tr><td><b>${H(u.name)}</b>${u.id === ME.id ? ' <span class="tag">you</span>' : ''}</td><td>${H(u.username)}</td>
      <td>${u.can_manage && roles.length > 1 ? `<select data-sh-role="${u.id}" aria-label="Role for ${H(u.name)}">${roles.map(r => `<option value="${r}"${r === u.role ? ' selected' : ''}>${H(roleName(r))}</option>`).join('')}</select>` : H(roleName(u.role))}</td>
      <td class="acts">${u.can_manage ? `<button type="button" class="btn sm" data-sh="resetpw" data-id="${u.id}">Reset password</button><button type="button" class="btn sm danger ghost" data-sh="deluser" data-id="${u.id}">Remove</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`).join('')}
  ${admin ? settingsPanel() : ''}`;
};
const tempPw = () => { const w = ['Rig', 'Jar', 'Mill', 'Spear', 'Sub', 'Bit', 'Pipe', 'Tong', 'Slip', 'Kelly']; return w[Math.floor(Math.random() * w.length)] + '-' + Math.random().toString(36).slice(2, 6) + '-' + Math.floor(10 + Math.random() * 89); };
function settingsPanel() {
  const d = SETTINGS.districts || [], c = SETTINGS.company || {};
  return `<h2>Company</h2><div class="panel"><div class="row" style="margin-bottom:10px;align-items:flex-end"><div class="fld grow"><label for="co-name">Company name</label><input id="co-name" value="${H(c.name && c.name !== 'Your Company' ? c.name : '')}" placeholder="Shown on tickets, reports and the sign-in page"></div>
    <div class="fld"><span class="small" style="font-weight:600">Logo (PNG or JPEG)</span><div class="row" style="gap:8px;align-items:center">${c.logo ? `<img src="${c.logo}" alt="Current logo" style="height:44px;max-width:200px;object-fit:contain;background:#fff;border:1px solid var(--line);border-radius:6px;padding:3px">` : '<span class="small muted">No logo — the company name prints instead</span>'}
      <button type="button" class="btn sm" data-sh="logo">${c.logo ? 'Replace logo' : 'Upload logo'}</button>${c.logo ? '<button type="button" class="btn sm ghost" data-sh="nologo">Remove</button>' : ''}<input type="file" id="logofile" accept="image/png,image/jpeg" hidden></div></div></div>
    <div class="row"><div class="fld"><label for="co-r1">Remit-to line 1</label><input id="co-r1" value="${H((c.remit || [])[0] || '')}"></div><div class="fld"><label for="co-r2">Remit-to line 2</label><input id="co-r2" value="${H((c.remit || [])[1] || '')}"></div><div class="fld"><label for="co-r3">Remit-to line 3</label><input id="co-r3" value="${H((c.remit || [])[2] || '')}"></div></div>
  <div class="fld" style="margin-top:8px"><label for="co-disc">Ticket note (last page)</label><textarea id="co-disc" rows="2">${H(c.disclaimer || '')}</textarea></div></div>
<h2>Districts</h2><p class="muted" style="margin-top:-4px">The address lines print under the company logo (or name) on that district's tickets. The tax rate fills in on new workbooks.</p>
  <div class="scroll"><table class="grid" id="distgrid"><thead><tr><th>District</th><th>Ticket address line 1</th><th>Line 2</th><th>Line 3</th><th>Line 4</th><th class="n">Tax rate %</th><th></th></tr></thead><tbody>
    ${d.map((x, i) => `<tr data-i="${i}"><td><input data-ds="name" value="${H(x.name)}" aria-label="District name"></td>${[0, 1, 2, 3].map(k => `<td><input data-ds="l${k}" value="${H((x.lines || [])[k] || '')}" aria-label="Address line ${k + 1}"></td>`).join('')}<td><input class="n" data-ds="taxRate" value="${H(x.taxRate || '')}" inputmode="decimal" aria-label="Tax rate"></td><td class="x"><button type="button" class="del" data-sh="deldist" data-i="${i}" aria-label="Remove district">×</button></td></tr>`).join('')}
  </tbody></table></div><button type="button" class="btn sm add" data-sh="adddist">+ Add district</button>
  <button type="button" class="btn pri" data-sh="savesettings">Save company & districts</button>`;
}
SCR.account = () => `<div class="head"><div><h1>My account</h1><p>${H(ME.name)} · ${H(ME.username)} · ${H(roleName(ME.role))}${ME.district ? ' · ' + H(ME.district) : ''}</p></div></div>
  ${ME.must_change ? `<div class="banner"><b>Choose your own password.</b> You signed in with a temporary one.</div>` : ''}
  <form id="pwform" class="panel" style="max-width:520px"><div class="fld"><label for="pw-cur">Current password</label><input id="pw-cur" type="password" autocomplete="current-password" required></div>
  <div class="fld" style="margin-top:8px"><label for="pw-new">New password (8+ characters)</label><input id="pw-new" type="password" autocomplete="new-password" minlength="8" required></div>
  <div class="fld" style="margin-top:8px"><label for="pw-new2">New password again</label><input id="pw-new2" type="password" autocomplete="new-password" minlength="8" required></div>
  <p class="err" id="pw-err" role="alert"></p><button class="btn pri" type="submit">Change password</button></form>${getAppHtml()}`;

function userbar() {
  const el = $('#userbar'); if (MODE === 'server') syncChip(API.state());
  if (!ME) { el.innerHTML = ''; return; }
  const waitN = JOBS.filter(j => j.status === 'submitted' && j.can_approve).length, billN = PERMS.isBilling(ME) ? JOBS.filter(j => j.status === 'billing').length : 0;
  el.innerHTML = `<button type="button" class="btn sm${SCREEN === 'dash' ? ' pri' : ''}" data-sh="go" data-to="dash">Dashboard${waitN ? ` <span class="badge" aria-label="${waitN} waiting for approval">${waitN}</span>` : ''}</button>${alertsBtn()}
    <button type="button" class="btn sm${SCREEN === 'archive' ? ' pri' : ''}" data-sh="go" data-to="archive">Archive</button>
    <button type="button" class="btn sm${SCREEN === 'tools' ? ' pri' : ''}" data-sh="go" data-to="tools">Tools</button>
    ${PERMS.isBilling(ME) ? `<button type="button" class="btn sm${SCREEN === 'billing' ? ' pri' : ''}" data-sh="go" data-to="billing">Billing${billN ? ` <span class="badge" aria-label="${billN} waiting to invoice">${billN}</span>` : ''}</button>` : ''}
    ${PERMS.canSeeTeam(ME) || ME.role === 'admin' ? `<button type="button" class="btn sm${SCREEN === 'team' ? ' pri' : ''}" data-sh="go" data-to="team">Team</button>` : ''}
    <button type="button" class="btn sm ghost${SCREEN === 'account' ? ' pri' : ''}" data-sh="go" data-to="account" title="My account">${H(ME.name)} · ${H(roleName(ME.role))}</button>
    ${INSTALL_EV ? '<button type="button" class="btn sm" data-sh="install">Install app</button>' : ''}
    <button type="button" class="btn sm ghost" data-sh="logout">Sign out</button>`;
}
function brandUI() {
  const c = ME ? (SETTINGS.company || {}) : BRAND, plate = $('#brandplate'), nm = c.name && c.name !== 'Your Company' ? c.name : '';
  plate.hidden = false; plate.innerHTML = `<img src="${c.logo || 'icons/yj-logo.png'}" alt="${H(nm || 'Yellowjacket Oilfield Services')}">`;
  $('#brandsub').textContent = nm || 'Fishing · Drillout · Daily reports · Tickets · Tallies · Safety';
  document.title = 'Yellowjacket Field Tool Kit';
}
function render() {
  brandUI(); userbar(); { const rb = $('#refreshbtn'); if (rb) rb.hidden = !ME || SCREEN === 'login'; }
  const tabs = $('#tabs');
  if (SCREEN === 'job' && J) { tabs.style.display = ''; renderJob(); return; }
  tabs.style.display = 'none'; tabs.innerHTML = '';
  if (SCREEN !== 'login' && !ME) SCREEN = 'login';
  ros.forEach(r => r.disconnect()); ros = [];
  $('#main').classList.remove('ro');
  $('#main').innerHTML = SCR[SCREEN] ? SCR[SCREEN]() : '';
  if (SCREEN === 'login') setTimeout(() => $('#lg-u')?.focus(), 30);
}
const RO_KEEP = new Set(['print', 'pdf', 'xlsx', 'printall', 'pdfall', 'backup', 'nextstep']);
function applyRO() {
  const m = $('#main'); m.classList.toggle('ro', RO);
  if (!RO) return;
  m.querySelectorAll('input,textarea,select').forEach(el => { if (el.id !== 'pscope' && !el.hasAttribute('data-keep')) el.disabled = true; });
  m.querySelectorAll('button').forEach(b => { if (!(RO_KEEP.has(b.dataset.act) || b.dataset.day || b.dataset.bha != null || b.dataset.sh)) b.disabled = true; });
  if (!['submitted', 'approved', 'billing', 'invoiced'].includes(META && META.status)) m.querySelector('.tbar')?.insertAdjacentHTML('afterend', `<div class="banner">View only — you can open and export this workbook, but not change it.</div>`);
}
/* assignment panel at the top of job setup */
function assignPanel() {
  const dists = (SETTINGS.districts || []).map(d => d.name), live = RO && META && META.can_reassign, canReassign = (!RO && (ME.role === 'admin' || ME.role === 'manager')) || live;
  const owners = USERS.filter(u => u.id === ME.id || (u.role === 'fts' && (ME.role === 'admin' || ME.role === 'manager' || PERMS.same(u.district, ME.district)))).sort((a, b) => (PERMS.same(a.district, J.gi.district) ? 0 : 1) - (PERMS.same(b.district, J.gi.district) ? 0 : 1) || a.name.localeCompare(b.name));
  if (META && !owners.some(u => u.id === META.owner_id)) owners.unshift({ id: META.owner_id, name: META.owner_name, role: 'fts' });
  return `<div class="panel row assign"><div class="fld"><label for="as-dist">District</label><select id="as-dist" data-sh-assign="district"${ME.role === 'admin' && !RO ? '' : ' disabled'}>${(dists.some(d => PERMS.same(d, J.gi.district)) ? dists : [J.gi.district, ...dists]).filter(Boolean).map(d => `<option${PERMS.same(d, J.gi.district) ? ' selected' : ''}>${H(d)}</option>`).join('')}</select></div>
    <div class="fld"><label for="as-owner">Lead tool hand</label><select id="as-owner" data-sh-assign="owner"${live ? ' data-keep data-live="1"' : ''}${canReassign ? '' : ' disabled'}>${owners.map(u => `<option value="${u.id}"${u.id === META?.owner_id ? ' selected' : ''}>${H(u.name)}${borrowTag(u, J.gi.district)}</option>`).join('')}</select></div>
    <div class="small muted" style="align-self:center">Last saved ${META ? H(new Date(META.updated_at).toLocaleString()) + ' by ' + H(META.updated_by_name || '—') : ''}</div>
    ${workLine()}${crewBox()}${live ? '<p class="small muted" style="flex-basis:100%;margin:4px 0 0">Changes to the lead and crew here save immediately — the workbook itself stays as it is.</p>' : ''}</div>`;
}

/* ----- workbook status: finalize, approve, send back, reopen ----- */
function jobActions() {
  if (!META) return '';
  let h = '';
  if (!RO) h += `<button type="button" class="btn sm" data-sh="savenow" title="Save now (Ctrl+S). Changes also save automatically.">Save now</button>`;
  if (META.can_finalize) h += `<button type="button" class="btn sm fin" data-sh="finalize">Finalize</button>`;
  if (META.can_approve) h += `<button type="button" class="btn sm ghost" data-sh="sendback" data-id="${H(META.id)}">Send back</button><button type="button" class="btn sm pri" data-sh="approve" data-id="${H(META.id)}">Approve &amp; send to billing</button>`;
  if (META.can_reopen) h += `<button type="button" class="btn sm ghost" data-sh="reopen">Reopen</button>`;
  if (META.can_archive) h += `<button type="button" class="btn sm${META.archived ? '' : ' ghost'}" data-sh="arch" data-id="${H(META.id)}" data-on="${META.archived ? '' : '1'}" title="${META.archived ? 'Put this workbook back on the dashboard' : 'Move this workbook to the archive'}">${META.archived ? 'Back to dashboard' : 'Archive'}</button>`;
  return h ? `<div class="jact">${h}</div>` : '';
}
function statusBanner() {
  if (!META) return '';
  const log = META.status_log || [], last = log[log.length - 1] || {}, when = e => e && e.at ? new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  if (META.status === 'submitted') return `<div class="banner st-b sub"><b>Finalized${META.queued || META.pending ? ' on this device' : ''}</b> ${META.queued || META.pending ? '— it goes to the manager for approval as soon as this device is online.' : `by ${H(last.by_name || '')} ${H(when(last))} — waiting for a manager's approval.`} ${META.can_approve ? 'Review it, then approve or send it back.' : 'It can be changed again only if a manager sends it back.'}</div>`;
  if (META.status === 'returned') return `<div class="banner st-b ret"><b>Sent back by ${H(last.by_name || 'a manager')}</b> ${H(when(last))}: “${H(last.note || '')}” Make the changes, then click Finalize again.</div>`;
  if (META.status === 'billing') { const ap = [...log].reverse().find(e => e.action === 'approve') || last; return `<div class="banner st-b bill"><b>Sent to billing</b> — approved by ${H(ap.by_name || '')} ${H(when(ap))}. ${META.can_invoice ? 'Review the invoice on the Invoice tab, then finalize it or return it to the manager.' : 'Billing is preparing the invoice.'}</div>`; }
  if (META.status === 'invoiced') { const s = META.invoice_summary || {}; return `<div class="banner st-b inv"><b>Invoiced${s.number ? ' — ' + H(s.number) : ''}</b>${s.total != null ? ' · ' + money(s.total) : ''} ${H(when(last))}. Read-only.${META.can_reopen ? ' An admin can reopen it; that voids the invoice number.' : ''}</div>`; }
  if (META.status === 'approved') { const ap = [...log].reverse().find(e => e.action === 'approve') || last; return `<div class="banner st-b arc"><b>Archived</b> — approved by ${H(ap.by_name || '')} ${H(when(ap))}. Open to view, print or export${META.can_reassign ? '; you can change who is assigned, or reopen it to make changes' : ''}.</div>`; }
  return '';
}
async function saveNow() {
  if (!J || RO) return;
  clearTimeout(timer); timer = null; dirty.add(J.id);
  await flush();
  if (MODE !== 'server') return toast('Saved');
  const st = API.state();
  if (!st.online) return toast('Saved on this device. It uploads by itself when you have internet.');
  status('Uploading…');
  const r = await API.syncNow();
  if (r.pending) toast(r.online ? `Saved on this device — ${r.pending} still uploading` : 'Saved on this device. It uploads by itself when you have internet.');
  else { toast('Saved to the server'); status('All changes saved · ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })); }
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's' && SCREEN === 'job') { e.preventDefault(); saveNow(); } });
async function changeStatus(id, action, note) {
  if (META && META.id === id) { clearTimeout(timer); await flush(); }
  const r = await API.setStatus(id, action, note);
  const msg = { finalize: r.queued ? 'Finalized on this device — it goes to the manager when you are back online' : 'Finalized — sent to the manager for approval', approve: 'Approved — sent to billing', return: 'Sent back to the supervisor', reopen: 'Reopened — it is back in progress', return_billing: 'Returned to the manager', invoice: 'Invoice finalized' }[action];
  toast(msg);
  if (SCREEN === 'job' && META && META.id === id) { if (action === 'approve') return go('dash'); return openJob(id, view); }
  return go(SCREEN === 'archive' ? 'archive' : 'dash');
}
function sendBackDialog(id) {
  const j = JOBS.find(x => x.id === id) || (META && META.id === id ? { ticket: J.gi.ticket, customer: J.gi.customer } : {}), dlg = $('#dlg');
  dlg.innerHTML = `<h2 style="margin-top:0">Send back ${H(j.ticket || '')}?</h2><p>It goes back to the supervisor to fix and finalize again. Tell them what needs changing:</p>
    <form id="sbform"><textarea id="sb-note" rows="3" style="width:100%" required placeholder="e.g. Add day 3 costs and the company man's signature"></textarea>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn ghost" data-close>Cancel</button><button type="submit" class="btn pri">Send back</button></div></form>`;
  dlg.showModal(); setTimeout(() => $('#sb-note').focus(), 30);
  dlg.onclick = ev => { if (ev.target.closest('[data-close]')) dlg.close(); };
  $('#sbform').onsubmit = async ev => { ev.preventDefault(); const note = $('#sb-note').value.trim(); if (!note) return; dlg.close(); try { await changeStatus(id, 'return', note); } catch (x) { toast(x.message); } };
}

/* ----- files attached to a workbook ----- */
let FILES = null;
const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B';
function filesView() {
  setTimeout(loadFiles, 0);
  const can = META && META.can_attach;
  return `<div class="head"><div><h1>Files</h1><p>Reports, procedures, photos and anything else for this job. Files are copied onto the crew's devices so they open with no signal, and stay with the workbook in the archive.</p></div></div>
  ${can ? `<div class="panel row fileadd"><input type="file" id="fileinput" multiple hidden data-keep><div class="fld grow"><label for="filenote">Note for the crew (optional)</label><input id="filenote" data-keep placeholder="e.g. Updated fishing procedure — review before the next run"></div><button type="button" class="btn pri" data-sh="fileup">Add files</button><span class="small muted" style="flex-basis:100%">Up to 20 MB each. Adding files needs internet; opening them does not once they're on the device.</span></div>` : ''}
  <div id="filelist" class="muted">Loading files…</div>`;
}
async function loadFiles() {
  const box = $('#filelist'); if (!box || !META) return;
  try { FILES = await API.listFiles(META.id); }
  catch (e) { box.textContent = e.message || 'Could not load the files.'; return; }
  META.file_count = FILES.length; const tab = document.querySelector('[data-view="files"] .cnt'); if (tab) tab.textContent = FILES.length || '';
  if (!FILES.length) { box.innerHTML = `<div class="empty">No files yet.${META.can_attach ? ' Add reports, procedures or photos with “Add files”.' : ''}</div>`; return; }
  box.classList.remove('muted');
  box.innerHTML = `<div class="scroll"><table class="grid dash files"><thead><tr><th>File</th><th class="hide-sm">Note</th><th>Added</th><th class="n">Size</th><th class="hide-sm">On this device</th><th></th></tr></thead><tbody>
    ${FILES.map(f => `<tr><td><button type="button" class="linkbtn" data-sh="fileget" data-id="${f.id}">${H(f.name)}</button>${f.note ? `<div class="small muted show-sm">${H(f.note)}</div>` : ''}</td><td class="hide-sm small">${H(f.note || '')}</td>
      <td class="small">${H(f.uploaded_by_name || '')}<br><span class="muted">${H(new Date(f.created_at).toLocaleDateString())}</span></td><td class="n small">${fmtSize(f.size)}</td>
      <td class="hide-sm small">${f.offline ? '<span class="ok">✓ Yes</span>' : '<span class="muted">After next download</span>'}</td>
      <td class="acts"><button type="button" class="btn sm" data-sh="fileget" data-id="${f.id}">Download</button>${f.can_remove ? `<button type="button" class="btn sm danger ghost" data-sh="filedel" data-id="${f.id}" aria-label="Remove ${H(f.name)}">Remove</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'fileinput') return;
  const files = [...e.target.files], note = ($('#filenote') || {}).value || ''; e.target.value = '';
  for (const f of files) { try { status('Uploading ' + f.name + '…'); await API.uploadFile(META.id, f, note); toast('Added ' + f.name); } catch (x) { toast(f.name + ': ' + x.message); } }
  status(''); if ($('#filenote')) $('#filenote').value = ''; loadFiles();
});

/* ----- home page: approvals, sent-back notices, FTS utilization ----- */
let UTIL = null;
function noticesPanel() {
  const wait = JOBS.filter(j => j.status === 'submitted' && j.can_approve), back = JOBS.filter(j => j.status === 'returned' && (j.owner_id === ME.id || (j.crew || []).includes(ME.id)));
  const mine = JOBS.filter(j => j.status === 'submitted' && !j.can_approve && (j.owner_id === ME.id || (j.crew || []).includes(ME.id)));
  const last = j => (j.status_log || [])[(j.status_log || []).length - 1] || {};
  let h = '';
  if (wait.length) h += `<section class="notice nt-wait" aria-labelledby="nt-wait"><h2 id="nt-wait">Waiting for your approval <span class="count">${wait.length}</span></h2><ul class="nlist">${wait.map(j => `<li><div><b>${H(j.ticket || 'No ticket #')}</b> · ${H(j.customer || '')} · ${H(j.well || '')}<br><span class="small muted">${last(j).action === 'return_billing' ? `<b>Returned by billing</b> (${H(last(j).by_name || '')}): “${H(last(j).note || '')}” · ` : ''}Finalized by ${H(([...(j.status_log || [])].reverse().find(e => e.action === 'finalize') || {}).by_name || j.owner_name)} ${last(j).at ? H(new Date(last(j).at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : ''} · lead ${H(j.owner_name)}${j.amount != null ? ' · ' + money(j.amount) : ''}</span></div>
    <div class="acts"><button type="button" class="btn sm" data-sh="open" data-id="${H(j.id)}">Review</button><button type="button" class="btn sm ghost" data-sh="sendback" data-id="${H(j.id)}">Send back</button><button type="button" class="btn sm pri" data-sh="approve" data-id="${H(j.id)}">Approve &amp; send to billing</button></div></li>`).join('')}</ul></section>`;
  if (back.length) h += `<section class="notice nt-back" aria-labelledby="nt-back"><h2 id="nt-back">Sent back to you <span class="count">${back.length}</span></h2><ul class="nlist">${back.map(j => `<li><div><b>${H(j.ticket || 'No ticket #')}</b> · ${H(j.customer || '')} · ${H(j.well || '')}<br><span class="small">${H(last(j).by_name || 'Manager')}: “${H(last(j).note || '')}”</span></div><div class="acts"><button type="button" class="btn sm pri" data-sh="open" data-id="${H(j.id)}">Open</button></div></li>`).join('')}</ul></section>`;
  if (mine.length) h += `<p class="small muted" style="margin:0 0 14px">${mine.length} of your workbooks ${mine.length === 1 ? 'is' : 'are'} finalized and waiting for a manager's approval.</p>`;
  return h;
}
function utilPanel() { return utilPanel2(); }
function workLine() {
  const w = (META && META.work_summary) || [];
  if (!w.length) return '';
  return `<div class="small worked" style="flex-basis:100%"><b>Days worked on this job:</b> ${w.map(x => `${H(x.name)} ${x.days}`).join(' · ')} <span class="muted">— each day stays with whoever was on the job when it was reported, even if the workbook is reassigned later.</span></div>`;
}

/* crew: other people assigned to this workbook (shift work, relief hands) */
function crewBox() {
  if (!META) return '';
  const crew = META.crew || [], live = RO && META.can_reassign, can = (!RO && META.can_set_crew) || live;
  const pool = USERS.filter(u => ['fts', 'manager'].includes(u.role) && u.id !== META.owner_id && (ME.role === 'admin' || PERMS.same(u.district, J.gi.district) || (ME.role === 'manager' && u.role === 'fts')));
  crew.forEach(id => { if (!pool.some(u => u.id === id)) pool.push({ id, name: (META.crew_names || [])[(META.crew || []).indexOf(id)] || 'Removed account', role: 'fts' }); });
  const names = crew.map(id => (pool.find(u => u.id === id) || {}).name).filter(Boolean);
  return `<div class="crew"><div class="crewhead"><b>Crew on this workbook</b><span class="small muted">${can ? 'Everyone ticked can open, edit and keep it offline — for shift work, relief hands and night supervisors.' : 'Set by the lead supervisor, a manager or an admin.'}</span></div>
    ${can ? (pool.length ? `<div class="crewlist">${pool.sort((x, y) => (PERMS.same(x.district, J.gi.district) ? 0 : 1) - (PERMS.same(y.district, J.gi.district) ? 0 : 1) || x.name.localeCompare(y.name)).map(u => `<label class="crewpick"><input type="checkbox" data-crew="${u.id}"${live ? ' data-keep data-live="1"' : ''}${crew.includes(u.id) ? ' checked' : ''}> ${H(u.name)}<small>${H(roleName(u.role))}${borrowTag(u, J.gi.district)}</small></label>`).join('')}</div>` : '<span class="small muted">No other supervisors in this district yet.</span>')
      : `<div class="small">${names.length ? H(names.join(', ')) : '<span class="muted">Only the lead tool hand.</span>'}</div>`}</div>`;
}

/* ----- shell events ----- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sh]'); if (!b) return;
  const k = b.dataset.sh, id = b.dataset.id;
  if (k === 'go') return go(b.dataset.to);
  if (k === 'logout') { await flush(); const st = API.state ? API.state() : null;
    const out = async () => { try { await API.logout(); } catch (x) { } signedOut(); };
    if (st && (st.pending || st.decisions)) return ask('Sign out with work not uploaded?', `${st.pending} workbook${st.pending === 1 ? '' : 's'} on this device ${st.pending === 1 ? 'has' : 'have'} not reached the server yet${st.online ? '' : ' (no internet right now)'}. ${st.online ? 'Wait a moment for the upload, or sign' : 'Sign'} out anyway — the work stays on this device and uploads the next time you sign in here${st.online ? '' : ', but you need internet to sign back in'}.`, 'Sign out anyway', out);
    return out(); }
  if (k === 'demo-login') { $('#lg-u').value = b.dataset.u; $('#lg-p').value = 'demo1234'; $('#loginform').requestSubmit(); return; }
  if (k === 'demo-reset') return ask('Reset the demo?', 'All demo accounts and workbooks go back to the starting examples.', 'Reset', () => { DemoApi.reset(); toast('Demo data reset'); });
  if (k === 'open') return openJob(id);
  if (k === 'sync') return syncPanel();
  if (k === 'savenow') { b.disabled = true; try { await saveNow(); } finally { b.disabled = false; } return; }
  if (k === 'finalize') { const t = J.gi.ticket || 'this workbook'; let out = 0; try { out = (await API.jobTools(META.id)).tools.filter(x => x.on_job_now).length; } catch (x) { } return ask(`Finalize ${t}?`, `${signoffWarn()}${out ? `${out} tool${out > 1 ? 's are' : ' is'} still checked out to this job — check ${out > 1 ? 'them' : 'it'} in on the Tools tab first if the job is done. ` : ''}It goes to the district manager for approval. Once finalized, the supervisors can no longer change it unless a manager sends it back.${API.state && !API.state().online ? ' You are offline: it is finalized on this device and goes to the manager as soon as you are online.' : ''}`, 'Finalize', async () => { try { await changeStatus(META.id, 'finalize'); } catch (x) { toast(x.message); } }); }
  if (k === 'approve') { const j = JOBS.find(x => x.id === id) || {}; return ask(`Approve ${j.ticket || (J && J.gi.ticket) || 'this workbook'}?`, 'It moves to the archive and goes to billing, where the invoice is prepared. It is read-only from here; a manager or admin can reopen it until it is invoiced.', 'Approve & send to billing', async () => { try { await changeStatus(id, 'approve'); } catch (x) { toast(x.message); } }); }
  if (k === 'sendback') return sendBackDialog(id);
  if (k === 'reopen') return ask('Reopen this workbook?', 'It leaves the archive and goes back to in progress, so the crew can change it and finalize it again.' + (META.status === 'invoiced' ? ` Invoice ${(META.invoice_summary || {}).number || ''} is voided; a new number is given when it is invoiced again.` : META.status === 'billing' ? ' Billing’s draft invoice is kept.' : ''), 'Reopen', async () => { try { await changeStatus(META.id, 'reopen'); } catch (x) { toast(x.message); } });
  if (k === 'fileup') return $('#fileinput')?.click();
  if (k === 'fileget') { const f = (FILES || []).find(x => String(x.id) === id); if (!f) return; try { b.disabled = true; const blob = await API.getFile(META.id, f); await save(f.name, new Uint8Array(await blob.arrayBuffer()), 'Downloaded ' + f.name); } catch (x) { toast(x.message); } finally { b.disabled = false; } return; }
  if (k === 'filedel') { const f = (FILES || []).find(x => String(x.id) === id); if (!f) return; return ask(`Remove ${f.name}?`, 'It is removed from this workbook for everyone.', 'Remove file', async () => { try { await API.deleteFile(META.id, f.id); toast('File removed'); loadFiles(); } catch (x) { toast(x.message); } }); }
  if (k === 'install') { if (INSTALL_EV) { INSTALL_EV.prompt(); await INSTALL_EV.userChoice; INSTALL_EV = null; userbar(); } return; }
  if (k === 'syncnow') { API.sync(); $('#dlg').close(); return; }
  if (k === 'refresh') return refreshPage();
  if (k === 'decide') return decidePanel(id);
  if (k === 'new') return newJob();
  if (k === 'import') return $('#importfile').click();
  if (k === 'arch') { const on = !!b.dataset.on; b.disabled = true;
    try { const r = await API.archiveJob(id, on); toast(on ? 'Moved to the archive' : 'Back on the dashboard');
      if (SCREEN === 'job' && META && META.id === id) { META = { ...META, archived: r.archived, version: r.version, status_log: r.status_log, updated_at: r.updated_at }; render(); } else await go(SCREEN); }
    catch (x) { toast(x.message); b.disabled = false; } return; }
  if (k === 'clearf') { Object.keys(DF).forEach(x => DF[x] = ''); return render(); }
  if (k === 'del') { const j = JOBS.find(x => x.id === id); return ask(`Delete workbook ${j?.ticket || ''}?`, `${j?.customer || ''} · ${j?.well || ''}. It is removed for everyone. Download a backup first if you may need it.`, 'Delete', async () => { try { await API.deleteJob(id); toast('Workbook deleted'); go('dash'); } catch (x) { toast(x.message); } }); }
  if (k === 'tpdf') { try { b.disabled = true; const r = await API.getJob(id); migrateTicket(r.data.ft); const buf = await buildPdf([{ ticket: tkModel(r.data) }], 'Ticket ' + (r.data.gi.ticket || '')); await save(`Ticket ${r.data.gi.ticket || ''} ${jobName(r.data)}.pdf`.replace(/[^\w #.-]+/g, ' ').replace(/\s+/g, ' ').trim(), buf); } catch (x) { toast(x.message || 'Could not build the PDF'); } finally { b.disabled = false; } return; }
  if (k === 'resetpw') { const u = USERS.find(x => String(x.id) === id), pw = tempPw(); return ask(`Reset ${u.name}'s password?`, `Their new temporary password will be ${pw} — write it down and give it to them. They will choose their own when they sign in.`, 'Reset password', async () => { try { await API.resetPassword(id, pw); toast(`Temporary password for ${u.username}: ${pw}`); } catch (x) { toast(x.message); } }); }
  if (k === 'deluser') { const u = USERS.find(x => String(x.id) === id); return ask(`Remove ${u.name}?`, `${u.username} can no longer sign in. Workbooks they wrote stay, showing their name.`, 'Remove account', async () => { try { await API.deleteUser(id); toast('Account removed'); go('team'); } catch (x) { toast(x.message); } }); }
  if (k === 'adddist') { readSettingsForm(); SETTINGS.districts.push({ name: '', lines: [], taxRate: '' }); render(); return; }
  if (k === 'deldist') { readSettingsForm(); SETTINGS.districts.splice(+b.dataset.i, 1); render(); return; }
  if (k === 'logo') return $('#logofile').click();
  if (k === 'nologo') { readSettingsForm(); SETTINGS.company = { ...SETTINGS.company, logo: '', logoW: 0, logoH: 0 }; render(); toast('Logo removed — save to keep the change'); return; }
  if (k === 'savesettings') { readSettingsForm(); try { SETTINGS = await API.saveSettings(SETTINGS); BRAND = { ...BRAND, name: SETTINGS.company.name, logo: SETTINGS.company.logo || '' }; toast('Company and districts saved'); render(); } catch (x) { toast(x.message); } return; }
});
function readSettingsForm() {
  const rows = [...document.querySelectorAll('#distgrid tbody tr')];
  if (rows.length) SETTINGS.districts = rows.map(tr => { const v = k => tr.querySelector(`[data-ds="${k}"]`).value.trim(); return { name: v('name'), lines: [v('l0'), v('l1'), v('l2'), v('l3')].filter(Boolean), taxRate: v('taxRate') }; });
  const r = [1, 2, 3].map(i => $('#co-r' + i)?.value.trim()).filter(Boolean);
  if ($('#co-r1')) SETTINGS.company = { ...SETTINGS.company, name: $('#co-name').value.trim(), remit: r, disclaimer: $('#co-disc').value.trim() };
}
document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault();
  if (f.id === 'loginform') {
    const err = $('#lg-err'); err.textContent = '';
    try { const r = await API.login($('#lg-u').value, $('#lg-p').value); ME = r.user; SETTINGS = r.settings; if (ME.must_change) { SCREEN = 'account'; render(); return; } go(ME.role === 'billing' ? 'billing' : 'dash'); alertsStart(); assetsSync(); }
    catch (x) { err.textContent = x.message; }
  }
  if (f.id === 'pwform') {
    const err = $('#pw-err'); err.textContent = '';
    if ($('#pw-new').value !== $('#pw-new2').value) { err.textContent = 'The new passwords do not match.'; return; }
    try { const r = await API.changePassword($('#pw-cur').value, $('#pw-new').value); ME = r.user; toast('Password changed'); go(ME.role === 'billing' ? 'billing' : 'dash'); alertsStart(); assetsSync(); } catch (x) { err.textContent = x.message; }
  }
  if (f.id === 'adduser') {
    try { const u = await API.addUser({ name: $('#au-name').value, username: $('#au-user').value, role: $('#au-role').value, district: $('#au-dist').value, password: $('#au-pw').value });
      toast(`Added ${u.username} — temporary password ${$('#au-pw').value}`); go('team'); } catch (x) { toast(x.message); }
  }
});
document.addEventListener('input', e => { const k = e.target.dataset.df; if (!k) return; DF[k] = e.target.value; if (k === 'year') DF.month = ''; if (k === 'q') { clearTimeout(DF.t); DF.t = setTimeout(() => { const pos = e.target.selectionStart; render(); const q = $('#df-q'); q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) { } }, 250); } else render(); });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.shRole) { try { await API.updateUser(t.dataset.shRole, { role: t.value }); toast('Role changed'); go('team'); } catch (x) { toast(x.message); go('team'); } return; }
  if (t.dataset.shAssign === 'district') { J.gi.district = t.value; if (!num(J.ft.taxRate)) J.ft.taxRate = (SETTINGS.districts.find(d => PERMS.same(d.name, t.value)) || {}).taxRate || ''; touch(); return; }
  if (t.dataset.live && (t.dataset.shAssign === 'owner' || t.dataset.crew)) {
    let owner = META.owner_id, crew = (META.crew || []).slice();
    if (t.dataset.shAssign === 'owner') { owner = Number(t.value); crew = crew.filter(id => id !== owner); }
    else { const id = Number(t.dataset.crew); crew = crew.filter(x => x !== id); if (t.checked) crew.push(id); }
    try { const r = await API.assignJob(META.id, { owner_id: owner, crew }); META = { ...META, ...r }; delete META.data; toast('Assignment saved'); renderJob(); } catch (x) { toast(x.message); renderJob(); }
    return;
  }
  if (t.dataset.shAssign === 'owner') { META.owner_id = Number(t.value); META.owner_name = t.selectedOptions[0].textContent; META.ownerDirty = true; META.crew = (META.crew || []).filter(id => id !== META.owner_id); touch(); renderJob(); return; }
  if (t.dataset.crew) { const id = Number(t.dataset.crew); META.crew = (META.crew || []).filter(x => x !== id); if (t.checked) META.crew.push(id); META.crew_names = META.crew.map(x => (USERS.find(u => u.id === x) || {}).name || ''); META.crewDirty = true; touch(); return; }
});
/* logo upload: scaled down in the browser to at most 900 x 300 px */
document.addEventListener('change', async e => {
  if (e.target.id !== 'logofile') return; const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!/^image\/(png|jpeg)$/.test(f.type)) return toast('Choose a PNG or JPEG image.');
  try {
    const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, 900 / img.naturalWidth, 300 / img.naturalHeight), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
    let out = '';
    if (f.type === 'image/png') { g.drawImage(img, 0, 0, w, h); out = cv.toDataURL('image/png'); }
    if (!out || out.length > 600000) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h); out = cv.toDataURL('image/jpeg', 0.88); }
    if (out.length > 690000) return toast('That image is too large even after shrinking — try a simpler logo.');
    readSettingsForm(); SETTINGS.company = { ...SETTINGS.company, logo: out, logoW: w, logoH: h }; render(); toast('Logo ready — click “Save company & districts” to keep it');
  } catch (x) { toast('Could not read that image.'); }
});
$('#importfile').addEventListener('change', async e => { const f = e.target.files[0]; if (f) await importBackup(f); e.target.value = ''; });

/* ----- boot ----- */
async function boot() {
  status('');
  try { BRAND = await API.brand(); } catch (e) { }
  try { const r = await API.me(); ME = r.user; SETTINGS = r.settings; if (r.offline) toast('Working offline — changes are saved on this device and upload when you are back online.'); if (ME.must_change && !r.offline) { SCREEN = 'account'; render(); return; } await go(ME.role === 'billing' && !r.offline ? 'billing' : 'dash'); openFromHash(); { let h = null; try { h = JSON.parse(sessionStorage.getItem('ftk-refresh') || 'null'); sessionStorage.removeItem('ftk-refresh'); } catch (e) { } if (h) { await restorePage(h); toast('Updated to the newest version'); } } alertsStart(); assetsSync(); }
  catch (e) { SCREEN = 'login'; render(); }
}
/* ----- installing as an app ----- */
let INSTALL_EV = null;
const IS_APP = matchMedia('(display-mode: standalone)').matches || navigator.standalone || /Electron/.test(navigator.userAgent);
if (MODE === 'server') {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL_EV = e; if (ME) userbar(); });
  addEventListener('appinstalled', () => { INSTALL_EV = null; if (ME) userbar(); toast('Installed — open Field Tool Kit from your desktop or Start menu.'); });
  if ('serviceWorker' in navigator) {
    const hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/sw.js').catch(() => { });
    /* an open window keeps running the version it started with — look for a newer one every few minutes and when the app comes back to the front */
    let lastCheck = 0;
    const checkUpdate = async () => { if (!navigator.onLine || Date.now() - lastCheck < 60000) return; lastCheck = Date.now(); try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch (e) { } };
    setInterval(checkUpdate, 5 * 60000);
    addEventListener('focus', checkUpdate); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadCtl) return; updateReady(); });
  }
}
const getAppHtml = () => MODE !== 'server' || IS_APP ? '' : `<div class="panel" style="max-width:520px;margin-top:16px"><h3 style="margin-top:0">Use it without internet</h3><p class="small" style="margin:0 0 8px">Install the app on this computer, tablet or phone. It then opens with no signal and uploads your work when you're back online.</p><a class="btn sm" href="/download.html">Get the app</a></div>`;

/* ----- upload status chip and decisions ----- */
function syncChip(st) {
  const c = $('#syncchip'); if (!c || MODE !== 'server') return;
  if (!ME) { c.hidden = true; return; }
  c.hidden = false;
  let cls = 'ok', txt = 'All uploaded';
  if (st.decisions) { cls = 'bad'; txt = `${st.decisions} need${st.decisions === 1 ? 's' : ''} a decision`; }
  else if (st.authLost) { cls = 'bad'; txt = 'Sign in to upload'; }
  else if (!st.online) { cls = 'off'; txt = 'Offline' + (st.pending ? ` · ${st.pending} waiting` : ' · saving on this device'); }
  else if (st.pending) { cls = 'up'; txt = st.syncing ? `Uploading ${st.pending}…` : `${st.pending} waiting to upload`; }
  c.className = 'syncchip ' + cls; c.textContent = txt; c.title = st.lastSync ? 'Last upload check ' + st.lastSync.toLocaleTimeString() : '';
  c.setAttribute('aria-label', 'Upload status: ' + txt);
}
async function syncPanel() {
  const st = API.state(), list = await API.pendingList(), dlg = $('#dlg');
  dlg.innerHTML = `<h2 style="margin-top:0">Uploads</h2>
    <p>${st.online ? 'You are online.' : 'You are offline. Everything you enter is saved on this device and uploads by itself once you have internet — at the hotel, at home or at the yard.'}${st.authLost ? ' Your sign-in has expired: sign out and back in to finish uploading.' : ''}</p>
    ${list.length ? `<ul class="plist">${list.map(r => { const s = jobSummary(r.data); return `<li><b>${H(s.ticket || 'No ticket #')}</b> · ${H(s.customer || '')} ${H(s.well || '')}<br><span class="small muted">${r.conflict ? H(r.problem) : r.problem ? 'Not accepted: ' + H(r.problem) : 'Waiting to upload'}</span>${r.conflict ? ` <button type="button" class="btn sm pri" data-sh="decide" data-id="${H(r.id)}">Decide</button>` : ''}</li>`; }).join('')}</ul>` : '<p class="muted">Nothing waiting — every change is on the server.</p>'}
    <div class="row" style="justify-content:flex-end">${st.online ? '<button type="button" class="btn" data-sh="syncnow">Upload now</button>' : ''}<button type="button" class="btn pri" data-close>Close</button></div>`;
  dlg.showModal(); dlg.onclick = ev => { if (ev.target.closest('[data-close]') || ev.target === dlg) dlg.close(); };
}
async function decidePanel(id) {
  const rec = await API.get(id), dlg = $('#dlg'); if (!rec || !rec.conflict) return dlg.close();
  const s = jobSummary(rec.data), c = rec.conflict;
  dlg.innerHTML = c.gone ? `<h2 style="margin-top:0">Workbook ${H(s.ticket || '')} was deleted</h2><p>A manager or admin deleted this workbook on the server while you had changes on this device.</p>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn danger ghost" data-g="discard">Discard my copy</button><button type="button" class="btn pri" data-g="keep">Upload mine as a new workbook</button></div>`
    : `<h2 style="margin-top:0">Ticket ${H(s.ticket || '')} — both of you changed it</h2><p>${H(c.server.updated_by_name || 'Someone')} saved changes on the server while you worked on this device. Sections only one of you changed are already combined. For these, pick which to keep:</p>
      <form id="decideform">${c.sections.map(k => `<fieldset class="pick"><legend>${H(API.sectionName(k))}</legend><label><input type="radio" name="${H(k)}" value="mine" checked> Mine (this device)</label><label><input type="radio" name="${H(k)}" value="theirs"> ${H(c.server.updated_by_name || 'Server')}'s</label></fieldset>`).join('')}
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Later</button><button type="submit" class="btn pri">Keep these and upload</button></div></form>`;
  if (!dlg.open) dlg.showModal();
  dlg.onclick = async ev => { if (ev.target.closest('[data-close]')) return dlg.close(); const g = ev.target.closest('[data-g]'); if (g) { dlg.close(); await API.decide(id, { gone: g.dataset.g }); toast(g.dataset.g === 'discard' ? 'Your copy was discarded' : 'Uploading as a new workbook'); if (SCREEN === 'dash') go('dash'); else if (META && META.id === id) go('dash'); } };
  const f = $('#decideform'); if (f) f.onsubmit = async ev => { ev.preventDefault(); const ch = Object.fromEntries(new FormData(f)); dlg.close(); await API.decide(id, ch); toast('Combined — uploading'); if (META && META.id === id) openJob(id, view); else if (SCREEN === 'dash') go('dash'); };
}
if (MODE === 'server') {
  let dashT = null;
  API.onChange(st => { syncChip(st); if (SCREEN === 'dash' && !st.syncing) { clearTimeout(dashT); dashT = setTimeout(async () => { if (SCREEN !== 'dash' || document.activeElement?.dataset?.df) return; try { JOBS = await API.listJobs(); render(); } catch (e) { } }, 400); } });
  API.hooks.synced = (rec, changed) => {
    if (SCREEN !== 'job' || !META || META.id !== rec.id) return;
    META = { ...META, ...rec.meta, version: rec.baseVersion };
    if (changed && !dirty.size && !editing() && JSON.stringify(J) !== JSON.stringify(rec.data)) { J = rec.data; migrateTicket(J.ft); (J.bha || []).forEach(migrateBha); renderJob(); toast('Updated with changes from the server'); }
  };
  API.hooks.conflict = rec => toast(`Ticket ${rec.data.gi.ticket || ''}: you and someone else changed the same section — open Uploads to decide.`);
}

/* read-only handle for automated checks */
window.YJ = { get me() { return ME; }, get jobs() { return JOBS; }, get screen() { return SCREEN; }, get job() { return J; }, get meta() { return META; }, get ro() { return RO; } };

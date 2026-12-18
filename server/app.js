'use strict';
/* Field Tool Kit — API server. Every permission is checked here (shared/perms.js); the browser only mirrors it. */
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const P = require('../shared/perms.js');
const C = require('../shared/calc.js');
const O = require('../shared/ops.js');

const COOKIE = 'yj_session';
const DESKTOP_URL = process.env.DESKTOP_DOWNLOAD_URL || '';   // e.g. https://github.com/OWNER/REPO/releases/latest
const SESSION_DAYS = 30;        // a device stays signed in this long without use; every request after a day renews it
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL,
     district TEXT NOT NULL DEFAULT '', password_hash TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT true,
     must_change BOOLEAN NOT NULL DEFAULT false, token_version INTEGER NOT NULL DEFAULT 0,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_by INTEGER)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS jobs (
     id TEXT PRIMARY KEY, owner_id INTEGER, district TEXT NOT NULL DEFAULT '', customer TEXT, well TEXT, ticket TEXT,
     start_date TEXT, job_type TEXT, amount NUMERIC, data JSONB NOT NULL, version INTEGER NOT NULL DEFAULT 1,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_by INTEGER, created_by_client INTEGER, crew JSONB NOT NULL DEFAULT '[]')`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS crew JSONB NOT NULL DEFAULT '[]'`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS status_log JSONB NOT NULL DEFAULT '[]'`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS work JSONB NOT NULL DEFAULT '{}'`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS invoice JSONB NOT NULL DEFAULT '{}'`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS last_open_at TIMESTAMPTZ`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS last_open_by INTEGER`,
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS stale_alert_at TIMESTAMPTZ`,
  `CREATE TABLE IF NOT EXISTS notifications (
     id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, job_id TEXT, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(), read_at TIMESTAMPTZ)`,
  `CREATE TABLE IF NOT EXISTS assets (
     serial TEXT PRIMARY KEY, description TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '', book TEXT NOT NULL DEFAULT '',
     category TEXT NOT NULL DEFAULT '', line_item TEXT NOT NULL DEFAULT '', basis TEXT NOT NULL DEFAULT '', rate1 NUMERIC, rate2 NUMERIC, notes TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS push_subs (
     id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, keys JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS tools (
     id SERIAL PRIMARY KEY, serial TEXT NOT NULL, catalog_id TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', district TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'available', job_id TEXT, od TEXT NOT NULL DEFAULT '', id_size TEXT NOT NULL DEFAULT '', conn TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS tool_events (
     id SERIAL PRIMARY KEY, tool_id INTEGER NOT NULL, job_id TEXT, action TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), by_user INTEGER, note TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS fts_status (
     user_id INTEGER PRIMARY KEY, status TEXT NOT NULL, from_day TEXT NOT NULL DEFAULT '', to_day TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', by_user INTEGER, at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS work_adjust (
     user_id INTEGER NOT NULL, day TEXT NOT NULL, worked BOOLEAN NOT NULL, note TEXT NOT NULL DEFAULT '', by_user INTEGER, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, day))`,
  `CREATE TABLE IF NOT EXISTS attachments (
     id SERIAL PRIMARY KEY, job_id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'application/octet-stream', size INTEGER NOT NULL DEFAULT 0,
     data BYTEA NOT NULL, note TEXT NOT NULL DEFAULT '', uploaded_by INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`
];
const FILE_MAX = 20 * 1024 * 1024, JOB_FILES_MAX = 150 * 1024 * 1024;   // per file, per workbook
const YJ_LOGO = (() => { try { return 'data:image/png;base64,' + require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'icons', 'yj-logo.png')).toString('base64'); } catch (e) { return ''; } })();
const DEFAULT_SETTINGS = {
  company: { name: 'Yellowjacket Oilfield Services', short: 'YJOS', logo: YJ_LOGO, logoW: YJ_LOGO ? 640 : 0, logoH: YJ_LOGO ? 224 : 0, remit: [], disclaimer: 'THIS IS NOT AN INVOICE. SIGNATURE COPY ONLY. THIS COPY WILL BE RESUBMITTED WITH INVOICE FOR PAYMENT.' },
  districts: [{ name: 'Main', lines: [], taxRate: '' }]
};
const LOGO_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

async function migrate(pool, log = console) {
  for (const s of SCHEMA) await pool.query(s);
  await pool.query(`UPDATE jobs SET status = 'billing' WHERE status = 'approved'`);   // approval now hands the workbook to billing
  if (!(await pool.query(`SELECT key FROM settings WHERE key = 'm_yj_brand'`)).rows.length) {   // one time: Yellowjacket name and logo, unless an admin already set their own
    const row = (await pool.query(`SELECT value FROM settings WHERE key = 'app'`)).rows[0];
    if (row) { const v = typeof row.value === 'string' ? JSON.parse(row.value) : row.value, c = v.company = v.company || {};
      if (!c.name || c.name === 'Your Company') { c.name = 'Yellowjacket Oilfield Services'; if (!c.short) c.short = 'YJOS'; }
      if (!c.logo && YJ_LOGO) { c.logo = YJ_LOGO; c.logoW = 640; c.logoH = 224; }
      await pool.query(`UPDATE settings SET value = $1 WHERE key = 'app'`, [JSON.stringify(v)]); }
    await pool.query(`INSERT INTO settings (key, value) VALUES ('m_yj_brand', $1)`, [JSON.stringify(true)]);
  }
  if (!(await pool.query(`SELECT key FROM settings WHERE key = 'm_archived'`)).rows.length) {   // one time: invoiced workbooks start in the archive
    await pool.query(`UPDATE jobs SET archived = true WHERE status = 'invoiced'`);
    await pool.query(`INSERT INTO settings (key, value) VALUES ('m_archived', $1)`, [JSON.stringify(true)]);
  }
  /* one time: workbooks saved before days were credited per person get credited to the people on them now */
  const old = (await pool.query(`SELECT id, owner_id, crew, data, work FROM jobs`)).rows.filter(r => !r.work || !Object.keys(typeof r.work === 'string' ? JSON.parse(r.work) : r.work).length);
  for (const r of old) {
    const crew = (Array.isArray(r.crew) ? r.crew : JSON.parse(r.crew || '[]')).map(Number), today = new Date().toISOString().slice(0, 10);
    const w = C.creditWork({}, C.jobDates(r.data, today), [r.owner_id, ...crew]);
    if (Object.keys(w).length) await pool.query(`UPDATE jobs SET work = $1 WHERE id = $2`, [JSON.stringify(w), r.id]);
  }
  const st = await pool.query(`SELECT key FROM settings WHERE key = 'app'`);
  if (!st.rows.length) await pool.query(`INSERT INTO settings (key, value) VALUES ('app', $1)`, [JSON.stringify(DEFAULT_SETTINGS)]);
  const n = await pool.query(`SELECT count(*)::int AS n FROM users`);
  if (!n.rows[0].n) {
    const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    let password = process.env.ADMIN_PASSWORD || '', temp = false;
    if (password.length < 6) { password = crypto.randomBytes(9).toString('base64url'); temp = true; log.warn(`[setup] ADMIN_PASSWORD not set (or under 6 characters). Temporary admin password for "${username}": ${password}  -- sign in and change it.`); }
    await pool.query(`INSERT INTO users (username, name, role, district, password_hash, must_change) VALUES ($1, $2, 'admin', '', $3, $4)`,
      [username, process.env.ADMIN_NAME || 'Admin', await bcrypt.hash(password, 12), temp]);
    log.log(`[setup] created admin account "${username}"`);
  }
}

function createApp(pool, opts = {}) {
  const secret = opts.jwtSecret || process.env.JWT_SECRET;
  if (!secret || secret.length < 24) throw new Error('JWT_SECRET must be set (24+ characters).');
  const prod = opts.production ?? process.env.NODE_ENV === 'production';
  const app = express();
  app.set('trust proxy', 1);                              // Render sits behind a proxy
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'", "'unsafe-inline'"], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'"], workerSrc: ["'self'"], manifestSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'self'"] } },
    crossOriginEmbedderPolicy: false
  }));
  app.use(compression());
  app.use(cookieParser());
  app.use('/api', express.json({ limit: '3mb' }));

  const q = (text, params) => pool.query(text, params);
  const getSettings = async () => (await q(`SELECT value FROM settings WHERE key = 'app'`)).rows[0]?.value || DEFAULT_SETTINGS;
  const publicUser = u => u && ({ id: u.id, username: u.username, name: u.name, role: u.role, district: u.district, must_change: !!u.must_change });
  const err = (res, code, message) => res.status(code).json({ error: message });
  const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  /* CSRF: state-changing API calls must carry our header (a cross-site form or image can't set it) */
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.get('X-YJ') !== '1') return err(res, 403, 'Missing request header.');
    next();
  });

  /* session */
  const setSession = (res, u) => res.cookie(COOKIE, jwt.sign({ uid: u.id, tv: u.token_version }, secret, { expiresIn: SESSION_DAYS + 'd' }),
    { httpOnly: true, sameSite: 'lax', secure: prod, maxAge: SESSION_DAYS * 86400 * 1000, path: '/' });
  app.use('/api', wrap(async (req, res, next) => {
    const tok = req.cookies[COOKIE];
    if (tok) {
      try {
        const p = jwt.verify(tok, secret);
        const u = (await q(`SELECT * FROM users WHERE id = $1 AND active = true`, [p.uid])).rows[0];
        if (u && u.token_version === p.tv) { req.user = u; if (Date.now() / 1000 - p.iat > 86400) setSession(res, u); }
      } catch (e) { /* expired or tampered: treated as signed out */ }
    }
    next();
  }));
  const auth = (req, res, next) => req.user ? next() : err(res, 401, 'Please sign in.');

  /* ---- sign in / out ---- */
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: opts.loginLimit || 10, standardHeaders: 'draft-7', legacyHeaders: false,
    keyGenerator: req => req.ip + '|' + String(req.body?.username || '').toLowerCase(), message: { error: 'Too many sign-in attempts. Wait 15 minutes and try again.' } });
  app.post('/api/login', loginLimiter, wrap(async (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase(), password = String(req.body?.password || '');
    const u = (await q(`SELECT * FROM users WHERE username = $1 AND active = true`, [username])).rows[0];
    const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);   // same timing whether or not the username exists
    if (!u || !ok) return err(res, 401, 'Wrong username or password.');
    setSession(res, u);
    res.json({ user: publicUser(u), settings: await getSettings() });
  }));
  app.post('/api/logout', (req, res) => { res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); });
  /* name and logo for the sign-in page (nothing private) */
  app.get('/api/brand', wrap(async (req, res) => { const c = (await getSettings()).company || {}; res.json({ name: c.name, logo: c.logo || '', logoW: c.logoW || 0, logoH: c.logoH || 0, desktopUrl: DESKTOP_URL }); }));
  app.get('/api/me', auth, wrap(async (req, res) => res.json({ user: publicUser(req.user), settings: await getSettings() })));
  app.post('/api/me/password', auth, wrap(async (req, res) => {
    const cur = String(req.body?.current || ''), next = String(req.body?.next || '');
    if (!(await bcrypt.compare(cur, req.user.password_hash))) return err(res, 400, 'Current password is not right.');
    if (next.length < 8) return err(res, 400, 'New password must be at least 8 characters.');
    const r = await q(`UPDATE users SET password_hash = $1, must_change = false, token_version = token_version + 1 WHERE id = $2 RETURNING *`, [await bcrypt.hash(next, 12), req.user.id]);
    setSession(res, r.rows[0]);
    res.json({ user: publicUser(r.rows[0]) });
  }));

  /* ---- settings: districts, remit-to, tax (admin) ---- */
  app.get('/api/settings', auth, wrap(async (req, res) => res.json(await getSettings())));
  app.put('/api/settings', auth, wrap(async (req, res) => {
    if (!P.canEditSettings(req.user)) return err(res, 403, 'Only an admin can change settings.');
    const b = req.body || {};
    const districts = (Array.isArray(b.districts) ? b.districts : []).map(d => ({ name: String(d.name || '').trim().slice(0, 80), lines: (Array.isArray(d.lines) ? d.lines : []).map(x => String(x).slice(0, 120)).slice(0, 6), taxRate: String(d.taxRate ?? '').slice(0, 10) })).filter(d => d.name);
    const names = new Set(); for (const d of districts) { const k = d.name.toLowerCase(); if (names.has(k)) return err(res, 400, `District "${d.name}" is listed twice.`); names.add(k); }
    const c = b.company || {}, logo = typeof c.logo === 'string' && c.logo.length <= 700000 && LOGO_RE.test(c.logo) ? c.logo : '';
    if (c.logo && !logo) return err(res, 400, 'The logo must be a PNG or JPEG under about 500 KB.');
    const dim = v => Math.max(0, Math.min(4000, Math.round(Number(v) || 0)));
    const company = { name: String(c.name || '').trim().slice(0, 120) || DEFAULT_SETTINGS.company.name, short: String(c.short || '').trim().slice(0, 40), logo, logoW: logo ? dim(c.logoW) : 0, logoH: logo ? dim(c.logoH) : 0,
      remit: (Array.isArray(c.remit) ? c.remit : []).map(x => String(x).slice(0, 120)).slice(0, 6), disclaimer: String(c.disclaimer ?? DEFAULT_SETTINGS.company.disclaimer).slice(0, 600) };
    await q(`UPDATE settings SET value = $1 WHERE key = 'app'`, [JSON.stringify({ company, districts })]);
    res.json({ company, districts });
  }));

  /* ---- accounts ---- */
  const validRole = r => P.ROLES.includes(r);
  app.get('/api/users', auth, wrap(async (req, res) => {
    const rows = (await q(`SELECT * FROM users WHERE active = true ORDER BY district, role, name`)).rows;
    res.json(rows.filter(u => P.canSeeUser(req.user, u)).map(u => ({ ...publicUser(u), can_manage: P.canManageUser(req.user, u) })));
  }));
  app.post('/api/users', auth, wrap(async (req, res) => {
    const b = req.body || {}, role = String(b.role || ''), username = String(b.username || '').trim().toLowerCase(), name = String(b.name || '').trim().slice(0, 80), password = String(b.password || '');
    let district = String(b.district || '').trim();
    if (!validRole(role)) return err(res, 400, 'Pick a role.');
    if (!P.manageableRoles(req.user).includes(role)) return err(res, 403, `Your account cannot add ${P.ROLE_NAMES[role]} accounts.`);
    if (req.user.role !== 'admin') district = req.user.district;                    // non-admins add people to their own district
    if (!P.COMPANY_WIDE.includes(role) && !district) return err(res, 400, 'Pick a district.');
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) return err(res, 400, 'Username: 3-40 characters, letters, numbers, dot, dash or underscore.');
    if (!name) return err(res, 400, 'Enter the person\'s name.');
    if (password.length < 8) return err(res, 400, 'Temporary password must be at least 8 characters.');
    const exists = await q(`SELECT 1 FROM users WHERE username = $1`, [username]);
    if (exists.rows.length) return err(res, 409, 'That username is taken.');
    const r = await q(`INSERT INTO users (username, name, role, district, password_hash, must_change, created_by) VALUES ($1, $2, $3, $4, $5, true, $6) RETURNING *`,
      [username, name, role, role === 'admin' ? district : district, await bcrypt.hash(password, 12), req.user.id]);
    res.status(201).json({ ...publicUser(r.rows[0]), can_manage: true });
  }));
  const loadTarget = async (req, res) => {
    const t = (await q(`SELECT * FROM users WHERE id = $1 AND active = true`, [Number(req.params.id) || 0])).rows[0];
    if (!t || !P.canManageUser(req.user, t)) { err(res, t ? 403 : 404, t ? 'You cannot change that account.' : 'Account not found.'); return null; }
    return t;
  };
  app.patch('/api/users/:id', auth, wrap(async (req, res) => {
    const t = await loadTarget(req, res); if (!t) return;
    const b = req.body || {}, name = b.name != null ? String(b.name).trim().slice(0, 80) : t.name;
    const role = b.role != null ? String(b.role) : t.role, district = req.user.role === 'admin' && b.district != null ? String(b.district).trim() : t.district;
    if (!validRole(role) || !P.manageableRoles(req.user).includes(role)) return err(res, 403, 'You cannot give that role.');
    const r = await q(`UPDATE users SET name = $1, role = $2, district = $3, token_version = token_version + 1 WHERE id = $4 RETURNING *`, [name || t.name, role, district, t.id]);
    res.json({ ...publicUser(r.rows[0]), can_manage: true });
  }));
  app.post('/api/users/:id/password', auth, wrap(async (req, res) => {
    const t = await loadTarget(req, res); if (!t) return;
    const pw = String(req.body?.password || ''); if (pw.length < 8) return err(res, 400, 'Temporary password must be at least 8 characters.');
    await q(`UPDATE users SET password_hash = $1, must_change = true, token_version = token_version + 1 WHERE id = $2`, [await bcrypt.hash(pw, 12), t.id]);
    res.json({ ok: true });
  }));
  app.delete('/api/users/:id', auth, wrap(async (req, res) => {
    const t = await loadTarget(req, res); if (!t) return;
    /* kept as inactive so their workbooks still show who wrote them; the username is freed */
    await q(`UPDATE users SET active = false, token_version = token_version + 1, username = $1 WHERE id = $2`, [`${t.username}#removed-${t.id}`, t.id]);
    res.json({ ok: true });
  }));

  /* ---- workbooks ---- */
  const nameOf = async () => { const r = await q(`SELECT id, name, active FROM users`); return Object.fromEntries(r.rows.map(u => [u.id, u.active ? u.name : u.name + ' (removed)'])); };
  const crewOf = row => (Array.isArray(row.crew) ? row.crew : (typeof row.crew === 'string' ? JSON.parse(row.crew || '[]') : [])).map(Number);
  const objCol = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : (typeof v === 'string' ? JSON.parse(v || '{}') : {});
  const workDay = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };   // a day of slack for time zones
  const credit = (prev, data, ownerId, crew) => C.creditWork(objCol(prev), C.jobDates(data, workDay()), [ownerId, ...crew]);
  const workSummary = (row, names) => { const n = {}; Object.values(objCol(row.work)).forEach(ids => ids.forEach(id => { n[id] = (n[id] || 0) + 1; })); return Object.entries(n).map(([id, days]) => ({ id: Number(id), name: names[id] || 'Removed account', days })).sort((a, b) => b.days - a.days); };
  const invSummary = row => { const inv = objCol(row.invoice); if (!inv.lines) return null; const t = O.invoiceTotals(inv); return { number: inv.number || '', total: t.total, sync: (inv.sync && inv.sync.status) || 'draft', date: inv.date || '' }; };
  const jsonCol = v => Array.isArray(v) ? v : (typeof v === 'string' ? JSON.parse(v || '[]') : (v || []));
  const jobOut = (row, u, names, files) => ({ work_summary: row.work !== undefined ? workSummary(row, names) : undefined, status: row.status || 'active', status_log: jsonCol(row.status_log).map(e => ({ ...e, by_name: names[e.by] || '' })), file_count: files ? (files[row.id] || 0) : undefined,
    can_finalize: P.canFinalize(u, row), can_approve: P.canApprove(u, row), can_invoice: P.canInvoice(u, row), can_move_tools: P.canMoveTools(u, row), invoice_summary: invSummary(row), can_reopen: P.canReopen(u, row), can_reassign: P.canReassign(u, row), can_attach: P.canAttach(u, row), id: row.id, owner_id: row.owner_id, owner_name: names[row.owner_id] || 'Unassigned', crew: crewOf(row), crew_names: crewOf(row).map(id => names[id] || 'Removed account'), can_set_crew: P.canSetCrew(u, { ...row, crew: crewOf(row) }), district: row.district, customer: row.customer, well: row.well, ticket: row.ticket,
    start_date: row.start_date, job_type: row.job_type, amount: row.amount == null ? null : Number(row.amount), version: row.version, updated_at: row.updated_at, updated_by_name: names[row.updated_by] || '',
    can_edit: P.canEditJob(u, row), can_dispatch: P.canEditDispatch(u, row), can_delete: P.canDeleteJob(u, row), archived: !!row.archived, can_archive: P.canArchive(u, row), last_open_at: row.last_open_at || row.created_at || null });
  const summaryCols = (data, district) => { const s = C.jobSummary(data); return [s.customer, s.well, s.ticket, s.start, s.jobType, s.amount, district]; };

  app.get('/api/jobs', auth, wrap(async (req, res) => {
    const rows = (await q(`SELECT id, owner_id, district, customer, well, ticket, start_date, job_type, amount, version, updated_at, updated_by, crew, status, status_log, invoice, archived, last_open_at, created_at FROM jobs ORDER BY updated_at DESC`)).rows.map(r => ({ ...r, crew: crewOf(r) })).filter(r => P.canViewJob(req.user, r));
    const names = await nameOf();
    const files = Object.fromEntries((await q(`SELECT job_id, COUNT(*) AS n FROM attachments GROUP BY job_id`)).rows.map(x => [x.job_id, Number(x.n)]));
    res.json(rows.map(r => jobOut(r, req.user, names, files)));
  }));
  app.get('/api/jobs/:id', auth, wrap(async (req, res) => {
    const r0 = (await q(`SELECT * FROM jobs WHERE id = $1`, [req.params.id])).rows[0], r = r0 && { ...r0, crew: crewOf(r0) };
    if (!r || !P.canViewJob(req.user, r)) return err(res, 404, 'Workbook not found.');
    if (P.onCrew(req.user, r)) await touchOpen(r.id, req.user.id);
    res.json(await fullOut(r, req.user));
  }));
  const resolveOwnerDistrict = async (req, body, current) => {
    const u = req.user;
    let ownerId = body.owner_id != null ? Number(body.owner_id) : (current ? current.owner_id : u.id);
    if (u.role === 'fts') ownerId = current ? current.owner_id : u.id;           // a supervisor never changes the lead (and never takes it over by saving)
    const owner = ownerId ? (await q(`SELECT * FROM users WHERE id = $1 AND active = true`, [ownerId])).rows[0] : null;
    if (ownerId && !owner && !(current && current.owner_id === ownerId)) return { error: 'That tool hand was not found.' };
    let district = u.role === 'admin' ? String(body.district ?? current?.district ?? owner?.district ?? '').trim() : (current && u.role === 'fts' ? current.district : u.district);
    if (!(current && current.owner_id === ownerId && P.same(current.district, district)) && !P.canAssign(u, owner || { id: ownerId, district }, district)) return { error: 'You cannot assign the workbook to that tool hand or district.' };
    /* crew: other people assigned to the workbook */
    const was = current ? crewOf(current) : [];
    let crew = was;
    if (Array.isArray(body.crew)) {
      const want = [...new Set(body.crew.map(Number).filter(n => Number.isInteger(n) && n > 0 && n !== ownerId))].slice(0, 30);
      const changed = want.length !== was.length || want.some(id => !was.includes(id));
      if (changed) {
        if (!P.canSetCrew(u, current ? { ...current, crew: was } : { owner_id: ownerId, district, crew: [] })) return { error: 'You cannot change who is assigned to this workbook.' };
        const added = want.filter(id => !was.includes(id));
        if (added.length) {
          const rows = (await q(`SELECT * FROM users WHERE active = true`)).rows;
          for (const id of added) { const m = rows.find(x => x.id === id); if (!P.canBeOnCrew(u, m, district)) return { error: 'Only supervisors and managers in this district can be assigned to the workbook.' }; }
        }
      }
      crew = want;
    } else crew = was.filter(id => id !== ownerId);
    return { ownerId, district, crew };
  };
  app.post('/api/jobs', auth, wrap(async (req, res) => {
    if (!P.canCreateJob(req.user)) return err(res, 403, 'Your account cannot create workbooks.');
    const data = req.body?.data; if (!data || typeof data !== 'object' || !data.gi) return err(res, 400, 'Missing workbook data.');
    const a = await resolveOwnerDistrict(req, req.body, null); if (a.error) return err(res, 403, a.error);
    const id = /^[a-z0-9]{6,40}$/i.test(String(data.id || '')) ? String(data.id) : 'j' + crypto.randomBytes(8).toString('hex');
    /* a workbook started offline is sent with its own id; if the upload already went through once, answer with what is stored */
    const dup = (await q(`SELECT * FROM jobs WHERE id = $1`, [id])).rows[0];
    if (dup) {
      if (P.canViewJob(req.user, dup) && dup.created_by_client === req.user.id) { const names = await nameOf([dup.owner_id, dup.updated_by]); return res.status(200).json({ ...jobOut(dup, req.user, names), data: dup.data, existed: true }); }
      return err(res, 409, 'That workbook id is already used.');
    }
    data.id = id; data.gi.district = a.district;
    if (JSON.stringify(data).length > 2.5e6) return err(res, 413, 'Workbook is too large.');
    const s = summaryCols(data, a.district);
    const r = await q(`INSERT INTO jobs (id, owner_id, district, customer, well, ticket, start_date, job_type, amount, data, updated_by, created_by_client, crew, work) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13) RETURNING *`,
      [id, a.ownerId, a.district, s[0], s[1], s[2], s[3], s[4], s[5], JSON.stringify(data), req.user.id, JSON.stringify(a.crew), JSON.stringify(credit({}, data, a.ownerId, a.crew))]);
    const names = await nameOf([a.ownerId, req.user.id]);
    res.status(201).json(jobOut(r.rows[0], req.user, names));
  }));
  /* the lead or crew opened or saved it: used for the "no activity in 24 hours" alert */
  const touchOpen = (id, uid) => q(`UPDATE jobs SET last_open_at = now(), last_open_by = $2 WHERE id = $1`, [id, uid]);
  app.put('/api/jobs/:id', auth, wrap(async (req, res) => {
    const cur0 = (await q(`SELECT * FROM jobs WHERE id = $1`, [req.params.id])).rows[0], cur = cur0 && { ...cur0, crew: crewOf(cur0) };
    if (!cur || !P.canViewJob(req.user, cur)) return err(res, 404, 'Workbook not found.');
    const dispatchSave = !P.canEditJob(req.user, cur) && P.canEditDispatch(req.user, cur);
    if (!P.canEditJob(req.user, cur) && !dispatchSave) return err(res, 403, cur.status === 'approved' ? 'This workbook is archived. A manager can reopen it.' : cur.status === 'submitted' ? 'This workbook is finalized and waiting for approval. A manager can send it back for changes.' : 'You can view and print this workbook but not change it.');
    let data = req.body?.data; if (!data || typeof data !== 'object' || !data.gi) return err(res, 400, 'Missing workbook data.');
    if (dispatchSave) {
      const crewNow = JSON.stringify([...crewOf(cur)].sort()), crewNew = Array.isArray(req.body.crew) ? JSON.stringify(req.body.crew.map(Number).sort()) : crewNow;
      if (crewNew !== crewNow || (req.body.owner_id != null && Number(req.body.owner_id) !== Number(cur.owner_id))) return err(res, 403, 'A dispatcher can fill in the dispatch log but cannot change the crew or the lead tool hand.');
      data = C.dispatchOnly(objCol(cur.data), data);   /* a dispatcher changes the dispatch log and its header only */
    }
    const conflict = async row => { const names = await nameOf([row.owner_id, row.updated_by]); return res.status(409).json({ error: 'Someone else saved this workbook since you opened it.', version: row.version, current: { ...jobOut(row, req.user, names), data: row.data } }); };
    if (Number(req.body.version) !== cur.version) return conflict(cur);
    const a = dispatchSave ? { ownerId: cur.owner_id, district: cur.district, crew: crewOf(cur) } : await resolveOwnerDistrict(req, req.body, cur); if (a.error) return err(res, 403, a.error);
    data.id = cur.id; data.gi.district = a.district;
    if (JSON.stringify(data).length > 2.5e6) return err(res, 413, 'Workbook is too large.');
    const s = summaryCols(data, a.district);
    const r = await q(`UPDATE jobs SET owner_id = $1, district = $2, customer = $3, well = $4, ticket = $5, start_date = $6, job_type = $7, amount = $8, data = $9, version = version + 1, updated_at = now(), updated_by = $10, crew = $13, work = $14
      WHERE id = $11 AND version = $12 RETURNING *`, [a.ownerId, a.district, s[0], s[1], s[2], s[3], s[4], s[5], JSON.stringify(data), req.user.id, cur.id, cur.version, JSON.stringify(a.crew), JSON.stringify(credit(C.moveWorkDates(objCol(cur.work), objCol(cur.data), data), data, cur.owner_id, cur.crew))]);
    if (!r.rows.length) return conflict((await q(`SELECT * FROM jobs WHERE id = $1`, [cur.id])).rows[0]);
    if (P.onCrew(req.user, { ...r.rows[0], crew: crewOf(r.rows[0]) })) await touchOpen(cur.id, req.user.id);
    const names = await nameOf([a.ownerId, req.user.id]);
    res.json(jobOut(r.rows[0], req.user, names));
  }));
  app.delete('/api/jobs/:id', auth, wrap(async (req, res) => {
    const cur0 = (await q(`SELECT * FROM jobs WHERE id = $1`, [req.params.id])).rows[0], cur = cur0 && { ...cur0, crew: crewOf(cur0) };
    if (!cur || !P.canViewJob(req.user, cur)) return err(res, 404, 'Workbook not found.');
    if (!P.canDeleteJob(req.user, cur)) return err(res, 403, 'Only a manager or admin can delete workbooks.');
    if ((await q(`SELECT 1 FROM tools WHERE job_id = $1`, [cur.id])).rows.length) return err(res, 400, 'Tools are still checked out to this workbook. Check them in first.');
    await q(`DELETE FROM jobs WHERE id = $1`, [cur.id]); await q(`DELETE FROM attachments WHERE job_id = $1`, [cur.id]);
    res.json({ ok: true });
  }));
  const loadJob = async (req, res) => {
    const r0 = (await q(`SELECT * FROM jobs WHERE id = $1`, [req.params.id])).rows[0], r = r0 && { ...r0, crew: crewOf(r0) };
    if (!r || !P.canViewJob(req.user, r)) { err(res, 404, 'Workbook not found.'); return null; }
    return r;
  };
  const fileCount = async id => Number((await q(`SELECT COUNT(*) AS n FROM attachments WHERE job_id = $1`, [id])).rows[0].n);
  const fullOut = async (row, u) => ({ ...jobOut(row, u, await nameOf(), { [row.id]: await fileCount(row.id) }), data: row.data });

  /* finalize → approve (archive) / send back → reopen */
  app.post('/api/jobs/:id/status', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    const action = String(req.body.action || ''), note = String(req.body.note || '').trim().slice(0, 1000);
    const rules = { finalize: ['canFinalize', 'submitted', 'This workbook cannot be finalized right now.'], approve: ['canApprove', 'billing', 'Only a manager of this district or an admin can approve it, and only after it is finalized.'],
      return: ['canApprove', 'returned', 'Only a manager of this district or an admin can send it back, and only after it is finalized.'], reopen: ['canReopen', 'active', 'Only a manager of this district or an admin can reopen an archived workbook (and only an admin once it is invoiced).'],
      return_billing: ['canInvoice', 'submitted', 'Only billing can return a workbook to the manager, and only before it is invoiced.'], invoice: ['canInvoice', 'invoiced', 'Only billing can finalize the invoice, and only once a manager has approved the workbook.'] };
    const rule = rules[action]; if (!rule) return err(res, 400, 'Unknown action.');
    if (!P[rule[0]](req.user, cur)) return err(res, 403, rule[2]);
    if ((action === 'return' || action === 'return_billing') && !note) return err(res, 400, 'Say what needs fixing so it can be corrected.');
    let invoice = objCol(cur.invoice);
    if (action === 'approve' && !invoice.lines) invoice = O.draftInvoice(cur.data, await getPriceBook(), today());                 // billing starts from the approved ticket
    if (action === 'invoice') {
      if (!invoice.lines) invoice = O.draftInvoice(cur.data, await getPriceBook(), today());
      if (!invoice.lines.length) return err(res, 400, 'The invoice has no lines.');
      if (!invoice.number) invoice.number = await nextInvoiceNumber();
      invoice = { ...invoice, finalized_at: new Date().toISOString(), finalized_by: req.user.id, sync: { status: 'ready' } };
    }
    if (action === 'reopen' && cur.status === 'invoiced') invoice = { ...invoice, number: '', finalized_at: null, finalized_by: null, sync: { status: 'void', voided: invoice.number, at: new Date().toISOString() } };
    const log = [...jsonCol(cur.status_log), { action, status: rule[1], by: req.user.id, at: new Date().toISOString(), note: action === 'invoice' ? `Invoice ${invoice.number}` : note }].slice(-50);
    const archived = action === 'invoice' ? true : action === 'reopen' ? false : !!cur.archived;   // billed → archive; reopened → back on the dashboard
    const r = await q(`UPDATE jobs SET archived = ${archived ? 'true' : 'false'}, status = $1, status_log = $2, invoice = $5, version = version + 1, updated_at = now(), updated_by = $3 WHERE id = $4 RETURNING *`, [rule[1], JSON.stringify(log), req.user.id, cur.id, JSON.stringify(invoice)]);
    res.json(await fullOut({ ...r.rows[0], crew: crewOf(r.rows[0]) }, req.user));
  }));
  /* managers, billing and admins: move a workbook into the archive, or back to the dashboard */
  app.post('/api/jobs/:id/archive', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    if (!P.canArchive(req.user, cur)) return err(res, 403, 'Only a manager of this district, billing or an admin can archive workbooks.');
    const on = !!req.body.archived;
    const log = [...jsonCol(cur.status_log), { action: on ? 'archive' : 'unarchive', status: cur.status || 'active', by: req.user.id, at: new Date().toISOString(), note: '' }].slice(-50);
    const r = await q(`UPDATE jobs SET archived = ${on ? 'true' : 'false'}, status_log = $1, updated_at = now(), updated_by = $2 WHERE id = $3 RETURNING *`, [JSON.stringify(log), req.user.id, cur.id]);
    res.json(await fullOut({ ...r.rows[0], crew: crewOf(r.rows[0]) }, req.user));
  }));
  /* managers and admins: change the lead and crew at any time, including archived workbooks */
  app.patch('/api/jobs/:id/assign', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    if (!P.canReassign(req.user, cur)) return err(res, 403, 'Only a manager of this district or an admin can reassign this workbook.');
    const a = await resolveOwnerDistrict(req, { owner_id: req.body.owner_id ?? cur.owner_id, crew: Array.isArray(req.body.crew) ? req.body.crew : cur.crew, district: req.body.district }, cur);
    if (a.error) return err(res, 403, a.error);
    const data = { ...cur.data, gi: { ...(cur.data.gi || {}), district: a.district } };
    const r = await q(`UPDATE jobs SET owner_id = $1, crew = $2, district = $3, data = $4, version = version + 1, updated_at = now(), updated_by = $5 WHERE id = $6 RETURNING *`, [a.ownerId, JSON.stringify(a.crew), a.district, JSON.stringify(data), req.user.id, cur.id]);
    res.json(await fullOut({ ...r.rows[0], crew: crewOf(r.rows[0]) }, req.user));
  }));

  /* attachments: reports, procedures and photos kept with the workbook */
  const fileOut = (f, u, job, names) => ({ id: f.id, name: f.name, type: f.type, size: f.size, note: f.note, uploaded_by: f.uploaded_by, uploaded_by_name: names[f.uploaded_by] || '', created_at: f.created_at, can_remove: P.canRemoveFile(u, job, f) });
  app.get('/api/jobs/:id/files', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    const names = await nameOf();
    res.json((await q(`SELECT id, job_id, name, type, size, note, uploaded_by, created_at FROM attachments WHERE job_id = $1 ORDER BY created_at DESC, id DESC`, [cur.id])).rows.map(f => fileOut(f, req.user, cur, names)));
  }));
  app.post('/api/jobs/:id/files', auth, express.raw({ type: () => true, limit: FILE_MAX }), wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    if (!P.canAttach(req.user, cur)) return err(res, 403, 'You cannot add files to this workbook.');
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!body.length) return err(res, 400, 'The file is empty.');
    let name = ''; try { name = decodeURIComponent(String(req.get('X-Filename') || '')); } catch (e) { }
    name = name.replace(/[\\/\x00-\x1f]/g, '_').trim().slice(0, 180) || 'file';
    const type = String(req.get('X-File-Type') || 'application/octet-stream').replace(/[^\w.+\/-]/g, '').slice(0, 120) || 'application/octet-stream';
    let note = ''; try { note = decodeURIComponent(String(req.get('X-Note') || '')).slice(0, 300); } catch (e) { }
    const used = Number((await q(`SELECT COALESCE(SUM(size), 0) AS n FROM attachments WHERE job_id = $1`, [cur.id])).rows[0].n);
    if (used + body.length > JOB_FILES_MAX) return err(res, 413, 'This workbook already holds 150 MB of files. Remove some first.');
    const r = await q(`INSERT INTO attachments (job_id, name, type, size, data, note, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, job_id, name, type, size, note, uploaded_by, created_at`, [cur.id, name, type, body.length, body, note, req.user.id]);
    await q(`UPDATE jobs SET updated_at = now() WHERE id = $1`, [cur.id]);
    res.status(201).json(fileOut(r.rows[0], req.user, cur, await nameOf()));
  }));
  app.get('/api/jobs/:id/files/:fid', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    const f = (await q(`SELECT * FROM attachments WHERE id = $1 AND job_id = $2`, [Number(req.params.fid) || 0, cur.id])).rows[0];
    if (!f) return err(res, 404, 'File not found.');
    res.setHeader('Content-Type', /^(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain)$/.test(f.type) ? f.type : 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'private, no-store');
    res.send(Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data));
  }));
  app.delete('/api/jobs/:id/files/:fid', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    const f = (await q(`SELECT id, uploaded_by FROM attachments WHERE id = $1 AND job_id = $2`, [Number(req.params.fid) || 0, cur.id])).rows[0];
    if (!f) return err(res, 404, 'File not found.');
    if (!P.canRemoveFile(req.user, cur, f)) return err(res, 403, 'Only the person who added it, a manager or an admin can remove this file.');
    await q(`DELETE FROM attachments WHERE id = $1`, [f.id]);
    res.json({ ok: true });
  }));

  /* ---------- billing: price book, invoices, export ---------- */
  const today = () => new Date().toISOString().slice(0, 10);
  const PB_DEFAULT = { items: [], defaultAccount: '', terms: 'Net 30', prefix: 'INV-', nextInvoice: 10001, accounting: { package: '' } };
  const getPriceBook = async () => { const r = (await q(`SELECT value FROM settings WHERE key = 'pricebook'`)).rows[0]; return { ...PB_DEFAULT, ...(r ? objCol(r.value) : {}) }; };
  const savePriceBook = async pb => { const ex = (await q(`SELECT 1 FROM settings WHERE key = 'pricebook'`)).rows.length; await q(ex ? `UPDATE settings SET value = $1 WHERE key = 'pricebook'` : `INSERT INTO settings (key, value) VALUES ('pricebook', $1)`, [JSON.stringify(pb)]); };
  const nextInvoiceNumber = async () => { const pb = await getPriceBook(), n = Number(pb.nextInvoice) || 10001; await savePriceBook({ ...pb, nextInvoice: n + 1 }); return (pb.prefix ?? 'INV-') + n; };
  app.get('/api/pricebook', auth, wrap(async (req, res) => res.json(await getPriceBook())));
  app.put('/api/pricebook', auth, wrap(async (req, res) => {
    if (!P.canEditPriceBook(req.user)) return err(res, 403, 'Only billing or an admin can change the price book.');
    const b = req.body || {}, s = (v, n) => String(v ?? '').trim().slice(0, n), m = v => v === '' || v == null ? '' : Math.round(Number(v) * 100) / 100;
    const seen = new Set(), items = [];
    for (const i of (Array.isArray(b.items) ? b.items : []).slice(0, 2000)) {
      const code = s(i.code, 60); if (!code) continue; const k = code.toLowerCase(); if (seen.has(k)) return err(res, 400, `Item ${code} is listed twice.`); seen.add(k);
      items.push({ code, description: s(i.description, 200), type: O.PB_TYPES[i.type] ? i.type : 'rental', unit: s(i.unit, 20), price: m(i.price), add_price: m(i.add_price), sale_price: m(i.sale_price), lih_price: m(i.lih_price), account: s(i.account, 80), taxable: !!i.taxable, catalog: s(i.catalog, 10) });
    }
    const cur = await getPriceBook();
    const pb = { ...cur, items, defaultAccount: s(b.defaultAccount, 80), terms: s(b.terms, 30) || 'Net 30', prefix: s(b.prefix ?? cur.prefix, 10), nextInvoice: Math.max(1, Math.floor(Number(b.nextInvoice) || cur.nextInvoice)), accounting: { package: s(b.accounting && b.accounting.package, 40) } };
    await savePriceBook(pb); res.json(pb);
  }));
  app.put('/api/jobs/:id/invoice', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    if (!P.canInvoice(req.user, cur)) return err(res, 403, 'Only billing can change the invoice, and only before it is finalized.');
    const inv = O.cleanInvoice({ ...(req.body.invoice || {}), number: objCol(cur.invoice).number || '', finalized_at: null, finalized_by: null, sync: { status: 'draft' } });
    const r = await q(`UPDATE jobs SET invoice = $1, updated_at = now(), updated_by = $2 WHERE id = $3 RETURNING *`, [JSON.stringify(inv), req.user.id, cur.id]);
    res.json({ ...(await fullOut({ ...r.rows[0], crew: crewOf(r.rows[0]) }, req.user)), invoice: inv });
  }));
  app.get('/api/jobs/:id/invoice', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    if (!P.isBilling(req.user) && !P.isArchived(cur)) return err(res, 403, 'There is no invoice yet.');
    let inv = objCol(cur.invoice); const draft = !inv.lines; if (draft) inv = O.draftInvoice(cur.data, await getPriceBook(), today());
    const names = await nameOf(); res.json({ invoice: { ...inv, finalized_by_name: names[inv.finalized_by] || '' }, totals: O.invoiceTotals(inv), fresh: draft });
  }));
  app.get('/api/invoices', auth, wrap(async (req, res) => {
    if (!P.isBilling(req.user)) return err(res, 403, 'Only billing and admins can see invoices.');
    const names = await nameOf();
    const rows = (await q(`SELECT id, owner_id, district, customer, well, ticket, start_date, job_type, amount, status, invoice, updated_at FROM jobs WHERE status IN ('billing', 'invoiced') ORDER BY updated_at DESC`)).rows;
    res.json(rows.map(r => { const inv = objCol(r.invoice), t = inv.lines ? O.invoiceTotals(inv) : null; return { id: r.id, district: r.district, customer: r.customer, well: r.well, ticket: r.ticket, start_date: r.start_date, owner_name: names[r.owner_id] || '', status: r.status, ticket_amount: r.amount,
      number: inv.number || '', date: inv.date || '', total: t ? t.total : r.amount, missing_accounts: t ? t.missingAccounts : null, sync: (inv.sync && inv.sync.status) || 'draft', synced_at: inv.sync && inv.sync.at || null }; }));
  }));
  app.post('/api/invoices/export', auth, wrap(async (req, res) => {
    if (!P.canExportInvoices(req.user)) return err(res, 403, 'Only billing and admins can export invoices.');
    const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(String).slice(0, 500);
    const rows = (await q(`SELECT * FROM jobs WHERE status = 'invoiced'`)).rows.filter(r => ids.includes(r.id));
    if (!rows.length) return err(res, 400, 'Pick at least one finalized invoice to export.');
    const at = new Date().toISOString();
    for (const r of rows) { const inv = objCol(r.invoice); await q(`UPDATE jobs SET invoice = $1 WHERE id = $2`, [JSON.stringify({ ...inv, sync: { status: 'exported', at, by: req.user.id } }), r.id]); }
    res.json({ count: rows.length, csv: O.invoiceCsv(rows.map(r => ({ inv: objCol(r.invoice), job: r }))) });
  }));

  /* ---------- tool inventory ---------- */
  const toolOut = (t, u, jobs) => ({ id: t.id, serial: t.serial, catalog_id: t.catalog_id, name: t.name, category: t.category, district: t.district, status: t.status, job_id: t.job_id, od: t.od, id_size: t.id_size, conn: t.conn, notes: t.notes,
    job: t.job_id && jobs[t.job_id] ? jobs[t.job_id] : null, can_manage: P.canManageTools(u, t.district), updated_at: t.updated_at });
  const jobLabels = async () => Object.fromEntries((await q(`SELECT id, ticket, customer, well, district, owner_id, crew, status FROM jobs`)).rows.map(j => [j.id, { id: j.id, ticket: j.ticket, customer: j.customer, well: j.well, district: j.district, owner_id: j.owner_id, crew: crewOf(j), status: j.status }]));
  const toolEvent = (tool_id, job_id, action, by, note) => q(`INSERT INTO tool_events (tool_id, job_id, action, by_user, note) VALUES ($1,$2,$3,$4,$5)`, [tool_id, job_id || null, action, by, String(note || '').slice(0, 500)]);
  app.get('/api/tools', auth, wrap(async (req, res) => {
    const jobs = await jobLabels();
    const rows = (await q(`SELECT * FROM tools ORDER BY district, name, serial`)).rows.filter(t => P.canSeeTools(req.user, t.district) || (t.job_id && jobs[t.job_id] && P.canViewJob(req.user, jobs[t.job_id])));
    res.json(rows.map(t => toolOut(t, req.user, jobs)));
  }));
  app.post('/api/tools', auth, wrap(async (req, res) => {
    const b = req.body || {}, s = (v, n) => String(v ?? '').trim().slice(0, n);
    const district = req.user.role === 'admin' ? s(b.district, 80) : req.user.district;
    if (!P.canManageTools(req.user, district)) return err(res, 403, 'Only a dispatcher, manager or admin can add tools.');
    const serial = s(b.serial, 60), name = s(b.name, 120);
    if (!serial || !name) return err(res, 400, 'Enter the serial number and the tool.');
    if ((await q(`SELECT 1 FROM tools WHERE LOWER(serial) = LOWER($1) AND status <> 'retired'`, [serial])).rows.length) return err(res, 409, `Serial ${serial} is already in the register.`);
    const r = await q(`INSERT INTO tools (serial, catalog_id, name, category, district, od, id_size, conn, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [serial, s(b.catalog_id, 10), name, s(b.category, 60), district, s(b.od, 20), s(b.id_size, 20), s(b.conn, 60), s(b.notes, 500)]);
    await toolEvent(r.rows[0].id, null, 'created', req.user.id, '');
    res.status(201).json(toolOut(r.rows[0], req.user, {}));
  }));
  const loadTool = async (req, res) => { const t = (await q(`SELECT * FROM tools WHERE id = $1`, [Number(req.params.tid) || 0])).rows[0]; if (!t) { err(res, 404, 'Tool not found.'); return null; } return t; };
  app.patch('/api/tools/:tid', auth, wrap(async (req, res) => {
    const t = await loadTool(req, res); if (!t) return;
    if (!P.canManageTools(req.user, t.district)) return err(res, 403, 'Only a dispatcher, manager or admin of this district can change this tool.');
    const b = req.body || {}, s = (v, n) => String(v ?? '').trim().slice(0, n), f = {};
    for (const [k, n] of [['serial', 60], ['catalog_id', 10], ['name', 120], ['category', 60], ['od', 20], ['id_size', 20], ['conn', 60], ['notes', 500]]) if (b[k] !== undefined) f[k] = s(b[k], n);
    if (req.user.role === 'admin' && b.district !== undefined) f.district = s(b.district, 80);
    /* status changes allowed by hand: inspection result, repair, retire, back to service; tools on a job move only by check-in */
    let action = 'edited';
    if (b.status !== undefined && b.status !== t.status) {
      const from = t.status, to = String(b.status);
      const ok = { inspection: ['available', 'repair'], repair: ['available', 'retired'], available: ['repair', 'retired'], sold: [], lost: ['available'], retired: ['available'], on_job: [] }[from] || [];
      if (!ok.includes(to)) return err(res, 400, from === 'on_job' ? 'This tool is on a job. Check it in from that workbook first.' : `A tool that is ${P.TOOL_STATUS[from]} cannot be set to ${P.TOOL_STATUS[to] || to}.`);
      f.status = to; action = from === 'inspection' && to === 'available' ? 'inspected' : to === 'repair' ? 'repair' : to === 'retired' ? 'retired' : from === 'lost' ? 'recovered' : 'available';
    }
    if (f.serial && f.serial.toLowerCase() !== t.serial.toLowerCase() && (await q(`SELECT 1 FROM tools WHERE LOWER(serial) = LOWER($1) AND id <> $2 AND status <> 'retired'`, [f.serial, t.id])).rows.length) return err(res, 409, `Serial ${f.serial} is already in the register.`);
    const keys = Object.keys(f); if (!keys.length) return res.json(toolOut(t, req.user, await jobLabels()));
    const r = await q(`UPDATE tools SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_at = now() WHERE id = $${keys.length + 1} RETURNING *`, [...keys.map(k => f[k]), t.id]);
    await toolEvent(t.id, null, action, req.user.id, s(b.note, 500));
    res.json(toolOut(r.rows[0], req.user, await jobLabels()));
  }));
  app.get('/api/tools/:tid/history', auth, wrap(async (req, res) => {
    const t = await loadTool(req, res); if (!t) return;
    const jobs = await jobLabels();
    if (!P.canSeeTools(req.user, t.district) && !(t.job_id && jobs[t.job_id] && P.canViewJob(req.user, jobs[t.job_id]))) return err(res, 404, 'Tool not found.');
    const names = await nameOf(), ev = (await q(`SELECT * FROM tool_events WHERE tool_id = $1 ORDER BY at, id`, [t.id])).rows;
    const stints = O.toolStints(ev.filter(e => e.job_id), today()).map(st => { const e = ev.find(x => x.action === 'checkout' && O.daysBetween(x.at, st.from) === 1 && x.job_id); return st; });
    const jobsUsed = {}; ev.filter(e => e.job_id).forEach(e => { const j = jobs[e.job_id] || { id: e.job_id, ticket: '(deleted workbook)' }; jobsUsed[e.job_id] = jobsUsed[e.job_id] || { ...j, from: e.at, to: null, end: null, visible: !!jobs[e.job_id] && P.canViewJob(req.user, jobs[e.job_id]) }; if (['return', 'sold', 'lost'].includes(e.action)) { jobsUsed[e.job_id].to = e.at; jobsUsed[e.job_id].end = e.action; } });
    const jl = Object.values(jobsUsed).map(j => ({ ...j, days: O.daysBetween(j.from, j.to || today()) }));
    res.json({ tool: toolOut(t, req.user, jobs), events: ev.map(e => ({ action: e.action, at: e.at, by_name: names[e.by_user] || '', note: e.note, job: e.job_id ? (jobs[e.job_id] ? { id: e.job_id, ticket: jobs[e.job_id].ticket, customer: jobs[e.job_id].customer } : { id: e.job_id, ticket: '(deleted)' }) : null })).reverse(),
      jobs: jl.reverse(), totals: { jobs: jl.length, days: jl.reduce((a, j) => a + j.days, 0), customers: new Set(jl.map(j => j.customer).filter(Boolean)).size } });
  }));
  app.get('/api/jobs/:id/tools', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    const ev = (await q(`SELECT * FROM tool_events WHERE job_id = $1 ORDER BY at, id`, [cur.id])).rows;
    const ids = [...new Set(ev.map(e => e.tool_id))], tools = ids.length ? (await q(`SELECT * FROM tools`)).rows.filter(t => ids.includes(t.id)) : [];
    const byId = Object.fromEntries(tools.map(t => [t.id, t])), names = await nameOf(), stints = O.toolStints(ev, today());
    res.json({ can_move: P.canMoveTools(req.user, cur), tools: stints.map(st => { const t = byId[st.tool_id] || {}; return { tool_id: st.tool_id, serial: t.serial, name: t.name, catalog_id: t.catalog_id, od: t.od, status: t.status, out: st.from, back: st.to, end: st.end, days: st.days, on_job_now: t.job_id === cur.id }; }),
      events: ev.map(e => ({ tool_id: e.tool_id, action: e.action, at: e.at, by_name: names[e.by_user] || '', note: e.note })).reverse() });
  }));
  app.post('/api/jobs/:id/tools/checkout', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    if (!P.canMoveTools(req.user, cur)) return err(res, 403, 'You cannot check tools out to this workbook.');
    const ids = (Array.isArray(req.body.tool_ids) ? req.body.tool_ids : []).map(Number).filter(Boolean).slice(0, 100);
    if (!ids.length) return err(res, 400, 'Pick at least one tool.');
    const out = [];
    for (const id of ids) {
      /* the lock: only an Available tool can be checked out, and only to one workbook */
      const r = await q(`UPDATE tools SET status = 'on_job', job_id = $1, updated_at = now() WHERE id = $2 AND status = 'available' RETURNING *`, [cur.id, id]);
      const t = r.rows[0];
      if (!t) { const x = (await q(`SELECT serial, status, job_id FROM tools WHERE id = $1`, [id])).rows[0]; out.push({ id, ok: false, error: !x ? 'not found' : x.status === 'on_job' ? `${x.serial} is already on another job` : `${x.serial} is ${P.TOOL_STATUS[x.status] || x.status}` }); continue; }
      if (!P.canSeeTools(req.user, t.district)) { await q(`UPDATE tools SET status = 'available', job_id = NULL WHERE id = $1`, [id]); out.push({ id, ok: false, error: `${t.serial} belongs to another district` }); continue; }
      await toolEvent(id, cur.id, 'checkout', req.user.id, ''); out.push({ id, ok: true, serial: t.serial });
    }
    res.json({ results: out });
  }));
  app.post('/api/jobs/:id/tools/checkin', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    if (!P.canMoveTools(req.user, cur) && !P.canManageTools(req.user, cur.district)) return err(res, 403, 'You cannot check tools in on this workbook.');
    const items = (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 100), out = [];
    const next = { return: 'inspection', sold: 'sold', lost: 'lost' };
    for (const it of items) {
      const action = String(it.action || ''), id = Number(it.tool_id) || 0;
      if (!next[action]) { out.push({ id, ok: false, error: 'pick Returned, Sold or Lost in hole' }); continue; }
      const r = await q(`UPDATE tools SET status = $1, job_id = NULL, updated_at = now() WHERE id = $2 AND job_id = $3 AND status = 'on_job' RETURNING *`, [next[action], id, cur.id]);
      if (!r.rows[0]) { out.push({ id, ok: false, error: 'not checked out to this workbook' }); continue; }
      await toolEvent(id, cur.id, action, req.user.id, it.note); out.push({ id, ok: true, serial: r.rows[0].serial });
    }
    res.json({ results: out });
  }));
  app.get('/api/jobs/:id/tool-charges', auth, wrap(async (req, res) => {
    const cur = await loadJob(req, res); if (!cur) return;
    const ev = (await q(`SELECT * FROM tool_events WHERE job_id = $1 ORDER BY at, id`, [cur.id])).rows;
    const tools = Object.fromEntries((await q(`SELECT * FROM tools`)).rows.map(t => [t.id, t]));
    res.json({ lines: O.toolCharges(ev, tools, await getPriceBook(), today()) });
  }));

  /* FTS utilization for the home page */
  const allFts = async () => (await q(`SELECT id, name, district, role FROM users WHERE active = true AND role = 'fts' ORDER BY name`)).rows;
  const seesUtil = (u, p) => ['admin', 'manager'].includes(u.role) || (u.role === 'fts' ? p.id === u.id : P.same(p.district, u.district));   // managers see every district's supervisors
  const seesDistrict = (u, d) => ['admin', 'manager'].includes(u.role) || (u.role !== 'fts' && P.same(d, u.district));
  const utilPeople = async u => (await allFts()).filter(p => seesUtil(u, p));
  const allJobsForUtil = async () => (await q(`SELECT id, owner_id, crew, status, district, data, work FROM jobs`)).rows.map(r => ({ ...r, crew: crewOf(r), work: objCol(r.work) }));
  const monthEnd = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
  const todayQ = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : new Date().toISOString().slice(0, 10);
  /* utilization for this month, or any past month (?month=YYYY-MM): always worked out from the workbooks and corrections, so it can be pulled up at any time */
  app.get('/api/utilization', auth, wrap(async (req, res) => {
    const u = req.user, now = todayQ(req.query.today), month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) && String(req.query.month) < now.slice(0, 7) ? String(req.query.month) : now.slice(0, 7);
    const today = month === now.slice(0, 7) ? now : monthEnd(month), all = await allFts(), jobs = await allJobsForUtil();
    const adj = await adjustsFor(all.map(p => p.id), month), rows = C.utilization(all, jobs, today, adj);   // everyone, so borrowed hands count for the district they worked in
    const rj = await revJobs(), ry = O.revenueYear(rj, month.slice(0, 4), Number(month.slice(5, 7)));   // revenue turned in, under each district
    const revOf = d => { const x = ry.districts.find(r => P.same(r.district, d)); return x ? { revMonth: (x.months[month.slice(5)] || {}).amount || 0, revYtd: x.amount } : { revMonth: 0, revYtd: 0 }; };
    const past = month !== now.slice(0, 7), sts = past ? {} : await ftsStatuses();
    res.json({ today, month, past, districts: C.districtUtil(rows).filter(d => seesDistrict(u, d.district)).map(d => ({ ...d, ...revOf(d.district) })),
      rows: rows.filter(r => seesUtil(u, r)).map(r => { const p = all.find(x => x.id === r.id); return { ...r, ...(past ? {} : C.ftsStatus(r, sts[r.id], today)), can_edit: P.canEditUtil(u, p), can_status: !past && P.canSetFtsStatus(u, p) }; }) });
  }));
  /* the running tally: days worked by each supervisor, month by month, for a year */
  app.get('/api/utilization/year', auth, wrap(async (req, res) => {
    const u = req.user, now = todayQ(req.query.today), year = /^\d{4}$/.test(String(req.query.year || '')) && String(req.query.year) <= now.slice(0, 4) ? String(req.query.year) : now.slice(0, 4);
    const all = await allFts(), people = all.filter(p => seesUtil(u, p)), jobs = await allJobsForUtil(), adj = await adjustsFor(all.map(p => p.id), year);
    const last = year < now.slice(0, 4) ? 12 : Number(now.slice(5, 7)), months = Array.from({ length: last }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
    const perAll = months.map(m => C.utilization(all, jobs, m === now.slice(0, 7) ? now : monthEnd(m), adj)), per = perAll.map(rs => people.map(p => rs.find(r => r.id === p.id)));
    const dmap = {}; perAll.forEach((rs, k) => C.districtUtil(rs).filter(d => seesDistrict(u, d.district)).forEach(d => { const o = dmap[d.district] = dmap[d.district] || { district: d.district, months: {}, days: 0, capacity: 0 }; o.months[months[k].slice(5)] = { days: d.days, capacity: d.capacity, pct: d.pct, hands: d.hands, borrowedDays: d.borrowedDays }; o.days += d.days; o.capacity += d.capacity; }));
    const ry = O.revenueYear(await revJobs(), year, last);
    const districts = Object.values(dmap).sort((a, b) => a.district.localeCompare(b.district)).map(d => { const x = ry.districts.find(r => P.same(r.district, d.district)) || { months: {}, amount: 0 };
      return { ...d, pct: d.capacity ? Math.round(d.days / d.capacity * 100) : null, revMonths: Object.fromEntries(months.map(m => [m.slice(5), (x.months[m.slice(5)] || {}).amount || 0])), revYtd: x.amount }; });
    const rows = people.map((p, i) => { const ms = {}; let days = 0, el = 0; months.forEach((m, k) => { const r = per[k][i]; ms[m.slice(5)] = { days: r.daysWorked, elapsed: r.daysElapsed, pct: r.pct }; days += r.daysWorked; el += r.daysElapsed; });
      return { id: p.id, name: p.name, district: p.district || '', months: ms, days, elapsed: el, pct: el ? Math.round(days / el * 100) : 0 }; });
    let first = now.slice(0, 4);
    jobs.forEach(j => Object.keys(j.work || {}).forEach(d => { if (/^\d{4}/.test(d) && d.slice(0, 4) < first) first = d.slice(0, 4); }));
    const years = []; for (let y = Number(now.slice(0, 4)); y >= Number(first); y--) years.push(String(y));
    res.json({ year, years, months: months.map(m => m.slice(5)), rows, districts });
  }));
  const ftsStatuses = async () => { const o = {}; (await q(`SELECT s.user_id, s.status, s.from_day, s.to_day, s.note, s.at, u.name AS by_name FROM fts_status s LEFT JOIN users u ON u.id = s.by_user`)).rows
    .forEach(r => { o[r.user_id] = { status: r.status, from: r.from_day, to: r.to_day, note: r.note, by_name: r.by_name || '', at: r.at }; }); return o; };
  /* mark a supervisor out (PTO, sick, training, days off, other) for a span of days, or back to automatic (status '') */
  app.put('/api/people/:uid/status', auth, wrap(async (req, res) => {
    const p = await personFor(req, res); if (!p) return;
    if (!P.canSetFtsStatus(req.user, p)) return err(res, 403, 'Only this district\u2019s manager or dispatcher, or an admin, can change a supervisor\u2019s status.');
    const b = req.body || {}, s = String(b.status || ''), day = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
    if (!s) { await q(`DELETE FROM fts_status WHERE user_id = $1`, [p.id]); return res.json({ ok: true, status: null }); }
    if (!C.FTS_OUT[s]) return err(res, 400, 'Pick a status.');
    const from = day(b.from), to = day(b.to), note = String(b.note || '').trim().slice(0, 200);
    if (!from) return err(res, 400, 'Enter the first day out.');
    if (to && to < from) return err(res, 400, 'The last day out cannot be before the first day.');
    if (s === 'other' && !note) return err(res, 400, 'Add a note saying why the supervisor is out.');
    await q(`DELETE FROM fts_status WHERE user_id = $1`, [p.id]);
    await q(`INSERT INTO fts_status (user_id, status, from_day, to_day, note, by_user) VALUES ($1, $2, $3, $4, $5, $6)`, [p.id, s, from, to, note, req.user.id]);
    res.json({ ok: true, status: { status: s, from, to, note, by_name: req.user.name } });
  }));
  const adjustsFor = async (ids, month) => {
    const out = {}; if (!ids.length) return out;
    (await q(`SELECT a.user_id, a.day, a.worked, a.note, a.at, u.name AS by_name FROM work_adjust a LEFT JOIN users u ON u.id = a.by_user WHERE a.day LIKE $1`, [month + '%'])).rows
      .filter(r => ids.includes(r.user_id)).forEach(r => { (out[r.user_id] = out[r.user_id] || {})[r.day] = { worked: !!r.worked, note: r.note, by_name: r.by_name || '', at: r.at }; });
    return out;
  };
  /* one supervisor's month, day by day: which workbooks credit each day, and any manager correction */
  const personFor = async (req, res) => {
    const p = (await q(`SELECT id, name, district, role FROM users WHERE id = $1 AND active = true`, [Number(req.params.uid) || 0])).rows[0];
    const u = req.user;
    if (!p || p.role !== 'fts' || !(u.role === 'admin' || (u.role === 'fts' ? p.id === u.id : P.same(p.district, u.district)))) { err(res, 404, 'Supervisor not found.'); return null; }
    return p;
  };
  const monthOf = (v, today) => /^\d{4}-\d{2}$/.test(String(v || '')) && String(v) <= today.slice(0, 7) ? String(v) : today.slice(0, 7);
  const dayGrid = async (p, month, today) => {
    const jobs = (await q(`SELECT id, owner_id, crew, status, data, work FROM jobs`)).rows.map(r => ({ ...r, crew: crewOf(r), work: objCol(r.work) }));
    const last = month < today.slice(0, 7) ? new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10) : today;
    const jd = C.personJobDays(p, jobs, month, last), adj = (await adjustsFor([p.id], month))[p.id] || {}, worked = C.workedDays(jd, adj, month, last);
    const label = Object.fromEntries(jobs.map(j => { const s = C.jobSummary(j.data); return [j.id, { id: j.id, ticket: s.ticket, customer: s.customer, well: s.well }]; }));
    const n = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
    const days = Array.from({ length: n }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`; return { date: d, future: d > last, jobs: (jd[d] || []).map(id => label[id]).filter(Boolean), adj: adj[d] || null, worked: worked.has(d) }; });
    return { person: { id: p.id, name: p.name, district: p.district }, month, today, days, worked: worked.size };
  };
  app.get('/api/people/:uid/days', auth, wrap(async (req, res) => {
    const p = await personFor(req, res); if (!p) return;
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.today || '')) ? String(req.query.today) : new Date().toISOString().slice(0, 10);
    res.json({ ...(await dayGrid(p, monthOf(req.query.month, today), today)), can_edit: P.canEditUtil(req.user, p) });
  }));
  app.put('/api/people/:uid/days', auth, wrap(async (req, res) => {
    const p = await personFor(req, res); if (!p) return;
    if (!P.canEditUtil(req.user, p)) return err(res, 403, 'Only this district\u2019s manager or an admin can change days worked.');
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.today || '')) ? String(req.body.today) : new Date().toISOString().slice(0, 10);
    const changes = Array.isArray(req.body.changes) ? req.body.changes.slice(0, 62) : [];
    for (const c of changes) {
      const d = String(c.date || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today) return err(res, 400, 'Days worked can only be changed for days up to today.');
      await q(`DELETE FROM work_adjust WHERE user_id = $1 AND day = $2`, [p.id, d]);
      if (c.worked === true || c.worked === false) await q(`INSERT INTO work_adjust (user_id, day, worked, note, by_user) VALUES ($1, $2, $3, $4, $5)`, [p.id, d, c.worked, String(c.note || '').trim().slice(0, 200), req.user.id]);
    }
    res.json({ ...(await dayGrid(p, monthOf(req.body.month, today), today)), can_edit: true });
  }));

  /* ---------- field ticket stamp: reuse the coding lines from this customer's last stamped ticket ---------- */
  app.get('/api/stamp-template', auth, wrap(async (req, res) => {
    const c = String(req.query.customer || '').trim().toLowerCase(); if (!c) return res.json({ lines: [] });
    const rows = (await q(`SELECT id, owner_id, crew, district, status, data, updated_at FROM jobs ORDER BY updated_at DESC`)).rows;
    for (const r0 of rows) {
      const r = { ...r0, crew: crewOf(r0) }, d = r.data || {}, st = d.ft && d.ft.stamp;
      if (r.id === req.query.not || !st || !Array.isArray(st.lines) || !st.lines.some(l => String(l.k || '').trim())) continue;
      if (String((d.gi || {}).customer || '').trim().toLowerCase() !== c || !P.canViewJob(req.user, r)) continue;
      return res.json({ title: st.title || '', lines: st.lines.filter(l => String(l.k || '').trim()).map(l => ({ k: String(l.k).slice(0, 120) })), ticket: (d.gi || {}).ticket || '' });
    }
    res.json({ lines: [] });
  }));

  /* ---------- company asset list: type a serial number, get the description, unit and rates ---------- */
  const assetKey = v => String(v ?? '').trim().toUpperCase();
  const ACOLS = ['serial', 'description', 'location', 'region', 'book', 'category', 'line_item', 'basis', 'rate1', 'rate2', 'notes'];
  const assetOut = r => r && ({ serial: r.serial, description: r.description, location: r.location, region: r.region, book: r.book, category: r.category, line_item: r.line_item, basis: r.basis, rate1: r.rate1 == null ? null : Number(r.rate1), rate2: r.rate2 == null ? null : Number(r.rate2), notes: r.notes });
  const assetMeta = async () => { const m = (await q(`SELECT value FROM settings WHERE key = 'assets_meta'`)).rows[0]; return m ? (typeof m.value === 'string' ? JSON.parse(m.value) : m.value) : { count: 0, version: '', imported_at: null, file: '' }; };
  app.get('/api/assets/meta', auth, wrap(async (req, res) => res.json(await assetMeta())));
  app.get('/api/assets/lookup/:serial', auth, wrap(async (req, res) => {
    const r = (await q(`SELECT * FROM assets WHERE serial = $1`, [assetKey(req.params.serial)])).rows[0];
    if (!r) return err(res, 404, 'Serial number not in the asset list.'); res.json(assetOut(r));
  }));
  app.get('/api/assets/search', auth, wrap(async (req, res) => {
    const k = assetKey(req.query.q); if (k.length < 2) return res.json([]);
    res.json((await q(`SELECT * FROM assets WHERE serial LIKE $1 ORDER BY serial LIMIT 20`, [k.replace(/[%_]/g, '') + '%'])).rows.map(assetOut));
  }));
  /* the whole list, compact, so phones and laptops can look serials up with no internet */
  app.get('/api/assets/all', auth, wrap(async (req, res) => {
    const meta = await assetMeta();
    const rows = (await q(`SELECT serial, description, location, region, book, category, line_item, basis, rate1, rate2, notes FROM assets ORDER BY serial`)).rows;
    res.set('Cache-Control', 'no-store').json({ version: meta.version, cols: ACOLS, rows: rows.map(r => ACOLS.map(c => c === 'rate1' || c === 'rate2' ? (r[c] == null ? null : Number(r[c])) : r[c])) });
  }));
  /* admin: load the list in batches (the page reads the Excel file); the first batch of a replace clears the old list */
  app.post('/api/assets/import', auth, wrap(async (req, res) => {
    if (req.user.role !== 'admin') return err(res, 403, 'Only an admin can load the asset list.');
    const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 5000) : [], first = !!req.body.first, last = !!req.body.last;
    if (first && req.body.mode !== 'add') await q(`DELETE FROM assets`);
    const t = (v, n) => String(v ?? '').trim().slice(0, n), m = v => { const x = Number(v); return v === null || v === '' || v === undefined || !isFinite(x) ? null : Math.round(x * 100) / 100; };
    const clean = []; const seen = new Set();
    for (const r of rows) { const k = assetKey(r.serial).slice(0, 60); if (!k || seen.has(k)) continue; seen.add(k); clean.push([k, t(r.description, 300), t(r.location, 200), t(r.region, 40), t(r.book, 80), t(r.category, 160), t(r.line_item, 200), t(r.basis, 80), m(r.rate1), m(r.rate2), t(r.notes, 300)]); }
    for (let i = 0; i < clean.length; i += 500) {
      const part = clean.slice(i, i + 500), vals = [], args = [];
      part.forEach((row, k) => { vals.push(`(${row.map((_, c) => '$' + (k * 11 + c + 1)).join(', ')})`); args.push(...row); });
      if (req.body.mode === 'add') await q(`DELETE FROM assets WHERE serial = ANY($1)`, [part.map(r => r[0])]);
      await q(`INSERT INTO assets (${ACOLS.join(', ')}) VALUES ${vals.join(', ')}`, args);
    }
    let meta = await assetMeta();
    if (last) {
      const count = Number((await q(`SELECT COUNT(*) AS n FROM assets`)).rows[0].n);
      meta = { count, version: crypto.randomBytes(6).toString('hex'), imported_at: new Date().toISOString(), file: t(req.body.file, 120), by: req.user.name };
      await q(`DELETE FROM settings WHERE key = 'assets_meta'`); await q(`INSERT INTO settings (key, value) VALUES ('assets_meta', $1)`, [JSON.stringify(meta)]);
    }
    res.json({ imported: clean.length, meta });
  }));

  /* ---------- revenue turned in, per district: this month live, any month or year as a report ---------- */
  const seesRevenue = (u, d) => ['admin', 'billing', 'manager'].includes(u.role) || (['dispatcher', 'sales'].includes(u.role) && P.same(d, u.district));
  const revJobs = async () => (await q(`SELECT id, district, status, status_log, amount, invoice FROM jobs WHERE status <> 'active'`)).rows.map(r => ({ ...r, status_log: jsonCol(r.status_log), invoice: objCol(r.invoice) }));
  const nowDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : new Date().toISOString().slice(0, 10);
  app.get('/api/revenue', auth, wrap(async (req, res) => {
    const u = req.user; if (u.role === 'fts') return err(res, 403, 'Revenue is for managers, dispatchers, sales, billing and admins.');
    const today = nowDay(req.query.today), m = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) && String(req.query.month) <= today.slice(0, 7) ? String(req.query.month) : today.slice(0, 7);
    const r = O.revenueMonth(await revJobs(), m), districts = r.districts.filter(d => seesRevenue(u, d.district));
    const own = u.role === 'admin' || u.role === 'billing' || u.role === 'manager' ? (await q(`SELECT DISTINCT district FROM users WHERE district <> ''`)).rows.map(x => x.district) : [u.district];
    own.filter(d => d && seesRevenue(u, d) && !districts.some(x => P.same(x.district, d))).forEach(d => districts.push({ district: d, count: 0, amount: 0, invoiced: 0, invoicedCount: 0 }));
    districts.sort((a, b) => a.district.localeCompare(b.district));
    res.json({ month: m, today, current: m === today.slice(0, 7), districts, total: Math.round(districts.reduce((a, d) => a + d.amount, 0) * 100) / 100, count: districts.reduce((a, d) => a + d.count, 0) });
  }));
  app.get('/api/revenue/year', auth, wrap(async (req, res) => {
    const u = req.user; if (u.role === 'fts') return err(res, 403, 'Revenue is for managers, dispatchers, sales, billing and admins.');
    const today = nowDay(req.query.today), y = /^\d{4}$/.test(String(req.query.year || '')) && String(req.query.year) <= today.slice(0, 4) ? String(req.query.year) : today.slice(0, 4);
    const jobs = await revJobs(), r = O.revenueYear(jobs, y, y < today.slice(0, 4) ? 12 : Number(today.slice(5, 7)));
    const districts = r.districts.filter(d => seesRevenue(u, d.district)), totals = {};
    r.months.forEach(k => { totals[k] = Math.round(districts.reduce((a, d) => a + ((d.months[k] || {}).amount || 0), 0) * 100) / 100; });
    let first = today.slice(0, 4); jobs.forEach(j => { const d = O.turnedInAt(j); if (d && d.slice(0, 4) < first) first = d.slice(0, 4); });
    const years = []; for (let k = Number(today.slice(0, 4)); k >= Number(first); k--) years.push(String(k));
    res.json({ year: y, years, months: r.months, districts, totals, total: Math.round(districts.reduce((a, d) => a + d.amount, 0) * 100) / 100 });
  }));

  /* ---------- alerts: a supervisor has not opened their open workbook for 24 hours ---------- */
  const log = opts.log || console;
  const STALE_MS = (opts.staleHours || 24) * 3600e3;
  let webpush = null, vapid = null;
  const pushReady = async () => {
    if (vapid) return vapid;
    try { webpush = webpush || require('web-push'); } catch (e) { return null; }
    const got = (await q(`SELECT value FROM settings WHERE key = 'vapid'`)).rows[0];
    if (got) vapid = typeof got.value === 'string' ? JSON.parse(got.value) : got.value;
    else { vapid = webpush.generateVAPIDKeys(); await q(`INSERT INTO settings (key, value) VALUES ('vapid', $1)`, [JSON.stringify(vapid)]); }
    webpush.setVapidDetails(process.env.PUSH_CONTACT || 'mailto:admin@example.com', vapid.publicKey, vapid.privateKey);
    return vapid;
  };
  const sendPush = async (userIds, payload) => {
    if (opts.noPush || !userIds.length || !(await pushReady())) return 0;
    const subs = (await q(`SELECT id, user_id, endpoint, keys FROM push_subs`)).rows.filter(x => userIds.includes(x.user_id));
    let sent = 0;
    for (const sub of subs) {
      try { await webpush.sendNotification({ endpoint: sub.endpoint, keys: objCol(sub.keys) }, JSON.stringify(payload), { TTL: 86400 }); sent++; }
      catch (e) { if (e && (e.statusCode === 404 || e.statusCode === 410)) await q(`DELETE FROM push_subs WHERE id = $1`, [sub.id]); else log.warn && log.warn('push failed', e.statusCode || e.message); }
    }
    return sent;
  };
  const notify = async (userIds, n) => {
    const ids = [...new Set(userIds.map(Number))];
    for (const id of ids) await q(`INSERT INTO notifications (user_id, job_id, kind, title, body) VALUES ($1, $2, $3, $4, $5)`, [id, n.job_id || null, n.kind, n.title, n.body || '']);
    await sendPush(ids, { title: n.title, body: n.body, url: n.job_id ? '/#job=' + encodeURIComponent(n.job_id) : '/', tag: n.kind + ':' + (n.job_id || '') });
    return ids.length;
  };
  /* runs every 15 minutes while the server is awake (and on start) */
  const staleCheck = async (now = new Date()) => {
    const jobs = (await q(`SELECT id, owner_id, crew, district, status, archived, data, created_at, last_open_at, stale_alert_at FROM jobs WHERE status IN ('active', 'returned')`)).rows;
    const users = (await q(`SELECT id, name, role, district, active FROM users WHERE active = true`)).rows, byId = Object.fromEntries(users.map(u => [u.id, u]));
    let alerted = 0;
    for (const j0 of jobs) {
      const j = { ...j0, crew: crewOf(j0) };
      if (j.archived) continue;
      const last = new Date(j.last_open_at || j.created_at).getTime(), prev = j.stale_alert_at ? new Date(j.stale_alert_at).getTime() : 0;
      if (now.getTime() - last < STALE_MS) continue;
      if (prev > last && now.getTime() - prev < STALE_MS) continue;                       // already told them for this stretch; again after another 24 hours
      const hands = [j.owner_id, ...j.crew].map(Number).filter(id => byId[id]), sum = C.jobSummary(j.data);
      const office = users.filter(u => ['dispatcher', 'manager'].includes(u.role) && P.same(u.district, j.district)).map(u => u.id);
      const hrs = Math.floor((now.getTime() - last) / 3600e3), lead = byId[j.owner_id];
      const what = [sum.ticket && 'Ticket ' + sum.ticket, sum.customer, [sum.lease, sum.well].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || 'A workbook';
      await notify(hands.concat(office), { kind: 'stale', job_id: j.id, title: `No activity for ${hrs >= 48 ? Math.floor(hrs / 24) + ' days' : hrs + ' hours'}`, body: `${what} — ${lead ? lead.name : 'the supervisor'} has not opened it since ${new Date(last).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: process.env.TZ_DISPLAY || 'America/Chicago' })}.` });
      await q(`UPDATE jobs SET stale_alert_at = $2 WHERE id = $1`, [j.id, now.toISOString()]);
      alerted++;
    }
    return alerted;
  };
  app.locals.staleCheck = staleCheck;
  if (!opts.noTimers) { setTimeout(() => staleCheck().catch(e => log.error && log.error('stale check', e)), 20e3); setInterval(() => staleCheck().catch(e => log.error && log.error('stale check', e)), 15 * 60e3).unref(); }

  app.get('/api/notifications', auth, wrap(async (req, res) => {
    const rows = (await q(`SELECT id, job_id, kind, title, body, created_at, read_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 50`, [req.user.id])).rows;
    res.json({ unread: rows.filter(r => !r.read_at).length, items: rows });
  }));
  app.post('/api/notifications/read', auth, wrap(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Boolean) : null;
    if (ids) for (const id of ids) await q(`UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL`, [id, req.user.id]);
    else await q(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, [req.user.id]);
    res.json({ ok: true });
  }));
  app.get('/api/push/key', auth, wrap(async (req, res) => { const v = await pushReady(); res.json({ key: v ? v.publicKey : null }); }));
  app.post('/api/push/subscribe', auth, wrap(async (req, res) => {
    const sub = req.body && req.body.subscription; if (!sub || !/^https:\/\//.test(String(sub.endpoint || '')) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return err(res, 400, 'Not a push subscription.');
    await q(`DELETE FROM push_subs WHERE endpoint = $1`, [sub.endpoint]);
    await q(`INSERT INTO push_subs (user_id, endpoint, keys) VALUES ($1, $2, $3)`, [req.user.id, sub.endpoint, JSON.stringify({ p256dh: sub.keys.p256dh, auth: sub.keys.auth })]);
    res.json({ ok: true });
  }));
  app.post('/api/push/unsubscribe', auth, wrap(async (req, res) => { await q(`DELETE FROM push_subs WHERE endpoint = $1 AND user_id = $2`, [String(req.body.endpoint || ''), req.user.id]); res.json({ ok: true }); }));
  app.post('/api/push/test', auth, wrap(async (req, res) => { const n = await sendPush([req.user.id], { title: 'Field Tool Kit', body: 'Notifications are on for this device.', url: '/' }); res.json({ sent: n }); }));


  app.use('/api', (req, res) => err(res, 404, 'Not found.'));
  app.use('/api', (e, req, res, next) => { (opts.log || console).error(e); err(res, 500, 'Server error.'); });

  /* the app itself */
  const pub = opts.publicDir || path.join(__dirname, '..', 'public');
  app.use(express.static(pub, { index: 'index.html', maxAge: '1h', setHeaders: (res, p) => {
    if (/(index\.html|sw\.js|manifest\.webmanifest|download\.html)$/.test(p)) res.setHeader('Cache-Control', 'no-cache');   // always check for a new version
    if (p.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
  } }));
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  return app;
}

module.exports = { createApp, migrate };

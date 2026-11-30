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
  `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS crew JSONB NOT NULL DEFAULT '[]'`
];
const DEFAULT_SETTINGS = {
  company: { name: 'Your Company', short: '', logo: '', logoW: 0, logoH: 0, remit: [], disclaimer: 'THIS IS NOT AN INVOICE. SIGNATURE COPY ONLY. THIS COPY WILL BE RESUBMITTED WITH INVOICE FOR PAYMENT.' },
  districts: [{ name: 'Main', lines: [], taxRate: '' }]
};
const LOGO_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

async function migrate(pool, log = console) {
  for (const s of SCHEMA) await pool.query(s);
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
    if (role !== 'admin' && !district) return err(res, 400, 'Pick a district.');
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
  const jobOut = (row, u, names) => ({ id: row.id, owner_id: row.owner_id, owner_name: names[row.owner_id] || 'Unassigned', crew: crewOf(row), crew_names: crewOf(row).map(id => names[id] || 'Removed account'), can_set_crew: P.canSetCrew(u, { ...row, crew: crewOf(row) }), district: row.district, customer: row.customer, well: row.well, ticket: row.ticket,
    start_date: row.start_date, job_type: row.job_type, amount: row.amount == null ? null : Number(row.amount), version: row.version, updated_at: row.updated_at, updated_by_name: names[row.updated_by] || '',
    can_edit: P.canEditJob(u, row), can_delete: P.canDeleteJob(u, row) });
  const summaryCols = (data, district) => { const s = C.jobSummary(data); return [s.customer, s.well, s.ticket, s.start, s.jobType, s.amount, district]; };

  app.get('/api/jobs', auth, wrap(async (req, res) => {
    const rows = (await q(`SELECT id, owner_id, district, customer, well, ticket, start_date, job_type, amount, version, updated_at, updated_by, crew FROM jobs ORDER BY updated_at DESC`)).rows.map(r => ({ ...r, crew: crewOf(r) })).filter(r => P.canViewJob(req.user, r));
    const names = await nameOf(rows.flatMap(r => [r.owner_id, r.updated_by]).filter(Boolean));
    res.json(rows.map(r => jobOut(r, req.user, names)));
  }));
  app.get('/api/jobs/:id', auth, wrap(async (req, res) => {
    const r0 = (await q(`SELECT * FROM jobs WHERE id = $1`, [req.params.id])).rows[0], r = r0 && { ...r0, crew: crewOf(r0) };
    if (!r || !P.canViewJob(req.user, r)) return err(res, 404, 'Workbook not found.');
    const names = await nameOf([r.owner_id, r.updated_by].filter(Boolean));
    res.json({ ...jobOut(r, req.user, names), data: r.data });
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
    const r = await q(`INSERT INTO jobs (id, owner_id, district, customer, well, ticket, start_date, job_type, amount, data, updated_by, created_by_client, crew) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12) RETURNING *`,
      [id, a.ownerId, a.district, s[0], s[1], s[2], s[3], s[4], s[5], JSON.stringify(data), req.user.id, JSON.stringify(a.crew)]);
    const names = await nameOf([a.ownerId, req.user.id]);
    res.status(201).json(jobOut(r.rows[0], req.user, names));
  }));
  app.put('/api/jobs/:id', auth, wrap(async (req, res) => {
    const cur0 = (await q(`SELECT * FROM jobs WHERE id = $1`, [req.params.id])).rows[0], cur = cur0 && { ...cur0, crew: crewOf(cur0) };
    if (!cur || !P.canViewJob(req.user, cur)) return err(res, 404, 'Workbook not found.');
    if (!P.canEditJob(req.user, cur)) return err(res, 403, 'You can view and print this workbook but not change it.');
    const data = req.body?.data; if (!data || typeof data !== 'object' || !data.gi) return err(res, 400, 'Missing workbook data.');
    const conflict = async row => { const names = await nameOf([row.owner_id, row.updated_by]); return res.status(409).json({ error: 'Someone else saved this workbook since you opened it.', version: row.version, current: { ...jobOut(row, req.user, names), data: row.data } }); };
    if (Number(req.body.version) !== cur.version) return conflict(cur);
    const a = await resolveOwnerDistrict(req, req.body, cur); if (a.error) return err(res, 403, a.error);
    data.id = cur.id; data.gi.district = a.district;
    if (JSON.stringify(data).length > 2.5e6) return err(res, 413, 'Workbook is too large.');
    const s = summaryCols(data, a.district);
    const r = await q(`UPDATE jobs SET owner_id = $1, district = $2, customer = $3, well = $4, ticket = $5, start_date = $6, job_type = $7, amount = $8, data = $9, version = version + 1, updated_at = now(), updated_by = $10, crew = $13
      WHERE id = $11 AND version = $12 RETURNING *`, [a.ownerId, a.district, s[0], s[1], s[2], s[3], s[4], s[5], JSON.stringify(data), req.user.id, cur.id, cur.version, JSON.stringify(a.crew)]);
    if (!r.rows.length) return conflict((await q(`SELECT * FROM jobs WHERE id = $1`, [cur.id])).rows[0]);
    const names = await nameOf([a.ownerId, req.user.id]);
    res.json(jobOut(r.rows[0], req.user, names));
  }));
  app.delete('/api/jobs/:id', auth, wrap(async (req, res) => {
    const cur0 = (await q(`SELECT * FROM jobs WHERE id = $1`, [req.params.id])).rows[0], cur = cur0 && { ...cur0, crew: crewOf(cur0) };
    if (!cur || !P.canViewJob(req.user, cur)) return err(res, 404, 'Workbook not found.');
    if (!P.canDeleteJob(req.user, cur)) return err(res, 403, 'Only a manager or admin can delete workbooks.');
    await q(`DELETE FROM jobs WHERE id = $1`, [cur.id]);
    res.json({ ok: true });
  }));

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

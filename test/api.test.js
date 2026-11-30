/* Role and permission tests against the real API, on an in-memory Postgres. */
const assert = require('assert');
const request = require('supertest');
const { newDb } = require('pg-mem');
const { createApp, migrate } = require('../server/app');

(async () => {
  const mem = newDb(); const { Pool } = mem.adapters.createPg(); const pool = new Pool();
  process.env.ADMIN_USERNAME = 'boss'; process.env.ADMIN_PASSWORD = 'admin-pass-1';
  const quiet = { log() {}, warn() {}, error: console.error };
  await migrate(pool, quiet);
  const app = createApp(pool, { jwtSecret: 'x'.repeat(40), production: false, loginLimit: 1000, publicDir: __dirname, log: quiet });
  let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };
  const agent = () => request.agent(app);
  const H = { 'X-YJ': '1' };
  const login = async (u, p) => { const a = agent(); const r = await a.post('/api/login').set(H).send({ username: u, password: p }); assert.equal(r.status, 200, `login ${u}: ${r.text}`); return a; };

  const admin = await login('boss', 'admin-pass-1');
  ok((await request(app).post('/api/login').send({ username: 'boss', password: 'admin-pass-1' })).status === 403, 'mutating call without header is refused');
  ok((await request(app).post('/api/login').set(H).send({ username: 'boss', password: 'wrong' })).status === 401, 'wrong password refused');
  ok((await request(app).get('/api/jobs')).status === 401, 'signed-out cannot list');

  // districts
  let r = await admin.put('/api/settings').set(H).send({ districts: [{ name: 'Kilgore', lines: ['Kilgore, TX'], taxRate: '8.25' }, { name: 'Midland', lines: ['100 Main St.', 'Midland TX 79701'], taxRate: '8.25' }], company: { remit: ['Example Services Co.'] } });
  ok(r.status === 200 && r.body.districts.length === 2, 'admin saves districts');

  // admin creates a manager in Kilgore and one in Midland
  const mk = async (a, body, expect = 201) => { const x = await a.post('/api/users').set(H).send({ password: 'temp-pass-1', ...body }); assert.equal(x.status, expect, `${body.username}: ${x.text}`); pass++; return x.body; };
  const mgrK = await mk(admin, { username: 'mgr.k', name: 'Mgr K', role: 'manager', district: 'Kilgore' });
  await mk(admin, { username: 'mgr.m', name: 'Mgr M', role: 'manager', district: 'Midland' });
  const salesK = await mk(admin, { username: 'sales.k', name: 'Sales K', role: 'sales', district: 'Kilgore' });
  const managerK = await login('mgr.k', 'temp-pass-1');
  // manager: can add FTS and dispatcher, only in own district, not managers/sales/admin
  const ftsA = await mk(managerK, { username: 'fts.a', name: 'FTS A', role: 'fts', district: 'Midland' });   // district forced to Kilgore
  ok(ftsA.district === 'Kilgore', 'manager-created account is forced into the manager\'s district');
  const dispK = await mk(managerK, { username: 'disp.k', name: 'Disp K', role: 'dispatcher' });
  await mk(managerK, { username: 'x.mgr', name: 'X', role: 'manager' }, 403);
  await mk(managerK, { username: 'x.sales', name: 'X', role: 'sales' }, 403);
  await mk(managerK, { username: 'x.admin', name: 'X', role: 'admin' }, 403);
  // dispatcher: FTS only
  const dispatcher = await login('disp.k', 'temp-pass-1');
  const ftsB = await mk(dispatcher, { username: 'fts.b', name: 'FTS B', role: 'fts' });
  await mk(dispatcher, { username: 'x.disp', name: 'X', role: 'dispatcher' }, 403);
  // sales: like manager for accounts
  const sales = await login('sales.k', 'temp-pass-1');
  await mk(sales, { username: 'fts.c', name: 'FTS C', role: 'fts' });
  await mk(sales, { username: 'x.mgr2', name: 'X', role: 'manager' }, 403);
  // admin makes an FTS in Midland
  const ftsM = await mk(admin, { username: 'fts.m', name: 'FTS M', role: 'fts', district: 'Midland' });
  await mk(admin, { username: 'fts.m', name: 'dup', role: 'fts', district: 'Midland' }, 409);

  const ftsAa = await login('fts.a', 'temp-pass-1'), ftsBa = await login('fts.b', 'temp-pass-1'), ftsMa = await login('fts.m', 'temp-pass-1'), mgrM = await login('mgr.m', 'temp-pass-1');
  const job = (lease, extra = {}) => ({ data: { gi: { customer: 'Cust ' + lease, lease, well: '1H', ticket: 'T-' + lease, start: '2026-11-20', district: 'Midland' }, mods: { ft: true }, ft: { v: 2, taxRate: '8.25', lines: [{ q: '1', min: '1000', minDays: '1', add: '500', addDays: '2', d: '10', tax: true }] } }, ...extra });

  // FTS creates own workbook; district forced to their own
  r = await ftsAa.post('/api/jobs').set(H).send(job('Alpha')); ok(r.status === 201 && r.body.district === 'Kilgore' && r.body.owner_id === ftsA.id, 'FTS workbook lands in their district, owned by them');
  ok(r.body.amount === 1948.5, 'server computes amount due: 1 x (1000 + 500 x 2) = 2000, less 10% = 1800, + 8.25% tax = 1948.50');
  const jA = r.body;
  r = await ftsBa.post('/api/jobs').set(H).send(job('Bravo')); const jB = r.body;
  r = await ftsMa.post('/api/jobs').set(H).send(job('Mike')); const jM = r.body; ok(jM.district === 'Midland', 'Midland FTS workbook in Midland');
  ok((await dispatcher.post('/api/jobs').set(H).send(job('Nope'))).status === 403, 'dispatcher cannot create');

  // offline: a workbook started offline is uploaded with its own id; sending it twice does not make two
  const off = job('Offline'); off.data.id = 'joffline12345';
  r = await ftsAa.post('/api/jobs').set(H).send(off); ok(r.status === 201 && r.body.id === 'joffline12345', 'offline workbook keeps the id the device gave it');
  r = await ftsAa.post('/api/jobs').set(H).send(off); ok(r.status === 200 && r.body.existed && r.body.version === 1, 'second upload of the same workbook returns the stored copy');
  ok((await ftsBa.post('/api/jobs').set(H).send(off)).status === 409, 'another user cannot reuse that id');
  r = await ftsAa.put('/api/jobs/joffline12345').set(H).send({ data: off.data, version: 1 }); ok(r.status === 200 && r.body.version === 2, 'update offline workbook');
  r = await ftsAa.put('/api/jobs/joffline12345').set(H).send({ data: off.data, version: 1 });
  ok(r.status === 409 && r.body.current && r.body.current.version === 2 && r.body.current.data.gi.customer === 'Cust Offline', 'stale upload gets the server copy back for merging');
  ok((await admin.delete('/api/jobs/joffline12345').set(H)).status === 200, 'clean up offline test workbook');

  // crew: more than one supervisor on a workbook (shift work)
  r = await ftsAa.post('/api/jobs').set(H).send({ ...job('Shift'), crew: [ftsB.id] }); const jS = r.body;
  ok(r.status === 201 && jS.crew.length === 1 && jS.crew[0] === ftsB.id && jS.crew_names[0] === 'FTS B', 'lead FTS puts a district FTS on the crew');
  r = await ftsBa.get('/api/jobs/' + jS.id); ok(r.status === 200 && r.body.can_edit && !r.body.can_delete && !r.body.can_set_crew, 'crew member can open and edit, not delete or change the crew');
  const shiftData = r.body.data; shiftData.gi.rig = 'Night shift';
  r = await ftsBa.put('/api/jobs/' + jS.id).set(H).send({ data: shiftData, version: r.body.version, owner_id: ftsB.id });
  ok(r.status === 200 && r.body.owner_id === ftsA.id, 'crew member saves; the lead does not change');
  ok((await ftsBa.put('/api/jobs/' + jS.id).set(H).send({ data: shiftData, version: r.body.version, crew: [] })).status === 403, 'crew member cannot change the crew');
  ok((await ftsMa.get('/api/jobs/' + jS.id)).status === 404, 'FTS not on the crew cannot see it');
  ok((await ftsAa.put('/api/jobs/' + jS.id).set(H).send({ data: shiftData, version: r.body.version, crew: [ftsB.id, ftsM.id] })).status === 403, 'lead cannot add a supervisor from another district');
  ok((await dispatcher.put('/api/jobs/' + jS.id).set(H).send({ data: shiftData, version: r.body.version, crew: [] })).status === 403, 'dispatcher cannot change the crew');
  r = await managerK.put('/api/jobs/' + jS.id).set(H).send({ data: shiftData, version: r.body.version, crew: [] }); ok(r.status === 200 && r.body.crew.length === 0, 'manager removes the crew member');
  ok((await ftsBa.get('/api/jobs/' + jS.id)).status === 404, 'removed crew member loses access');
  ok((await ftsBa.get('/api/jobs')).body.every(j => j.id !== jS.id), 'and it leaves their dashboard');
  ok((await admin.delete('/api/jobs/' + jS.id).set(H)).status === 200, 'clean up crew test workbook');
  ok((await sales.post('/api/jobs').set(H).send(job('Nope'))).status === 403, 'sales cannot create');
  r = await ftsAa.post('/api/jobs').set(H).send(job('Steal', { owner_id: ftsB.id })); ok(r.status === 201 && r.body.owner_id === ftsA.id, 'FTS cannot create a workbook owned by someone else');

  const list = async a => (await a.get('/api/jobs')).body.map(j => j.ticket).sort().join(',');
  ok(await list(ftsAa) === 'T-Alpha,T-Steal', 'FTS sees only their own');
  ok(await list(ftsBa) === 'T-Bravo', 'other FTS sees only theirs');
  ok(await list(dispatcher) === 'T-Alpha,T-Bravo,T-Steal', 'dispatcher sees the whole district');
  ok(await list(managerK) === 'T-Alpha,T-Bravo,T-Steal', 'manager sees the whole district');
  ok(await list(sales) === 'T-Alpha,T-Bravo,T-Steal', 'sales sees the whole district');
  ok(await list(mgrM) === 'T-Mike', 'other district manager sees only Midland');
  ok(await list(admin) === 'T-Alpha,T-Bravo,T-Mike,T-Steal', 'admin sees everything');
  ok((await ftsBa.get('/api/jobs/' + jA.id)).status === 404, 'FTS cannot open another FTS workbook');
  ok((await mgrM.get('/api/jobs/' + jA.id)).status === 404, 'manager cannot open another district workbook');

  // editing
  const full = async (a, id) => (await a.get('/api/jobs/' + id)).body;
  let w = await full(dispatcher, jA.id); ok(w.can_edit === false && w.data.gi.lease === 'Alpha', 'dispatcher can open (print) but not edit');
  ok((await dispatcher.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version })).status === 403, 'dispatcher PUT refused');
  ok((await sales.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version })).status === 403, 'sales PUT refused');
  w = await full(managerK, jA.id); w.data.gi.rig = 'Rig 9';
  r = await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version }); ok(r.status === 200 && r.body.version === 2, 'manager edits district workbook');
  ok((await ftsAa.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version })).status === 409, 'stale save is refused (version check)');
  w = await full(ftsAa, jA.id); r = await ftsAa.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version }); ok(r.status === 200, 'FTS edits own workbook');
  w = await full(managerK, jA.id); r = await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version, owner_id: ftsB.id }); ok(r.status === 200 && r.body.owner_id === ftsB.id, 'manager reassigns tool hand within district');
  w = await full(managerK, jA.id); r = await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version, owner_id: ftsM.id }); ok(r.status === 403, 'manager cannot assign to another district\'s FTS');
  ok((await ftsAa.get('/api/jobs/' + jA.id)).status === 404, 'after reassignment the original FTS no longer sees it');
  w = await full(admin, jM.id); r = await admin.put('/api/jobs/' + jM.id).set(H).send({ data: w.data, version: w.version }); ok(r.status === 200, 'admin edits any workbook');

  // deleting workbooks
  ok((await ftsBa.delete('/api/jobs/' + jB.id).set(H)).status === 403, 'FTS cannot delete');
  ok((await dispatcher.delete('/api/jobs/' + jB.id).set(H)).status === 403, 'dispatcher cannot delete');
  ok((await mgrM.delete('/api/jobs/' + jB.id).set(H)).status === 404, 'other-district manager cannot delete');
  ok((await managerK.delete('/api/jobs/' + jB.id).set(H)).status === 200, 'manager deletes district workbook');

  // accounts: list, delete, reset
  const users = async a => (await a.get('/api/users')).body.map(u => u.username).sort().join(',');
  ok(!(await users(ftsBa)).includes('mgr.m'), 'FTS does not see other districts\' accounts');
  ok((await dispatcher.delete('/api/users/' + dispK.id).set(H)).status === 403, 'dispatcher cannot delete themselves/dispatchers');
  ok((await dispatcher.delete('/api/users/' + ftsB.id).set(H)).status === 200, 'dispatcher deletes an FTS');
  ok((await request(app).post('/api/login').set(H).send({ username: 'fts.b', password: 'temp-pass-1' })).status === 401, 'deleted account cannot sign in');
  ok((await ftsBa.get('/api/jobs')).status === 401, 'deleted account\'s open session stops working');
  ok((await managerK.delete('/api/users/' + ftsM.id).set(H)).status === 403, 'manager cannot delete another district\'s FTS');
  ok((await managerK.delete('/api/users/' + salesK.id).set(H)).status === 403, 'manager cannot delete sales');
  ok((await managerK.delete('/api/users/' + dispK.id).set(H)).status === 200, 'manager deletes a dispatcher');
  ok((await admin.delete('/api/users/' + mgrK.id).set(H)).status === 200, 'admin deletes a manager');
  ok((await managerK.get('/api/jobs')).status === 401, 'deleted manager is signed out');
  ok((await admin.post('/api/users/' + ftsM.id + '/password').set(H).send({ password: 'new-temp-9' })).status === 200, 'admin resets a password');
  ok((await ftsMa.get('/api/jobs')).status === 401, 'reset password ends the old session');
  const ftsM2 = await login('fts.m', 'new-temp-9');
  ok((await ftsM2.get('/api/me')).body.user.must_change === true, 'reset account must change its password');
  ok((await ftsM2.post('/api/me/password').set(H).send({ current: 'new-temp-9', next: 'short' })).status === 400, 'short password refused');
  ok((await ftsM2.post('/api/me/password').set(H).send({ current: 'new-temp-9', next: 'my-own-pass-1' })).status === 200, 'user changes own password');
  ok((await ftsM2.get('/api/me')).body.user.must_change === false, 'must-change cleared');
  ok((await ftsAa.put('/api/settings').set(H).send({ districts: [] })).status === 403, 'non-admin cannot change settings');

  // company name and logo
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const cur = (await admin.get('/api/settings')).body;
  ok((await admin.put('/api/settings').set(H).send({ ...cur, company: { ...cur.company, name: 'Acme Well Services', logo: png, logoW: 1, logoH: 1 } })).status === 200, 'admin sets company name and logo');
  const brand = (await request(app).get('/api/brand')).body;
  ok(brand.name === 'Acme Well Services' && brand.logo === png && !brand.remit, 'sign-in page gets name and logo only, without signing in');
  ok((await admin.put('/api/settings').set(H).send({ ...cur, company: { ...cur.company, logo: 'data:text/html;base64,PHNjcmlwdD4=' } })).status === 400, 'non-image logo refused');

  // login throttling
  const app2 = createApp(pool, { jwtSecret: 'y'.repeat(40), loginLimit: 3, publicDir: __dirname, log: quiet });
  for (let i = 0; i < 3; i++) await request(app2).post('/api/login').set(H).send({ username: 'boss', password: 'nope' });
  ok((await request(app2).post('/api/login').set(H).send({ username: 'boss', password: 'admin-pass-1' })).status === 429, 'repeated failed sign-ins are throttled');
  console.log(`api tests: ${pass} passed`);
})().catch(e => { console.error('FAILED:', e.message); process.exitCode = 1; });

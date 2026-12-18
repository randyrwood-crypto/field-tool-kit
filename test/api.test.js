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
  const app = createApp(pool, { jwtSecret: 'x'.repeat(40), production: false, loginLimit: 1000, publicDir: __dirname, log: quiet, noTimers: true, noPush: true });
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
  const mgrMuser = await mk(admin, { username: 'mgr.m', name: 'Mgr M', role: 'manager', district: 'Midland' });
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

  // finalize → approval → archive
  r = await ftsAa.post('/api/jobs').set(H).send(job('Final')); const jF = r.body;
  ok(jF.status === 'active' && jF.can_finalize && !jF.can_approve, 'new workbook is in progress; FTS can finalize, not approve');
  ok((await ftsAa.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'approve' })).status === 403, 'FTS cannot approve');
  r = await ftsAa.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'finalize' }); ok(r.status === 200 && r.body.status === 'submitted' && !r.body.can_edit, 'FTS finalizes; workbook locks for them');
  const fin = await ftsAa.get('/api/jobs/' + jF.id);
  ok((await ftsAa.put('/api/jobs/' + jF.id).set(H).send({ data: fin.body.data, version: fin.body.version })).status === 403, 'FTS cannot edit while waiting for approval');
  ok((await managerK.get('/api/jobs')).body.some(j => j.id === jF.id && j.status === 'submitted' && j.can_approve), 'district manager sees it waiting with approve rights');
  ok((await mgrM.get('/api/jobs')).body.every(j => j.id !== jF.id), 'other district manager does not');
  ok((await dispatcher.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'approve' })).status === 403, 'dispatcher cannot approve');
  ok((await managerK.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'return' })).status === 400, 'sending back needs a note');
  r = await managerK.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'return', note: 'Add day 2 costs' });
  ok(r.status === 200 && r.body.status === 'returned' && r.body.status_log.at(-1).note === 'Add day 2 costs' && r.body.status_log.at(-1).by_name === 'Mgr K', 'manager sends it back with a note');
  ok((await ftsAa.get('/api/jobs/' + jF.id)).body.can_edit, 'FTS can edit again after it is sent back');
  await ftsAa.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'finalize' });
  r = await managerK.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'approve' }); ok(r.status === 200 && r.body.status === 'billing', 'manager approves — archived and sent to billing');
  r = await managerK.get('/api/jobs/' + jF.id); ok(!r.body.can_edit && r.body.can_reopen && r.body.can_reassign, 'archived: read-only, manager can reopen and reassign');
  ok((await managerK.put('/api/jobs/' + jF.id).set(H).send({ data: r.body.data, version: r.body.version })).status === 403, 'nobody edits an archived workbook without reopening');
  ok((await ftsAa.get('/api/jobs')).body.some(j => j.id === jF.id && j.status === 'billing'), 'FTS can still pull their archived workbook');
  ok((await ftsBa.get('/api/jobs/' + jF.id)).status === 404, 'other FTS cannot');
  ok((await ftsAa.patch(`/api/jobs/${jF.id}/assign`).set(H).send({ crew: [ftsB.id] })).status === 403, 'FTS cannot reassign an archived workbook');
  r = await managerK.patch(`/api/jobs/${jF.id}/assign`).set(H).send({ owner_id: ftsB.id, crew: [ftsA.id] });
  ok(r.status === 200 && r.body.owner_id === ftsB.id && r.body.crew[0] === ftsA.id && r.body.status === 'billing', 'manager reassigns people on an archived workbook');
  ok((await ftsBa.get('/api/jobs/' + jF.id)).status === 200, 'newly assigned FTS can pull it from the archive');
  r = await managerK.post(`/api/jobs/${jF.id}/status`).set(H).send({ action: 'reopen' }); ok(r.status === 200 && r.body.status === 'active', 'manager reopens it');

  // attachments
  const up = (a, name, buf) => a.post(`/api/jobs/${jF.id}/files`).set(H).set('Content-Type', 'application/octet-stream').set('X-Filename', encodeURIComponent(name)).set('X-File-Type', 'application/pdf').send(buf);
  r = await up(managerK, 'Procedure 1.pdf', Buffer.from('%PDF-1.4 test procedure')); ok(r.status === 201 && r.body.name === 'Procedure 1.pdf' && r.body.size === 23, 'manager attaches a procedure');
  const fid = r.body.id;
  r = await ftsBa.get(`/api/jobs/${jF.id}/files`); ok(r.status === 200 && r.body.length === 1 && !r.body[0].can_remove, 'FTS on the job sees it, cannot remove the manager’s file');
  r = await ftsBa.get(`/api/jobs/${jF.id}/files/${fid}`).buffer(true).parse((res, cb) => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  ok(r.status === 200 && r.body.toString() === '%PDF-1.4 test procedure' && /attachment/.test(r.headers['content-disposition']), 'FTS downloads it');
  ok((await ftsMa.get(`/api/jobs/${jF.id}/files`)).status === 404, 'FTS not on the job cannot list files');
  ok((await dispatcher.post(`/api/jobs/${jF.id}/files`).set(H).set('X-Filename', 'x.txt').send(Buffer.from('x'))).status === 403, 'dispatcher cannot attach');
  r = await up(ftsBa, 'photo.jpg', Buffer.from('jpegdata')); ok(r.status === 201 && r.body.can_remove, 'FTS on the job can attach and remove their own file');
  ok((await ftsBa.delete(`/api/jobs/${jF.id}/files/${fid}`).set(H)).status === 403, 'FTS cannot remove the manager’s file');
  ok((await managerK.delete(`/api/jobs/${jF.id}/files/${r.body.id}`).set(H)).status === 200, 'manager can remove any file');
  ok((await managerK.get('/api/jobs/' + jF.id)).body.file_count === 1, 'file count shown on the workbook');

  // days worked stay with the people who worked them
  const iso = k => { const d = new Date(); d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
  const wj = job('Work days'); wj.data.mods.daily = true; wj.data.daily = { start: '', days: [{ date: iso(1), costs: [] }, { date: iso(0), costs: [] }] };
  r = await ftsAa.post('/api/jobs').set(H).send(wj); const jW = r.body;
  ok(r.body.work_summary.length === 1 && r.body.work_summary[0].days === 2, 'lead is credited the days in the daily reports');
  r = await managerK.patch(`/api/jobs/${jW.id}/assign`).set(H).send({ owner_id: ftsB.id, crew: [] });
  ok(r.body.owner_id === ftsB.id && r.body.work_summary.length === 1 && r.body.work_summary[0].id === ftsA.id, 'reassigning does not move days already worked');
  const wd = r.body.data; wd.daily.days.push({ date: iso(-1) > iso(0) ? iso(0) : iso(0), costs: [] }); wd.daily.days = [{ date: iso(2), costs: [] }, ...wd.daily.days.slice(0, 2)];
  r = await ftsBa.put('/api/jobs/' + jW.id).set(H).send({ data: wd, version: r.body.version });
  const ws = Object.fromEntries(r.body.work_summary.map(x => [x.id, x.days]));
  ok(r.status === 200 && ws[ftsA.id] === 2 && ws[ftsB.id] === 1, 'a new day goes to the person now on the job; the old days stay with the first supervisor');
  const ua = (await managerK.get('/api/utilization?today=' + iso(0))).body.rows, ra = ua.find(x => x.id === ftsA.id), rb = ua.find(x => x.id === ftsB.id);
  const inMonth = d => d.slice(0, 7) === iso(0).slice(0, 7);
  ok(ra.daysWorked >= [iso(1), iso(0)].filter(inMonth).length && rb.daysWorked >= [iso(2)].filter(inMonth).length, 'utilization counts each person’s own days');
  ok((await admin.delete('/api/jobs/' + jW.id).set(H)).status === 200, 'clean up work-days workbook');

  // tool inventory
  const dispKa = await login('disp.k', 'temp-pass-1');
  r = await dispKa.post('/api/tools').set(H).send({ serial: 'J-4471', name: 'Jar, accelerator 3-1/8"', catalog_id: 'T010', od: '3.125' }); const jar = r.body;
  ok(r.status === 201 && jar.district === 'Kilgore' && jar.status === 'available', 'dispatcher adds a tool to the district register');
  ok((await dispKa.post('/api/tools').set(H).send({ serial: 'j-4471', name: 'dup' })).status === 409, 'serial numbers are unique');
  ok((await ftsAa.post('/api/tools').set(H).send({ serial: 'X1', name: 'x' })).status === 403, 'FTS cannot add tools');
  const os = (await dispKa.post('/api/tools').set(H).send({ serial: 'OS-12', name: 'Overshot 3-3/4"', catalog_id: 'T020' })).body;
  ok((await ftsMa.get('/api/tools')).body.every(t => t.district !== 'Kilgore'), 'other districts do not see the register');
  const tj1 = (await ftsAa.post('/api/jobs').set(H).send(job('Tools 1'))).body, tj2 = (await ftsBa.post('/api/jobs').set(H).send(job('Tools 2'))).body;
  r = await ftsAa.post(`/api/jobs/${tj1.id}/tools/checkout`).set(H).send({ tool_ids: [jar.id, os.id] }); ok(r.status === 200 && r.body.results.every(x => x.ok), 'FTS checks tools out to their workbook');
  r = await ftsBa.post(`/api/jobs/${tj2.id}/tools/checkout`).set(H).send({ tool_ids: [jar.id] }); ok(r.status === 200 && !r.body.results[0].ok && /already on another job/.test(r.body.results[0].error), 'a tool on one job cannot be checked out to another');
  ok((await ftsMa.post(`/api/jobs/${tj1.id}/tools/checkout`).set(H).send({ tool_ids: [jar.id] })).status === 404, 'FTS not on the workbook cannot move its tools');
  ok((await dispKa.get('/api/tools')).body.find(t => t.id === jar.id).job.id === tj1.id, 'register shows which workbook the tool is on');
  ok((await dispKa.patch('/api/tools/' + jar.id).set(H).send({ status: 'available' })).status === 400, 'a tool on a job cannot be made available by hand');
  ok((await managerK.delete('/api/jobs/' + tj1.id).set(H)).status === 400, 'a workbook with tools still out cannot be deleted');
  r = await ftsAa.post(`/api/jobs/${tj1.id}/tools/checkin`).set(H).send({ items: [{ tool_id: jar.id, action: 'return' }, { tool_id: os.id, action: 'lost', note: 'Left in hole at 8,450 ft' }] });
  ok(r.body.results.every(x => x.ok), 'tools checked in: one returned, one lost in hole');
  let tl = (await dispKa.get('/api/tools')).body; ok(tl.find(t => t.id === jar.id).status === 'inspection' && tl.find(t => t.id === os.id).status === 'lost', 'returned tool goes to inspection; lost tool is marked lost');
  ok((await ftsBa.post(`/api/jobs/${tj2.id}/tools/checkout`).set(H).send({ tool_ids: [jar.id] })).body.results[0].ok === false, 'a tool in inspection cannot go out');
  r = await dispKa.patch('/api/tools/' + jar.id).set(H).send({ status: 'available', note: 'Inspected, passed' }); ok(r.status === 200 && r.body.status === 'available', 'dispatcher passes inspection — available again');
  ok((await ftsBa.post(`/api/jobs/${tj2.id}/tools/checkout`).set(H).send({ tool_ids: [jar.id] })).body.results[0].ok, 'and it can go to the next job');
  r = await dispKa.get(`/api/tools/${jar.id}/history`); ok(r.status === 200 && r.body.totals.jobs === 2 && r.body.events.some(e => e.action === 'inspected'), 'tool history lists every job and event');
  r = await ftsAa.get(`/api/jobs/${tj1.id}/tools`); ok(r.body.tools.length === 2 && r.body.tools.some(t => t.end === 'lost'), 'workbook shows its tools and what happened to them');

  // price book and billing
  ok((await managerK.put('/api/pricebook').set(H).send({ items: [] })).status === 403, 'managers cannot change the price book');
  const billA = await mk(admin, { username: 'bill.a', name: 'Bill A', role: 'billing' }); const bill = await login('bill.a', 'temp-pass-1');
  ok(billA.district === '', 'billing accounts are company-wide');
  r = await bill.put('/api/pricebook').set(H).send({ defaultAccount: '4000 Field Services', terms: 'Net 30', prefix: 'INV-', nextInvoice: 5001,
    items: [{ code: 'JAR-318', description: 'Jar, accelerator 3-1/8"', type: 'rental', price: 1800, add_price: 900, account: '4100 Tool Rental', taxable: true, catalog: 'T010' },
            { code: 'OS-375', description: 'Overshot 3-3/4"', type: 'rental', price: 500, add_price: 250, lih_price: 6500, account: '4100 Tool Rental', taxable: true, catalog: 'T020' }] });
  ok(r.status === 200 && r.body.items.length === 2, 'billing sets up the price book with revenue accounts');
  await pool.query(`UPDATE tool_events SET at = at - interval '4 days' WHERE job_id = $1 AND action = 'checkout'`, [tj1.id]);   // the tools went out four days before they came back
  r = await ftsAa.get(`/api/jobs/${tj1.id}/tool-charges`); const jarLine = r.body.lines.find(l => l.tool_id === jar.id);
  ok(jarLine && jarLine.addDays === '4' && jarLine.start < jarLine.stop, 'rental days come from the check-out and check-in dates');
  r = await ftsAa.get(`/api/jobs/${tj1.id}/tool-charges`); ok(r.body.lines.length === 3 && r.body.lines.some(l => l.kind === 'lost' && l.min === '6500'), 'tool charges come from the register and price book (rental + lost in hole)');
  const tc = (await ftsAa.get('/api/jobs/' + tj1.id)).body; tc.data.ft = { v: 2, taxRate: '8.25', lines: r.body.lines };
  await ftsAa.put('/api/jobs/' + tj1.id).set(H).send({ data: tc.data, version: tc.version });
  ok((await bill.get('/api/jobs/' + tj1.id)).status === 404, 'billing does not see workbooks still in the field');
  await ftsAa.post(`/api/jobs/${tj1.id}/status`).set(H).send({ action: 'finalize' });
  r = await managerK.post(`/api/jobs/${tj1.id}/status`).set(H).send({ action: 'approve' }); ok(r.body.status === 'billing' && r.body.invoice_summary && r.body.invoice_summary.sync === 'draft', 'approval sends it to billing with a draft invoice');
  r = await bill.get('/api/invoices'); ok(r.status === 200 && r.body.some(i => i.id === tj1.id && i.status === 'billing'), 'billing sees it in the queue');
  ok((await managerK.get('/api/invoices')).status === 403, 'managers do not get the billing queue');
  r = await bill.get(`/api/jobs/${tj1.id}/invoice`); const inv = r.body.invoice;
  ok(inv.lines.length === 3 && inv.lines.every(l => l.account === '4100 Tool Rental') && r.body.totals.total === (await bill.get('/api/jobs/' + tj1.id)).body.amount, 'draft invoice copies the ticket, with revenue accounts, and matches the ticket total');
  inv.lines.push({ item: 'MISC', desc: 'Fuel surcharge', qty: 1, rate: 75, account: '', taxable: false });
  r = await bill.put(`/api/jobs/${tj1.id}/invoice`).set(H).send({ invoice: inv }); ok(r.status === 200 && r.body.invoice.lines.length === 4, 'billing edits the draft');
  ok((await managerK.post(`/api/jobs/${tj1.id}/status`).set(H).send({ action: 'invoice' })).status === 403, 'managers cannot finalize invoices');
  r = await bill.post(`/api/jobs/${tj1.id}/status`).set(H).send({ action: 'invoice' }); ok(r.status === 200 && r.body.status === 'invoiced' && r.body.invoice_summary.number === 'INV-5001', 'billing finalizes the invoice: numbered, workbook marked invoiced');
  ok(r.body.archived === true, 'an invoiced workbook goes to the archive by itself');
  ok((await ftsAa.post(`/api/jobs/${tj1.id}/archive`).set(H).send({ archived: false })).status === 403, 'supervisors cannot move workbooks in or out of the archive');
  r = await bill.post(`/api/jobs/${tj1.id}/archive`).set(H).send({ archived: false }); ok(r.status === 200 && r.body.archived === false && r.body.status === 'invoiced', 'billing brings an invoiced workbook back to the dashboard (still invoiced)');
  ok((await managerK.get('/api/jobs')).body.find(j => j.id === tj1.id).archived === false, 'it shows as not archived in the list');
  r = await managerK.post(`/api/jobs/${tj1.id}/archive`).set(H).send({ archived: true }); ok(r.status === 200 && r.body.archived === true, 'a manager re-archives it');
  const tjA = (await ftsAa.post('/api/jobs').set(H).send(job('Archive by hand'))).body;
  r = await managerK.post(`/api/jobs/${tjA.id}/archive`).set(H).send({ archived: true }); ok(r.status === 200 && r.body.archived && r.body.can_archive, 'a manager archives an unbilled workbook by hand');
  await managerK.post(`/api/jobs/${tjA.id}/archive`).set(H).send({ archived: false }); await admin.delete('/api/jobs/' + tjA.id).set(H);
  ok((await bill.put(`/api/jobs/${tj1.id}/invoice`).set(H).send({ invoice: inv })).status === 403, 'a finalized invoice is locked');
  ok((await managerK.post(`/api/jobs/${tj1.id}/status`).set(H).send({ action: 'reopen' })).status === 403, 'managers cannot reopen an invoiced workbook');
  // billing returns a workbook to the manager
  await ftsBa.post(`/api/jobs/${tj2.id}/tools/checkin`).set(H).send({ items: [{ tool_id: jar.id, action: 'return' }] });
  await ftsBa.post(`/api/jobs/${tj2.id}/status`).set(H).send({ action: 'finalize' }); await managerK.post(`/api/jobs/${tj2.id}/status`).set(H).send({ action: 'approve' });
  ok((await bill.post(`/api/jobs/${tj2.id}/status`).set(H).send({ action: 'return_billing' })).status === 400, 'returning to the manager needs a note');
  r = await bill.post(`/api/jobs/${tj2.id}/status`).set(H).send({ action: 'return_billing', note: 'PO number missing' }); ok(r.body.status === 'submitted', 'billing returns it to the manager’s approval queue');
  ok((await ftsBa.post(`/api/jobs/${tj2.id}/tools/checkout`).set(H).send({ tool_ids: [jar.id] })).status === 403, 'no tool moves on a finalized workbook');
  ok((await admin.delete('/api/jobs/' + tj1.id).set(H)).status === 200 && (await admin.delete('/api/jobs/' + tj2.id).set(H)).status === 200, 'clean up tool and billing workbooks');

  // field ticket stamp template
  const sj = (await ftsAa.post('/api/jobs').set(H).send(job('Stamped'))).body, sw = (await ftsAa.get('/api/jobs/' + sj.id)).body;
  sw.data.gi.customer = 'Pine Ridge Oil'; sw.data.ft = { ...(sw.data.ft || {}), stamp: { required: true, title: 'PINE RIDGE OIL', lines: [{ k: 'AFE #', v: '24-117' }, { k: 'GL code', v: '8100' }] }, sign: { img: 'data:image/png;base64,iVBORw0KGgo=', name: 'J. Doe', date: '2026-12-13' } };
  await ftsAa.put('/api/jobs/' + sj.id).set(H).send({ data: sw.data, version: sw.version });
  r = await managerK.get('/api/stamp-template?customer=pine ridge oil'); ok(r.body.lines.length === 2 && r.body.lines[0].k === 'AFE #' && !('v' in r.body.lines[0]) && r.body.title === 'PINE RIDGE OIL', 'the last stamp for a customer can be reused (coding only, not the entries)');
  ok((await managerK.get('/api/stamp-template?customer=Pine Ridge Oil&not=' + sj.id)).body.lines.length === 0, 'not from the same workbook');
  ok((await mgrM.get('/api/stamp-template?customer=Pine Ridge Oil')).body.lines.length === 0, 'only from workbooks you can see');
  ok((await ftsAa.get('/api/jobs/' + sj.id)).body.data.ft.sign.name === 'J. Doe', 'the signature is kept with the workbook');
  await admin.delete('/api/jobs/' + sj.id).set(H);

  // company asset list: serial lookup
  const arow = (serial, extra) => ({ serial, description: 'SUB, CROSSOVER, 2-3/8" PH6 BOX X 2-3/8" IF PIN', location: 'Kilgore, TX - Fishing & Rental', region: 'Lower 48', book: 'Fishing L48', category: 'Subs - Crossover', line_item: 'Thru 2-7/8" Connections', basis: 'First Day / Add Day', rate1: 135, rate2: 93.75, notes: '', ...extra });
  ok((await managerK.post('/api/assets/import').set(H).send({ first: true, last: true, rows: [arow('X1')] })).status === 403, 'only an admin loads the asset list');
  r = await admin.post('/api/assets/import').set(H).send({ first: true, rows: [arow(' 0031 '), arow('a38755', { description: 'BUSHING TOP', rate1: 850, rate2: 550 }), arow('0031')] }); ok(r.body.imported === 2, 'first batch loads (serials trimmed, duplicates skipped)');
  r = await admin.post('/api/assets/import').set(H).send({ last: true, file: 'YJ_Asset_list.xlsx', rows: [arow('01349', { basis: '', rate1: null, rate2: null, notes: 'NOT PRICED' })] }); ok(r.body.meta.count === 3 && r.body.meta.version, 'last batch finishes the import');
  r = await ftsAa.get('/api/assets/lookup/a38755'); ok(r.status === 200 && r.body.description === 'BUSHING TOP' && r.body.rate1 === 850 && r.body.rate2 === 550, 'a supervisor looks up a serial (any case)');
  ok((await ftsAa.get('/api/assets/lookup/nope')).status === 404, 'unknown serial');
  ok((await ftsAa.get('/api/assets/search?q=01')).body.map(x => x.serial).join() === '01349' && (await ftsAa.get('/api/assets/search?q=a3')).body.length === 1, 'serial search by prefix');
  r = await ftsAa.get('/api/assets/all'); ok(r.body.rows.length === 3 && r.body.cols[0] === 'serial' && r.body.version === (await ftsAa.get('/api/assets/meta')).body.version, 'the whole list downloads for offline use');
  await admin.post('/api/assets/import').set(H).send({ first: true, last: true, rows: [arow('ZZ9')] }); ok((await ftsAa.get('/api/assets/meta')).body.count === 1, 'a new import replaces the list');

  // revenue turned in, per district
  const rev0 = (await managerK.get('/api/revenue')).body; const jR = (await ftsAa.post('/api/jobs').set(H).send(job('Revenue'))).body; await ftsAa.post(`/api/jobs/${jR.id}/status`).set(H).send({ action: 'finalize' });
  r = await managerK.get('/api/revenue'); const kRev = r.body.districts.find(d => d.district === 'Kilgore');
  ok(r.status === 200 && r.body.current && kRev && kRev.count === rev0.districts.find(d => d.district === 'Kilgore').count + 1 && kRev.amount === jR.amount, 'a finalized workbook counts as revenue turned in, this month, for its district');
  ok(r.body.districts.some(d => d.district === 'Midland') && Math.abs(r.body.total - r.body.districts.reduce((a, d) => a + d.amount, 0)) < 0.01, 'every district listed, with a company total');
  ok((await dispatcher.get('/api/revenue')).body.districts.every(d => d.district === 'Kilgore'), 'dispatchers see their own district');
  ok((await ftsAa.get('/api/revenue')).status === 403, 'supervisors do not see revenue');
  const mNow = new Date().toISOString().slice(0, 7), y = mNow.slice(0, 4);
  r = await managerK.get('/api/revenue/year?year=' + y); ok(r.status === 200 && r.body.months.length === Number(mNow.slice(5)) && r.body.districts.find(d => d.district === 'Kilgore').months[mNow.slice(5)].amount === kRev.amount && r.body.years[0] === y, 'the year report has every month by district, recallable later');
  const ud = (await managerK.get('/api/utilization')).body.districts.find(d => d.district === 'Kilgore'), yd = (await managerK.get('/api/utilization/year?year=' + y)).body.districts.find(d => d.district === 'Kilgore');
  ok(ud.revMonth === kRev.amount && ud.revYtd >= kRev.amount && yd.revMonths[mNow.slice(5)] === kRev.amount && yd.revYtd === ud.revYtd, 'utilization shows each district\u2019s revenue for the month and year to date');
  r = await managerK.get(`/api/revenue?month=${y - 1}-06`); ok(r.status === 200 && r.body.month === `${y - 1}-06` && !r.body.current && r.body.total === 0, 'a past month can be pulled up');
  await managerK.post(`/api/jobs/${jR.id}/status`).set(H).send({ action: 'return', note: 'x' }); ok((await managerK.get('/api/revenue')).body.districts.find(d => d.district === 'Kilgore').count === kRev.count - 1, 'sent back = no longer turned in'); await admin.delete('/api/jobs/' + jR.id).set(H);

  // alerts: a supervisor has not opened an open workbook for 24 hours
  const jS2 = (await ftsAa.post('/api/jobs').set(H).send(job('Quiet one'))).body;
  await pool.query(`UPDATE jobs SET last_open_at = now() - interval '30 hours', created_at = now() - interval '40 hours' WHERE id = $1`, [jS2.id]);
  await pool.query(`UPDATE jobs SET last_open_at = now() WHERE id <> $1`, [jS2.id]);
  let n = await app.locals.staleCheck(); ok(n === 1, 'one workbook has had no activity for 24 hours');
  const notes = async a => (await a.get('/api/notifications')).body;
  ok((await notes(ftsAa)).items.some(x => x.kind === 'stale' && x.job_id === jS2.id && /No activity for 30 hours/.test(x.title)), 'the supervisor is told');
  ok((await notes(dispatcher)).items.some(x => x.job_id === jS2.id) && (await notes(managerK)).items.some(x => x.job_id === jS2.id), 'the district dispatcher and manager are told');
  ok(!(await notes(mgrM)).items.some(x => x.job_id === jS2.id) && !(await notes(ftsBa)).items.some(x => x.job_id === jS2.id), 'other districts and other supervisors are not');
  ok(await app.locals.staleCheck() === 0, 'no repeat alert straight away');
  ok(await app.locals.staleCheck(new Date(Date.now() + 25 * 3600e3)) >= 1, 'it repeats after another 24 hours without activity');
  await ftsAa.get('/api/jobs/' + jS2.id); ok(await app.locals.staleCheck() === 0, 'opening the workbook resets the clock');
  r = await notes(ftsAa); ok(r.unread >= 1, 'alerts show as unread');
  await ftsAa.post('/api/notifications/read').set(H).send({}); ok((await notes(ftsAa)).unread === 0, 'mark all read');
  r = await ftsAa.get('/api/push/key'); ok(r.status === 200 && typeof r.body.key === 'string' && r.body.key.length > 40, 'push key available for this device to subscribe');
  ok((await ftsAa.post('/api/push/subscribe').set(H).send({ subscription: { endpoint: 'http://x' } })).status === 400, 'bad push subscriptions are refused');
  ok((await ftsAa.post('/api/push/subscribe').set(H).send({ subscription: { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'k', auth: 'a' } } })).body.ok, 'a device subscribes for push');
  await admin.delete('/api/jobs/' + jS2.id).set(H);

  // utilization
  r = await managerK.get('/api/utilization?today=2026-12-02'); ok(r.status === 200 && r.body.rows.some(x => x.district === 'Kilgore') && r.body.rows.some(x => x.district === 'Midland') && r.body.districts.length === 2, 'manager sees utilization for every district');
  ok(r.body.rows.filter(x => x.can_edit).every(x => x.district === 'Kilgore') && r.body.rows.some(x => x.can_edit), 'but can only correct days in their own district');
  r = await dispatcher.get('/api/utilization?today=2026-12-02'); ok(r.body.rows.every(x => x.district === 'Kilgore') && r.body.districts.length === 1, 'dispatchers see their own district');
  r = await ftsAa.get('/api/utilization?today=2026-12-02'); ok(r.body.rows.length === 1 && r.body.rows[0].id === ftsA.id, 'FTS sees only their own');
  ok((await admin.get('/api/utilization')).body.rows.some(x => x.district === 'Midland'), 'admin sees every district');
  // changing a daily report date moves the hand's worked day with it (utilization)
  { const base = job('DateMove'); let j = (await ftsBa.post('/api/jobs').set(H).send(base)).body;
    const days0 = { days: [{ date: '2026-10-03', acts: [], costs: [] }, { date: '2026-10-04', acts: [], costs: [] }] };
    j = (await ftsBa.put('/api/jobs/' + j.id).set(H).send({ data: { ...base.data, mods: { ...base.data.mods, daily: true }, daily: days0 }, version: j.version })).body;
    const wd = async () => (await managerK.get(`/api/people/${ftsB.id}/days?month=2026-10&today=2026-12-10`)).body.days.filter(d => d.worked).map(d => d.date);
    let w = await wd(); ok(w.includes('2026-10-03') && w.includes('2026-10-04'), 'report days count as worked days');
    const days1 = { days: [{ date: '2026-10-02', acts: [], costs: [] }, { date: '2026-10-04', acts: [], costs: [] }] };
    r = await ftsBa.put('/api/jobs/' + j.id).set(H).send({ data: { ...base.data, mods: { ...base.data.mods, daily: true }, daily: days1 }, version: j.version }); ok(r.status === 200, 'date change saved');
    w = await wd(); ok(w.includes('2026-10-02') && !w.includes('2026-10-03') && w.includes('2026-10-04'), 'utilization follows the changed report date');
    ok((await admin.delete('/api/jobs/' + j.id).set(H)).status < 300, 'cleanup'); }
  // FTS status: automatic from workbooks, manual time out set by the district's manager or dispatcher
  { const T = '2026-12-02', st = async (who, id) => (await who.get('/api/utilization?today=' + T)).body.rows.find(x => x.id === id);
    let x = await st(managerK, ftsA.id); ok(['in', 'available'].includes(x.status) && x.statusLabel && !x.out && x.can_status, 'status is automatic until someone marks the hand out');
    ok([403, 404].includes((await ftsAa.put(`/api/people/${ftsB.id}/status`).set(H).send({ status: 'pto', from: T })).status), 'an FTS cannot change a status');
    ok([403, 404].includes((await managerK.put(`/api/people/${ftsM.id}/status`).set(H).send({ status: 'pto', from: T })).status), 'a manager cannot change another district’s hand');
    ok((await dispatcher.put(`/api/people/${ftsA.id}/status`).set(H).send({ status: 'other', from: T })).status === 400, 'other needs a note');
    ok((await dispatcher.put(`/api/people/${ftsA.id}/status`).set(H).send({ status: 'pto', from: '2026-12-05', to: '2026-12-01' })).status === 400, 'last day cannot be before the first');
    ok((await dispatcher.put(`/api/people/${ftsA.id}/status`).set(H).send({ status: 'pto', from: '2026-12-01', to: '2026-12-04', note: 'Vacation' })).status === 200, 'dispatcher marks a hand on PTO');
    x = await st(managerK, ftsA.id); ok(x.status === 'pto' && x.statusLabel === 'PTO' && x.out.note === 'Vacation' && x.out.by_name, 'PTO shows as the status, with dates and who set it');
    x = (await managerK.get('/api/utilization?today=2026-12-05')).body.rows.find(r => r.id === ftsA.id); ok(!x.out && ['in', 'available'].includes(x.status), 'after the last day out the status goes back to automatic');
    ok((await managerK.put(`/api/people/${ftsA.id}/status`).set(H).send({ status: 'sick', from: '2026-12-10' })).status === 200, 'manager can schedule time out ahead');
    x = await st(managerK, ftsA.id); ok(!x.out && x.upcoming && x.upcoming.label === 'Sick', 'time out ahead shows as upcoming, status stays automatic');
    ok((await admin.put(`/api/people/${ftsA.id}/status`).set(H).send({ status: '' })).status === 200 && !(await st(managerK, ftsA.id)).upcoming, 'clearing puts the hand back to automatic');
    ok((await managerK.get('/api/utilization?today=2026-12-02&month=2026-11')).body.rows.every(r => !r.can_status && r.out === undefined), 'past months carry no status');
  }
  // correcting days worked (November: the test workbooks start on the 20th)
  const U = (a, m = '2026-11') => a.get(`/api/utilization?today=2026-12-10&month=${m}`);
  const base = (await U(managerK)).body.rows.find(x => x.id === ftsA.id);
  ok(base.can_edit === true && base.daysWorked === 11, 'past month utilization is worked out on demand (Nov 20–30)');
  ok((await U(ftsAa)).body.rows[0].can_edit === false, 'supervisors cannot correct their own days');
  r = await managerK.get(`/api/people/${ftsA.id}/days?month=2026-11&today=2026-12-10`); ok(r.status === 200 && r.body.days.length === 30 && !r.body.days.some(d => d.future), 'month view lists every day');
  const jobDay = r.body.days.find(d => d.worked && d.jobs.length), freeDay = r.body.days.find(d => !d.worked);
  r = await managerK.put(`/api/people/${ftsA.id}/days`).set(H).send({ month: '2026-11', today: '2026-12-10', changes: [{ date: freeDay.date, worked: true, note: 'Yard / shop' }, { date: jobDay.date, worked: false, note: 'Sick' }] });
  ok(r.status === 200 && r.body.days.find(d => d.date === freeDay.date).worked && r.body.days.find(d => d.date === freeDay.date).adj.note === 'Yard / shop' && !r.body.days.find(d => d.date === jobDay.date).worked, 'manager adds a day and takes one off, with reasons');
  const after = (await U(managerK)).body.rows.find(x => x.id === ftsA.id);
  ok(after.daysWorked === base.daysWorked && after.adjusted === 2, 'utilization counts the corrections');
  r = await managerK.get('/api/utilization/year?year=2026&today=2026-12-10'); const yr = r.body.rows.find(x => x.id === ftsA.id);
  ok(r.status === 200 && r.body.months.length === 12 && yr.months['11'].days === 11 && yr.months['10'].days === 0 && r.body.years[0] === '2026', 'year tally lists every month');
  ok((await managerK.put(`/api/people/${ftsA.id}/days`).set(H).send({ today: '2026-12-10', changes: [{ date: '2026-12-11', worked: true }] })).status === 400, 'future days cannot be set');
  // borrowing a supervisor from another district: their days count for the district they worked in
  const before = (await U(managerK, '2026-10')).body.districts;
  ok(before.length === 2 && before.find(d => d.district === 'Kilgore').days === 0, 'manager sees every district total');
  ok((await managerK.get('/api/users')).body.some(x => x.id === ftsM.id && !x.can_manage), 'manager can see (not manage) supervisors in other districts');
  const bj = job('Borrow', { owner_id: ftsA.id, crew: [ftsM.id] }); Object.assign(bj.data.gi, { start: '2026-10-05', end: '2026-10-09' });
  r = await managerK.post('/api/jobs').set(H).send(bj); const tjB = r.body;
  ok(r.status === 201 && tjB.crew.includes(ftsM.id) && tjB.district === 'Kilgore', 'manager borrows a Midland supervisor onto a Kilgore workbook');
  ok((await ftsMa.get('/api/jobs/' + tjB.id)).status === 200, 'the borrowed supervisor can open it');
  const kd = (await U(managerK, '2026-10')).body.districts.find(d => d.district === 'Kilgore'), md = (await U(admin, '2026-10')).body.districts.find(d => d.district === 'Midland');
  ok(kd.borrowed.some(b => b.id === ftsM.id && b.days === 5) && kd.days === 10 && kd.borrowedDays === 5, 'the borrowed days count for Kilgore, the district worked in');
  ok(md.lent === 5 && md.days === 0, 'Midland shows the days its supervisor worked elsewhere');
  ok((await U(ftsMa, '2026-10')).body.rows[0].byDistrict.Kilgore === 5, 'the supervisor\u2019s own row shows where the days were worked');
  ok((await U(ftsMa)).body.districts.length === 0, 'supervisors do not get district totals');
  const yr2 = (await managerK.get('/api/utilization/year?year=2026&today=2026-12-10')).body; ok(yr2.districts.length === 2 && yr2.districts.find(d => d.district === 'Kilgore').months['10'].borrowedDays === 5, 'year tally has district totals per month');
  await admin.delete('/api/jobs/' + tjB.id).set(H);
  ok((await ftsAa.put(`/api/people/${ftsA.id}/days`).set(H).send({ today: '2026-12-10', changes: [{ date: freeDay.date, worked: true }] })).status === 403, 'supervisors cannot change days');
  ok((await dispatcher.put(`/api/people/${ftsA.id}/days`).set(H).send({ today: '2026-12-10', changes: [{ date: freeDay.date, worked: true }] })).status === 403, 'dispatchers cannot change days');
  ok((await managerK.get(`/api/people/${ftsM.id}/days`)).status === 404, 'managers cannot see other districts\u2019 supervisors');
  await managerK.put(`/api/people/${ftsA.id}/days`).set(H).send({ month: '2026-11', today: '2026-12-10', changes: [{ date: freeDay.date, worked: null }, { date: jobDay.date, worked: null }] });
  ok((await U(managerK)).body.rows.find(x => x.id === ftsA.id).adjusted === 0, 'clearing a correction goes back to what the workbooks say');
  ok((await admin.delete('/api/jobs/' + jF.id).set(H)).status === 200 && (await admin.get(`/api/jobs/${jF.id}/files`)).status === 404, 'deleting a workbook removes its files');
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
  // dispatch log: the district's dispatcher fills it in at load-out, but cannot change the rest of the workbook
  { ok(w.can_dispatch === true, 'dispatcher can fill in the dispatch log');
    const d2 = JSON.parse(JSON.stringify(w.data));
    d2.dl = { callAt: '2026-12-18T07:30', tools: [{ q: '1', sn: 'PS-210', desc: 'Power swivel', od: '4.5', i1: 'AR' }] };
    d2.gi.rig = 'Rig 7 (from dispatch)'; d2.ft = { lines: [{ desc: 'sneaky line', q: '1', min: '9999' }] }; d2.gi.customer = w.data.gi.customer;
    r = await dispatcher.put('/api/jobs/' + jA.id).set(H).send({ data: d2, version: w.version });
    ok(r.status === 200, 'dispatcher saves the dispatch log');
    const w2 = await full(admin, jA.id);
    ok(w2.data.dl && w2.data.dl.tools[0].sn === 'PS-210' && w2.data.gi.rig === 'Rig 7 (from dispatch)', 'dispatch log and its header fields (shared with job setup) are saved');
    ok(JSON.stringify(w2.data.ft) === JSON.stringify(w.data.ft), 'the rest of the workbook is not changed by a dispatcher');
    ok((await dispatcher.put('/api/jobs/' + jA.id).set(H).send({ data: w2.data, version: w2.version, crew: [ftsB.id] })).status === 403, 'dispatcher cannot change the crew');
    w = await full(dispatcher, jA.id); }
  ok((await sales.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version })).status === 403, 'sales PUT refused');
  w = await full(managerK, jA.id); w.data.gi.rig = 'Rig 9';
  r = await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version }); ok(r.status === 200 && r.body.version === w.version + 1, 'manager edits district workbook');
  ok((await ftsAa.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version })).status === 409, 'stale save is refused (version check)');
  w = await full(ftsAa, jA.id); r = await ftsAa.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version }); ok(r.status === 200, 'FTS edits own workbook');
  w = await full(managerK, jA.id); r = await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version, owner_id: ftsB.id }); ok(r.status === 200 && r.body.owner_id === ftsB.id, 'manager reassigns tool hand within district');
  w = await full(managerK, jA.id); r = await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version, owner_id: ftsM.id }); ok(r.status === 200 && r.body.owner_id === ftsM.id && r.body.district === 'Kilgore', 'manager can borrow another district\'s FTS as lead (the workbook stays in Kilgore)');
  w = await full(managerK, jA.id); r = await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version, owner_id: ftsB.id }); ok(r.status === 200 && r.body.owner_id === ftsB.id, 'and give it back');
  w = await full(managerK, jA.id); ok((await managerK.put('/api/jobs/' + jA.id).set(H).send({ data: w.data, version: w.version, owner_id: mgrMuser.id })).status === 403, 'manager cannot make another district\'s manager the lead');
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
  const app2 = createApp(pool, { jwtSecret: 'y'.repeat(40), loginLimit: 3, publicDir: __dirname, log: quiet, noTimers: true, noPush: true });
  for (let i = 0; i < 3; i++) await request(app2).post('/api/login').set(H).send({ username: 'boss', password: 'nope' });
  ok((await request(app2).post('/api/login').set(H).send({ username: 'boss', password: 'admin-pass-1' })).status === 429, 'repeated failed sign-ins are throttled');
  console.log(`api tests: ${pass} passed`);
})().catch(e => { console.error('FAILED:', e.message); process.exitCode = 1; });

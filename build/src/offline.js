/* ---------- working offline ----------
   Every change is saved on this device first (IndexedDB) and uploaded when there is a connection.
   Workbooks started offline get their id here, so uploading twice never makes two copies.
   If someone else changed the same workbook meanwhile, the two copies are merged section by section;
   only when both changed the same section is the person asked which to keep. */
const OfflineApi = (() => {
  const DBN = 'field-tool-kit', SECT_NAMES = { gi: 'Job setup', mods: 'Forms switched on', days: 'Daily reports', daily: 'Daily reports', ft: 'Field ticket', plug: 'Plug milling', ct: 'CT milling', tally: 'Tubing tally', bha: 'BHA', jsa: 'JSA', obs: 'Observation', comments: 'Comments' };
  let dbp = null, uid = null, online = navigator.onLine, syncing = false, again = false, timer = null, authLost = false, lastSync = null;
  const listeners = new Set(), emit = () => listeners.forEach(f => { try { f(state()); } catch (e) { } });
  /* ----- IndexedDB, smallest useful wrapper ----- */
  function db() {
    if (!dbp) dbp = new Promise((ok, no) => { const r = indexedDB.open(DBN, 2); r.onupgradeneeded = e => { const d = r.result; if (e.oldVersion < 1) { d.createObjectStore('kv'); d.createObjectStore('jobs', { keyPath: 'key' }); } if (e.oldVersion < 2) d.createObjectStore('files'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    return dbp;
  }
  const tx = async (store, mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(store, mode), s = t.objectStore(store); let out; Promise.resolve(fn(s)).then(v => { out = v; }); t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); };
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kvGet = k => tx('kv', 'readonly', s => req(s.get(k)));
  const kvSet = (k, v) => tx('kv', 'readwrite', s => { s.put(v, k); });
  const kvDel = k => tx('kv', 'readwrite', s => { s.delete(k); });
  const jGet = id => tx('jobs', 'readonly', s => req(s.get(uid + ':' + id)));
  const jPut = rec => tx('jobs', 'readwrite', s => { rec.key = rec.uid + ':' + rec.id; s.put(rec); });
  const jDel = id => tx('jobs', 'readwrite', s => { s.delete(uid + ':' + id); });
  const jAll = () => tx('jobs', 'readonly', s => req(s.getAll())).then(a => a.filter(r => r.uid === uid));
  const clone = x => JSON.parse(JSON.stringify(x));
  /* attachment files kept on the device, keyed user:workbook:file */
  const fKey = (jid, fid) => uid + ':' + jid + ':' + fid;
  const fGet = (jid, fid) => tx('files', 'readonly', s => req(s.get(fKey(jid, fid))));
  const fPut = (jid, fid, blob) => tx('files', 'readwrite', s => { s.put(blob, fKey(jid, fid)); });
  const fDelJob = async (jid, keep) => { const pre = uid + ':' + jid + ':'; const keys = await tx('files', 'readonly', s => req(s.getAllKeys())); const gone = keys.filter(k => String(k).startsWith(pre) && !(keep || []).includes(Number(String(k).slice(pre.length)))); if (gone.length) await tx('files', 'readwrite', s => { gone.forEach(k => s.delete(k)); }); };
  const CACHE_FILE_MAX = 25 * 1024 * 1024;
  const isNet = e => !e || e.status == null || e.status === 0;          // fetch failed: no connection
  const wrapNet = async (fn, fallback) => {
    try { const r = await fn(); setOnline(true); return r; }
    catch (e) { if (isNet(e)) { setOnline(false); if (fallback) return fallback(); throw { status: 0, message: 'You are offline — this needs an internet connection.' }; } throw e; }
  };
  function setOnline(v) { if (online !== v) { online = v; emit(); if (v) schedule(200); } }
  async function http0(method, url, body) {
    let r;
    try { r = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-YJ': '1' }, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw { status: 0, message: 'offline' }; }
    const t = await r.json().catch(() => ({}));
    if (!r.ok) throw { status: r.status, message: t.error || 'Request failed (' + r.status + ')', body: t };
    return t;
  }
  const uid0 = () => 'j' + Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
  const summary = (rec, meta) => { const s = jobSummary(rec.data); return { ...meta, id: rec.id, customer: s.customer, well: s.well, ticket: s.ticket, start_date: s.start, job_type: s.jobType, amount: s.amount, district: rec.data.gi.district || meta.district,
    pending: !!rec.dirty || !!rec.pendingAction, problem: rec.problem || '', needsDecision: !!rec.conflict, updated_at: rec.dirty ? new Date(rec.localAt || Date.now()).toISOString() : meta.updated_at }; };

  /* ----- state shown in the sync chip ----- */
  let counts = { pending: 0, decisions: 0, problems: 0 };
  async function recount() { const a = uid ? await jAll() : []; counts = { pending: a.filter(r => r.dirty || r.pendingAction).length, decisions: a.filter(r => r.conflict).length, problems: a.filter(r => r.problem && !r.conflict).length }; emit(); }
  const state = () => ({ online, syncing, authLost, lastSync, ...counts });

  /* ----- uploading ----- */
  function schedule(ms = 1500) { clearTimeout(timer); timer = setTimeout(sync, ms); }
  async function sync() {
    if (!uid) return; if (syncing) { again = true; return; }
    syncing = true; emit();
    try {
      const recs = (await jAll()).filter(r => r.dirty && !r.conflict);
      for (const rec of recs) {
        try { await upload(rec); }
        catch (e) {
          if (isNet(e)) { setOnline(false); break; }
          if (e.status === 401) { authLost = true; break; }
          rec.problem = e.message || 'Upload refused'; await jPut(rec);
        }
      }
      for (const rec of (await jAll()).filter(r => r.pendingAction && !r.dirty && !r.conflict)) {
        try { const r = await http0('POST', `/api/jobs/${encodeURIComponent(rec.id)}/status`, rec.pendingAction); setOnline(true); rec.pendingAction = null; rec.problem = ''; rec.meta = { ...rec.meta, ...strip(r) }; rec.baseVersion = r.version; rec.base = clone(r.data); await jPut(rec); hooks.synced(rec, false); }
        catch (e) { if (isNet(e)) { setOnline(false); break; } if (e.status === 401) { authLost = true; break; } rec.pendingAction = null; rec.problem = 'Finalize not accepted: ' + (e.message || ''); await jPut(rec); }
      }
      if (online && !authLost) { await pull().catch(e => { if (isNet(e)) setOnline(false); }); lastSync = new Date(); }
    } finally { syncing = false; await recount(); if (again) { again = false; schedule(300); } }
  }
  async function upload(rec) {
    const body = { data: rec.data, district: rec.data.gi.district }; if (rec.isNew || rec.meta.ownerDirty) body.owner_id = rec.meta.owner_id; if (rec.isNew || rec.meta.crewDirty) body.crew = rec.meta.crew || [];
    if (rec.isNew) {
      const r = await http0('POST', '/api/jobs', body); setOnline(true);
      if (r.existed) return merge(rec, r);                       // an earlier upload already went through
      return settle(rec, r, rec.data);
    }
    try { const r = await http0('PUT', '/api/jobs/' + encodeURIComponent(rec.id), { ...body, version: rec.baseVersion }); setOnline(true); return settle(rec, r, rec.data); }
    catch (e) {
      if (e.status === 409 && e.body && e.body.current) return merge(rec, e.body.current);
      if (e.status === 404) { rec.conflict = { gone: true }; rec.problem = 'Deleted on the server'; await jPut(rec); return; }
      throw e;
    }
  }
  async function settle(rec, meta, sent) {
    const cur = await jGet(rec.id) || rec;
    const changedSince = JSON.stringify(cur.data) !== JSON.stringify(sent);   // edited while uploading: upload again
    const keep = changedSince ? { ownerDirty: cur.meta.ownerDirty, crewDirty: cur.meta.crewDirty } : {};
    const out = { ...cur, meta: { ...cur.meta, ...strip(meta), ownerDirty: undefined, crewDirty: undefined, ...keep }, base: clone(sent), baseVersion: meta.version, isNew: false, dirty: changedSince, problem: '', conflict: null };
    await jPut(out); hooks.synced(out); if (changedSince) again = true;
  }
  const strip = m => { const o = { ...m }; delete o.data; delete o.existed; return o; };
  /* section-by-section merge against the copy both sides started from */
  async function merge(rec, server) {
    const base = rec.base || {}, mine = rec.data, theirs = server.data, keys = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].filter(k => k !== 'id');
    const S = JSON.stringify, out = clone(theirs), both = [];
    for (const k of keys) {
      const b = S(base[k]), m = S(mine[k]), t = S(theirs[k]);
      if (m === t || m === b) continue;                                  // same, or only they changed: keep theirs
      if (t === b || rec.isNew) { out[k] = clone(mine[k]); continue; }   // only I changed: keep mine
      both.push(k);
    }
    if (both.length) { rec.conflict = { server: { ...strip(server), data: theirs }, sections: both }; rec.problem = 'Changed by you and by ' + (server.updated_by_name || 'someone else'); await jPut(rec); hooks.conflict(rec); return; }
    rec.data = out; rec.base = clone(theirs); rec.baseVersion = server.version; rec.meta = { ...rec.meta, ...strip(server) }; rec.isNew = false;
    rec.dirty = S(out) !== S(theirs); await jPut(rec); hooks.synced(rec, true);
    if (rec.dirty) await upload(rec);
  }
  /* keep this person's own workbooks on the device so they open with no signal */
  async function pull() {
    const me = await kvGet('me'); if (!me) return;
    const list = await http0('GET', '/api/jobs'); await kvSet('list:' + uid, list);
    const local = Object.fromEntries((await jAll()).map(r => [r.id, r]));
    for (const j of list) {
      const rec = local[j.id];
      const want = ((j.owner_id === uid || (j.crew || []).includes(uid)) && j.status !== 'approved') || rec;   // own and crew workbooks in progress, plus any opened on this device
      if (!want) continue;
      if (j.status !== 'approved' && (j.owner_id === uid || (j.crew || []).includes(uid))) await cacheFiles(j.id).catch(e => { if (isNet(e)) throw e; });
      if (rec && (rec.dirty || rec.conflict || rec.pendingAction)) continue;
      if (rec && rec.baseVersion === j.version) { if (JSON.stringify(rec.meta) !== JSON.stringify(j)) { rec.meta = { ...rec.meta, ...j }; await jPut(rec); } continue; }
      const full = await http0('GET', '/api/jobs/' + encodeURIComponent(j.id));
      const n = { id: j.id, uid, data: full.data, base: clone(full.data), baseVersion: full.version, meta: strip(full), dirty: false, isNew: false };
      await jPut(n); hooks.synced(n, true);
    }
    for (const r of Object.values(local)) if (!r.dirty && !r.conflict && !r.pendingAction && !list.some(j => j.id === r.id)) { await jDel(r.id); await fDelJob(r.id, []); }   // removed or no longer visible
  }

  /* attachments: copy each workbook's files onto the device so they open with no signal */
  async function cacheFiles(jid) {
    const list = await http0('GET', `/api/jobs/${encodeURIComponent(jid)}/files`); await kvSet('files:' + uid + ':' + jid, list);
    for (const f of list) {
      if (f.size > CACHE_FILE_MAX || await fGet(jid, f.id)) continue;
      const r = await fetch(`/api/jobs/${encodeURIComponent(jid)}/files/${f.id}`, { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
      if (!r || !r.ok) { if (!r) throw { status: 0 }; continue; }
      await fPut(jid, f.id, await r.blob());
    }
    await fDelJob(jid, list.map(f => f.id));
    return list;
  }

  /* resolve a workbook that needs a decision */
  async function decide(id, choice) {
    const rec = await jGet(id); if (!rec || !rec.conflict) return;
    if (rec.conflict.gone) {
      if (choice.gone === 'discard') { await jDel(id); }
      else { const nid = uid0(); await jDel(id); rec.id = nid; rec.data.id = nid; rec.isNew = true; rec.dirty = true; rec.conflict = null; rec.problem = ''; rec.base = null; rec.baseVersion = 0; await jPut(rec); }
    } else {
      const sv = rec.conflict.server, out = clone(sv.data);
      for (const k of Object.keys(rec.data)) if (k !== 'id') {
        const S = JSON.stringify; if (rec.conflict.sections.includes(k)) { if (choice[k] !== 'theirs') out[k] = clone(rec.data[k]); }
        else if (S(rec.data[k]) !== S(rec.base ? rec.base[k] : undefined)) out[k] = clone(rec.data[k]);
      }
      rec.data = out; rec.base = clone(sv.data); rec.baseVersion = sv.version; rec.meta = { ...rec.meta, ...strip(sv) }; rec.conflict = null; rec.problem = ''; rec.isNew = false;
      rec.dirty = JSON.stringify(out) !== JSON.stringify(sv.data); await jPut(rec); hooks.synced(rec, true);
    }
    await recount(); schedule(100);
  }

  const hooks = { synced() { }, conflict() { } };
  const api = {
    hooks, onChange(f) { listeners.add(f); f(state()); }, state, sync: () => schedule(50), decide, sectionName: k => SECT_NAMES[k] || k,
    pendingList: async () => (await jAll()).filter(r => r.dirty || r.conflict || r.pendingAction),
    get: id => jGet(id),
    async brand() { return wrapNet(async () => { const b = await http0('GET', '/api/brand'); kvSet('brand', b).catch(() => { }); return b; }, async () => (await kvGet('brand')) || { name: '', logo: '' }); },
    async me() {
      try { const r = await http0('GET', '/api/me'); setOnline(true); uid = r.user.id; authLost = false; await kvSet('me', r); await recount(); schedule(500); return r; }
      catch (e) {
        if (isNet(e)) { setOnline(false); const c = await kvGet('me'); if (c) { uid = c.user.id; await recount(); return { ...c, offline: true }; } throw { status: 0, message: 'You are offline. Sign in once while connected; after that the app opens without internet.' }; }
        if (e.status === 401) { const c = await kvGet('me'); if (c) { uid = c.user.id; await recount(); if (counts.pending) { authLost = true; emit(); } } }
        throw e;
      }
    },
    async login(u, p) {
      const r = await wrapNet(() => http0('POST', '/api/login', { username: u, password: p }));
      uid = r.user.id; authLost = false; await kvSet('me', r); try { navigator.storage?.persist?.(); } catch (e) { }
      await recount(); schedule(200); return r;
    },
    async logout() { try { await http0('POST', '/api/logout'); } catch (e) { } await kvDel('me'); uid = null; counts = { pending: 0, decisions: 0, problems: 0 }; emit(); return { ok: true }; },
    async changePassword(c, n) { const r = await wrapNet(() => http0('POST', '/api/me/password', { current: c, next: n })); const m = await kvGet('me'); if (m) await kvSet('me', { ...m, user: r.user }); return r; },
    async listUsers() { return wrapNet(async () => { const r = await http0('GET', '/api/users'); kvSet('users:' + uid, r).catch(() => { }); return r; }, async () => (await kvGet('users:' + uid)) || []); },
    addUser: b => wrapNet(() => http0('POST', '/api/users', b)), updateUser: (id, b) => wrapNet(() => http0('PATCH', '/api/users/' + id, b)),
    resetPassword: (id, password) => wrapNet(() => http0('POST', `/api/users/${id}/password`, { password })), deleteUser: id => wrapNet(() => http0('DELETE', '/api/users/' + id)),
    async saveSettings(s) { const r = await wrapNet(() => http0('PUT', '/api/settings', s)); const m = await kvGet('me'); if (m) await kvSet('me', { ...m, settings: r }); return r; },
    async listJobs() {
      const server = await wrapNet(async () => { const l = await http0('GET', '/api/jobs'); kvSet('list:' + uid, l).catch(() => { }); return l; }, async () => (await kvGet('list:' + uid)) || []);
      const local = await jAll(), byId = Object.fromEntries(local.map(r => [r.id, r]));
      const out = server.map(j => byId[j.id] ? summary(byId[j.id], j) : j);
      for (const r of local) if (!server.some(j => j.id === r.id) && (r.isNew || r.dirty || r.conflict)) out.unshift(summary(r, r.meta));
      return out;
    },
    async getJob(id) {
      const rec = await jGet(id);
      if (rec && (rec.dirty || rec.conflict || rec.pendingAction || !online)) return { ...rec.meta, ...summary(rec, rec.meta), version: rec.baseVersion, data: clone(rec.data) };
      try {
        const r = await http0('GET', '/api/jobs/' + encodeURIComponent(id)); setOnline(true);
        await jPut({ id, uid, data: clone(r.data), base: clone(r.data), baseVersion: r.version, meta: strip(r), dirty: false, isNew: false });
        return r;
      } catch (e) {
        if (isNet(e)) { setOnline(false); if (rec) return { ...rec.meta, version: rec.baseVersion, data: clone(rec.data) }; throw { status: 0, message: 'This workbook is not saved on this device yet. Open it once while you have internet.' }; }
        throw e;
      }
    },
    async createJob(b) {
      const me = await kvGet('me'), id = uid0(), data = clone(b.data); data.id = id; data.gi.district = b.district || data.gi.district;
      const owner = b.owner_id || uid, ou = ((await kvGet('users:' + uid)) || []).find(u => u.id === owner);
      const crew = (b.crew || []).filter(x => x !== owner), users = (await kvGet('users:' + uid)) || [];
      const meta = { id, owner_id: owner, owner_name: ou ? ou.name : me.user.name, crew, crew_names: crew.map(x => (users.find(u => u.id === x) || {}).name || ''), can_set_crew: true, district: data.gi.district, version: 0, updated_at: new Date().toISOString(), updated_by_name: me.user.name, can_edit: true, can_delete: false };
      const rec = { id, uid, data, base: null, baseVersion: 0, meta, dirty: true, isNew: true, localAt: Date.now() };
      await jPut(rec); await recount(); schedule(300);
      return summary(rec, meta);
    },
    async saveJob(id, b) {
      const rec = await jGet(id) || { id, uid, base: null, baseVersion: b.version, meta: {}, isNew: false };
      rec.data = clone(b.data); rec.data.gi.district = b.district || rec.data.gi.district; rec.meta = { ...rec.meta, district: rec.data.gi.district };
      if (b.owner_id != null) rec.meta = { ...rec.meta, owner_id: b.owner_id, ownerDirty: true };
      if (Array.isArray(b.crew)) rec.meta = { ...rec.meta, crew: b.crew.slice(), crewDirty: true };
      rec.dirty = true; rec.localAt = Date.now(); if (!rec.conflict) rec.problem = '';
      await jPut(rec); await recount(); schedule(online ? 1500 : 5000);
      return { ...rec.meta, version: rec.baseVersion, pending: true };
    },
    async syncNow() { clearTimeout(timer); await sync(); return state(); },
    async setStatus(id, action, note) {
      const rec = await jGet(id);
      if (action === 'finalize' && (!online || (rec && rec.dirty))) {                    // finalize offline: queued, uploads after the work itself
        if (!rec) throw { status: 0, message: 'This workbook is not saved on this device.' };
        rec.pendingAction = { action, note: note || '' }; rec.meta = { ...rec.meta, status: 'submitted', can_edit: false, can_finalize: false };
        await jPut(rec); await recount(); schedule(200);
        return { ...rec.meta, version: rec.baseVersion, data: clone(rec.data), queued: true };
      }
      const r = await wrapNet(() => http0('POST', `/api/jobs/${encodeURIComponent(id)}/status`, { action, note }));
      if (rec) { rec.meta = { ...rec.meta, ...strip(r) }; rec.baseVersion = r.version; rec.base = clone(r.data); if (!rec.dirty) rec.data = clone(r.data); await jPut(rec); }
      return r;
    },
    async assignJob(id, b) { const r = await wrapNet(() => http0('PATCH', `/api/jobs/${encodeURIComponent(id)}/assign`, b)); const rec = await jGet(id); if (rec) { rec.meta = { ...rec.meta, ...strip(r) }; rec.baseVersion = r.version; rec.base = clone(r.data); if (!rec.dirty) rec.data = clone(r.data); await jPut(rec); } return r; },
    async listFiles(id) {
      const cached = async () => { const l = (await kvGet('files:' + uid + ':' + id)) || []; for (const f of l) f.offline = !!(await fGet(id, f.id)); return l; };
      try { const l = await http0('GET', `/api/jobs/${encodeURIComponent(id)}/files`); setOnline(true); await kvSet('files:' + uid + ':' + id, l); for (const f of l) f.offline = !!(await fGet(id, f.id)); return l; }
      catch (e) { if (isNet(e)) { setOnline(false); return cached(); } throw e; }
    },
    async getFile(id, f) {
      const hit = await fGet(id, f.id); if (hit) return hit;
      const r = await fetch(`/api/jobs/${encodeURIComponent(id)}/files/${f.id}`, { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
      if (!r) { setOnline(false); throw { status: 0, message: 'This file is not on this device yet. Open it once while you have internet.' }; }
      if (!r.ok) throw { status: r.status, message: 'Could not open the file (' + r.status + ').' };
      const b = await r.blob(); if (b.size <= CACHE_FILE_MAX) await fPut(id, f.id, b).catch(() => { }); return b;
    },
    async uploadFile(id, file, note) {
      if (!online) throw { status: 0, message: 'Adding files needs an internet connection.' };
      let r;
      try { r = await fetch(`/api/jobs/${encodeURIComponent(id)}/files`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-YJ': '1', 'X-Filename': encodeURIComponent(file.name), 'X-File-Type': file.type || 'application/octet-stream', 'X-Note': encodeURIComponent(note || '') }, body: file }); }
      catch (e) { setOnline(false); throw { status: 0, message: 'You are offline — adding files needs an internet connection.' }; }
      const t = await r.json().catch(() => ({})); if (!r.ok) throw { status: r.status, message: t.error || (r.status === 413 ? 'That file is too large (20 MB limit).' : 'Upload failed (' + r.status + ')') };
      if (file.size <= CACHE_FILE_MAX) await fPut(id, t.id, file).catch(() => { });
      return t;
    },
    net(method, url, body) { return wrapNet(() => http0(method, url, body)); },
    async deleteFile(id, fid) { return wrapNet(() => http0('DELETE', `/api/jobs/${encodeURIComponent(id)}/files/${fid}`)); },
    async utilization(today, month) { if (month && month !== today.slice(0, 7)) return wrapNet(() => http0('GET', `/api/utilization?today=${today}&month=${month}`)); return wrapNet(async () => { const r = await http0('GET', '/api/utilization?today=' + today); kvSet('util:' + uid, r).catch(() => { }); return r; }, async () => { const c = await kvGet('util:' + uid); return c ? { ...c, cached: true } : { today, rows: [], cached: true }; }); },
    async deleteJob(id) {
      const rec = await jGet(id);
      if (rec && rec.isNew) { await jDel(id); await recount(); return { ok: true }; }
      const r = await wrapNet(() => http0('DELETE', '/api/jobs/' + encodeURIComponent(id))); await jDel(id); await recount(); return r;
    }
  };
  window.addEventListener('online', () => setOnline(true));
  window.addEventListener('offline', () => setOnline(false));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(400); });
  setInterval(() => { if (uid) { if (online) schedule(10); else fetch('/healthz', { cache: 'no-store' }).then(r => r.ok && setOnline(true)).catch(() => { }); } }, 60000);
  return api;
})();

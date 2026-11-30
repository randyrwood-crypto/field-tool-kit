/* Field Tool Kit — who can do what. Used by the server (enforcement) and the browser (what to show).
   Change the rules here only. */
(function (root, factory) { const m = factory(); if (typeof module !== 'undefined' && module.exports) module.exports = m; else root.PERMS = m; })(this, function () {
  const ROLES = ['fts', 'dispatcher', 'manager', 'sales', 'admin'];
  const ROLE_NAMES = { fts: 'FTS (field tool supervisor)', dispatcher: 'Dispatcher', manager: 'Manager', sales: 'Sales', admin: 'Admin' };
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

  /* Workbooks */
  function canViewJob(u, job) {
    if (!u || !job) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'fts') return String(job.owner_id) === String(u.id);
    return ['dispatcher', 'manager', 'sales'].includes(u.role) && same(job.district, u.district);   // district only
  }
  function canEditJob(u, job) {
    if (!u || !job) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return same(job.district, u.district);
    if (u.role === 'fts') return String(job.owner_id) === String(u.id);
    return false;                                                                                     // dispatcher, sales: view and print only
  }
  const canCreateJob = u => !!u && ['fts', 'manager', 'admin'].includes(u.role);
  const canDeleteJob = (u, job) => !!u && (u.role === 'admin' || (u.role === 'manager' && same(job.district, u.district)));
  /* who may be set as the tool hand / district of a workbook */
  function canAssign(u, ownerUser, district) {
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return same(district, u.district) && (!ownerUser || same(ownerUser.district, u.district));
    if (u.role === 'fts') return String(ownerUser?.id) === String(u.id) && same(district, u.district);
    return false;
  }

  /* Accounts */
  const MANAGES = { admin: ROLES.slice(), manager: ['fts', 'dispatcher'], sales: ['fts', 'dispatcher'], dispatcher: ['fts'], fts: [] };
  const manageableRoles = u => (u && MANAGES[u.role]) || [];
  const canSeeTeam = u => manageableRoles(u).length > 0;
  function canManageUser(u, target) {           // add, delete, reset password
    if (!u || !target || String(u.id) === String(target.id)) return false;
    if (!manageableRoles(u).includes(target.role)) return false;
    return u.role === 'admin' || same(target.district, u.district);
  }
  const canSeeUser = (u, target) => !!u && (u.role === 'admin' || String(u.id) === String(target.id) || same(target.district, u.district));
  const canEditSettings = u => !!u && u.role === 'admin';            // districts, company remit-to, tax rate

  return { ROLES, ROLE_NAMES, canViewJob, canEditJob, canCreateJob, canDeleteJob, canAssign, manageableRoles, canSeeTeam, canManageUser, canSeeUser, canEditSettings, same };
});

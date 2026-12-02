/* Field Tool Kit — who can do what. Used by the server (enforcement) and the browser (what to show).
   Change the rules here only. */
(function (root, factory) { const m = factory(); if (typeof module !== 'undefined' && module.exports) module.exports = m; else root.PERMS = m; })(this, function () {
  const ROLES = ['fts', 'dispatcher', 'manager', 'sales', 'admin'];
  const ROLE_NAMES = { fts: 'FTS (field tool supervisor)', dispatcher: 'Dispatcher', manager: 'Manager', sales: 'Sales', admin: 'Admin' };
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

  /* Workbooks. A workbook has a lead tool hand (owner_id) and an optional crew: other people assigned to it (shift work, relief hands). */
  const crewIds = job => (Array.isArray(job && job.crew) ? job.crew : []).map(String);
  const onCrew = (u, job) => !!u && !!job && (String(job.owner_id) === String(u.id) || crewIds(job).includes(String(u.id)));
  function canViewJob(u, job) {
    if (!u || !job) return false;
    if (u.role === 'admin') return true;
    if (onCrew(u, job)) return true;                                                                  // lead or crew, any role
    return ['dispatcher', 'manager', 'sales'].includes(u.role) && same(job.district, u.district);   // district only
  }
  /* Workbook status: active → submitted (finalized, waiting for approval) → approved (archived). A manager can send it back (returned) or reopen it. */
  const STATUS = { active: 'In progress', returned: 'Sent back', submitted: 'Waiting for approval', approved: 'Archived' };
  const statusOf = job => (job && job.status) || 'active';
  const isArchived = job => statusOf(job) === 'approved';
  const isDistrictBoss = (u, job) => !!u && (u.role === 'admin' || (u.role === 'manager' && same(job.district, u.district)));
  function canEditJob(u, job) {
    if (!u || !job) return false;
    const st = statusOf(job);
    if (st === 'approved') return false;                                                             // archived: read-only until reopened
    if (st === 'submitted' && !isDistrictBoss(u, job)) return false;                                // waiting for approval: only the approver may still fix it
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return same(job.district, u.district);
    if (u.role === 'fts') return onCrew(u, job);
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
  const canFinalize = (u, job) => canEditJob(u, job) && ['active', 'returned'].includes(statusOf(job));
  const canApprove = (u, job) => isDistrictBoss(u, job) && statusOf(job) === 'submitted';             // approve (archive) or send back
  const canReopen = (u, job) => isDistrictBoss(u, job) && statusOf(job) === 'approved';
  const canReassign = (u, job) => isDistrictBoss(u, job);                                           // lead and crew, any status, archive included
  /* attachments: reports, procedures, photos */
  const canAttach = (u, job) => isDistrictBoss(u, job) || canEditJob(u, job);
  const canRemoveFile = (u, job, file) => isDistrictBoss(u, job) || (canEditJob(u, job) && String(file.uploaded_by) === String(u.id));
  /* who may change a workbook's crew, and who may be put on it */
  function canSetCrew(u, job) {
    if (!u || !job) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return same(job.district, u.district);
    if (isArchived(job) || statusOf(job) === 'submitted') return false;
    if (u.role === 'fts') return String(job.owner_id) === String(u.id);                              // the lead supervisor
    return false;
  }
  function canBeOnCrew(u, member, district) {
    if (!member || !['fts', 'manager'].includes(member.role)) return false;
    return u.role === 'admin' || same(member.district, district);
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

  return { ROLES, ROLE_NAMES, STATUS, statusOf, isArchived, canFinalize, canApprove, canReopen, canReassign, canAttach, canRemoveFile, onCrew, crewIds, canSetCrew, canBeOnCrew, canViewJob, canEditJob, canCreateJob, canDeleteJob, canAssign, manageableRoles, canSeeTeam, canManageUser, canSeeUser, canEditSettings, same };
});

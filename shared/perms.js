/* Field Tool Kit — who can do what. Used by the server (enforcement) and the browser (what to show).
   Change the rules here only. */
(function (root, factory) { const m = factory(); if (typeof module !== 'undefined' && module.exports) module.exports = m; else root.PERMS = m; })(this, function () {
  const ROLES = ['fts', 'dispatcher', 'manager', 'sales', 'billing', 'admin'];
  const ROLE_NAMES = { fts: 'FTS (field tool supervisor)', dispatcher: 'Dispatcher', manager: 'Manager', sales: 'Sales', billing: 'Billing', admin: 'Admin' };
  const COMPANY_WIDE = ['admin', 'billing'];                                                         // roles not tied to one district
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

  /* Workbooks. A workbook has a lead tool hand (owner_id) and an optional crew: other people assigned to it (shift work, relief hands). */
  const crewIds = job => (Array.isArray(job && job.crew) ? job.crew : []).map(String);
  const onCrew = (u, job) => !!u && !!job && (String(job.owner_id) === String(u.id) || crewIds(job).includes(String(u.id)));
  function canViewJob(u, job) {
    if (!u || !job) return false;
    if (u.role === 'admin') return true;
    if (onCrew(u, job)) return true;                                                                  // lead or crew, any role
    if (u.role === 'billing') return isArchived(job);                                                 // billing: every approved workbook, all districts
    return ['dispatcher', 'manager', 'sales'].includes(u.role) && same(job.district, u.district);   // district only
  }
  /* Workbook status: active → submitted (finalized) → billing (approved, sent to billing) → invoiced.
     A manager can send a finalized workbook back (returned); billing can return one to the manager; a manager can reopen. 'approved' is the pre-billing archived state. */
  const STATUS = { active: 'In progress', returned: 'Sent back', submitted: 'Waiting for approval', approved: 'Archived', billing: 'Sent to billing', invoiced: 'Invoiced' };
  const statusOf = job => (job && job.status) || 'active';
  const isArchived = job => ['approved', 'billing', 'invoiced'].includes(statusOf(job));
  const isDistrictBoss = (u, job) => !!u && (u.role === 'admin' || (u.role === 'manager' && same(job.district, u.district)));
  function canEditJob(u, job) {
    if (!u || !job) return false;
    const st = statusOf(job);
    if (isArchived(job)) return false;                                                               // archived: read-only until reopened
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
    if (u.role === 'manager') return same(district, u.district) && (!ownerUser || same(ownerUser.district, u.district) || ownerUser.role === 'fts');   // a supervisor from another district can be borrowed
    if (u.role === 'fts') return String(ownerUser?.id) === String(u.id) && same(district, u.district);
    return false;
  }
  const canFinalize = (u, job) => canEditJob(u, job) && ['active', 'returned'].includes(statusOf(job));
  const canApprove = (u, job) => isDistrictBoss(u, job) && statusOf(job) === 'submitted';             // approve (archive) or send back
  const canReopen = (u, job) => (isDistrictBoss(u, job) && ['approved', 'billing'].includes(statusOf(job))) || (!!u && u.role === 'admin' && statusOf(job) === 'invoiced');
  /* billing */
  const isBilling = u => !!u && ['billing', 'admin'].includes(u.role);
  const canInvoice = (u, job) => isBilling(u) && statusOf(job) === 'billing';                       // edit the draft invoice, finalize it, or return it to the manager
  /* the archive is a filing place, separate from status: billed workbooks go there by themselves; managers, billing and admins can move one in or out */
  const canArchive = (u, job) => !!u && !!job && (u.role === 'admin' || (u.role === 'billing' && canViewJob(u, job)) || (u.role === 'manager' && same(job.district, u.district)));
  /* correcting a supervisor's days worked (utilization): their district's manager, or an admin */
  const canSetFtsStatus = (u, p) => !!u && !!p && (u.role === 'admin' || (['manager', 'dispatcher'].includes(u.role) && same(p.district, u.district)));
  const canEditUtil = (u, p) => !!u && !!p && (u.role === 'admin' || (u.role === 'manager' && same(p.district, u.district)));
  const canExportInvoices = u => isBilling(u);
  const canEditPriceBook = u => isBilling(u);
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
    return u.role === 'admin' || same(member.district, district) || (u.role === 'manager' && member.role === 'fts' && same(district, u.district));   // managers borrow supervisors from other districts
  }

  /* Accounts */
  const MANAGES = { admin: ROLES.slice(), manager: ['fts', 'dispatcher'], sales: ['fts', 'dispatcher'], dispatcher: ['fts'], fts: [], billing: [] };
  const manageableRoles = u => (u && MANAGES[u.role]) || [];
  const canSeeTeam = u => manageableRoles(u).length > 0;
  function canManageUser(u, target) {           // add, delete, reset password
    if (!u || !target || String(u.id) === String(target.id)) return false;
    if (!manageableRoles(u).includes(target.role)) return false;
    return u.role === 'admin' || same(target.district, u.district);
  }
  const canSeeUser = (u, target) => !!u && (u.role === 'admin' || u.role === 'billing' || String(u.id) === String(target.id) || same(target.district, u.district) || (u.role === 'manager' && target.role === 'fts'));   // managers see every supervisor, to borrow one

  /* Tool inventory: serialized tools in a register, checked out to one workbook at a time */
  const TOOL_STATUS = { available: 'Available', on_job: 'On job', inspection: 'Inspection', repair: 'Repair', sold: 'Sold', lost: 'Lost in hole', retired: 'Retired' };
  const canSeeTools = (u, district) => !!u && (COMPANY_WIDE.includes(u.role) || same(district, u.district));
  const canManageTools = (u, district) => !!u && (u.role === 'admin' || (['manager', 'dispatcher'].includes(u.role) && same(district, u.district)));   // add, edit, inspect
  /* dispatch log (load-out sheet): whoever can edit the workbook, plus the district's dispatchers (they fill it at load-out) */
  const canEditDispatch = (u, job) => !!u && !!job && !isArchived(job) && statusOf(job) !== 'submitted' && (canEditJob(u, job) || (u.role === 'dispatcher' && same(u.district, job.district)));
  const canMoveTools = (u, job) => !!u && !!job && !isArchived(job) && statusOf(job) !== 'submitted' && (canEditJob(u, job) || canManageTools(u, job.district));   // check out / check in on a workbook
  const canEditSettings = u => !!u && u.role === 'admin';            // districts, company remit-to, tax rate

  return { canEditDispatch, ROLES, ROLE_NAMES, COMPANY_WIDE, TOOL_STATUS, canSeeTools, canManageTools, canMoveTools, isBilling, canInvoice, canArchive, canEditUtil, canSetFtsStatus, canExportInvoices, canEditPriceBook, STATUS, statusOf, isArchived, canFinalize, canApprove, canReopen, canReassign, canAttach, canRemoveFile, onCrew, crewIds, canSetCrew, canBeOnCrew, canViewJob, canEditJob, canCreateJob, canDeleteJob, canAssign, manageableRoles, canSeeTeam, canManageUser, canSeeUser, canEditSettings, same };
});

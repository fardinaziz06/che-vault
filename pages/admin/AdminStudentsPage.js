/**
 * pages/admin/AdminStudentsPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/students — the Admin Student Manager page
 * (Sprint 2 Phase 3). CRUD only, per this phase's own scope: profile
 * claiming, student self-edit, verification, CSV import/export, bulk
 * operations, and social-media previews are all explicitly deferred
 * (see this phase's own Out of Scope list) — this page is Create,
 * Read, Search, Filter, Update, Delete over `students` and `batches`,
 * nothing more.
 *
 * UPDATE — Sprint 2 Phase 4 (Student Profile Claiming): the one piece
 * of that phase which touches this page is admin removal of an
 * existing claim (onRemoveClaim/onRemoveClaimConfirm below, calling
 * adminRemoveClaim() — a plain admin .update(), not an RPC). Student
 * self-edit, CSV import/export, bulk operations, and social-media
 * previews remain deferred.
 *
 * UPDATE — pre-launch fix #3b (Student-Submitted Profile Onboarding):
 * verification is no longer deferred, and this page is where it
 * happens. The "Requests" tab (added by fix #3, unchanged in shape) is
 * now the review queue for student-SUBMITTED profiles rather than
 * requests against existing rows, and approving one CREATES the
 * official students row — so an admin never has to hand-create a
 * record before a student can be approved. Nothing about the
 * Students/Batches tabs changes; admin CRUD over official records
 * stays exactly as it was.
 *
 * Two tabs — "Students" (default) and "Batches" — same client-side
 * tab-switching shape as pages/admin/AdminAcademicPage.js (Academic
 * Years / Semesters / Subjects): local `activeSection` state inside
 * mount(), a small nav of buttons restyled in place on click, and one
 * swapped content panel below it, gone on unmount(). Unlike Academic
 * Structure at the time that pattern was built, *both* tabs here are
 * real, database-backed CRUD from the start — there's no placeholder/
 * local-state-only tab the way Semesters/Academic Years originally
 * were — so createStudentsTabPanel() below has no "if placeholder,
 * else real" branch; both branches fetch fresh and wire real writes,
 * mirroring the 'Subjects' branch's own shape for both.
 *
 * students.service.js is this page's one CRUD template *mechanically*
 * (components/dashboard/SubjectsPanel.js is the closest sibling panel
 * — see that file's own header, and StudentsPanel.js's/
 * BatchesPanel.js's headers, for why): it's the only other place in
 * this codebase with a complete, database-backed Create+Edit+Delete
 * cycle to copy. Admin Resources has Create+Delete but no Edit; Admin
 * Users has none of the three yet (see those pages' own headers) — so
 * neither is a mechanical template here, even though this page's
 * stats row and Students tab's search field both borrow their visual
 * language and behaviour from Admin Users directly (see
 * StudentsPanel.js's own header for the search field specifically).
 *
 * Every fetch below passes `activeOnly: false` to both
 * getStudents()/getBatches() — deliberately overriding their own
 * default. That default exists so a deactivated batch's students
 * disappear from the *public* Student Directory; here, an admin needs
 * the opposite — a batch switched to Inactive must stay fully
 * visible, filterable, and editable, or there'd be no way to reassign
 * its students or reactivate it again. See
 * services/students.service.js's own header for the full reasoning.
 *
 * Stats row (Total Students / Total Batches / Active Batches /
 * Inactive Batches) follows the exact same "loading placeholder now,
 * replaceChild once the real fetch resolves, computed from data this
 * page already fetched — no second backend call" recipe
 * AdminUsersPage.js's own stats row uses, just recomputed after every
 * renderActiveSection() (tab switch *or* successful write) instead of
 * once per mount — both tabs' fetches below return student *and*
 * batch data for exactly this reason, even though the Batches tab's
 * own panel only renders the batch half of it.
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as every other admin page (minRole:
 * ROLES.ADMIN, config/routes.config.js's new ADMIN_STUDENTS entry).
 *
 * FINAL ADMIN MICRO-FIX: onAddStudentSubmit/onEditSubmit below now
 * also own the Student Manager's photo upload — same "the page
 * uploads, writes the row, and owns rollback; the dialog only stages"
 * split AdminTeachersPage.js's own onSubmit handlers already use, and
 * the same reason neither StudentsPanel.js nor AddStudentDialog.js/
 * EditStudentDialog.js import services/storage.service.js directly.
 * See each handler's own inline comments for exactly how (and why
 * Add's order is create-then-upload, reversed from Teacher's own
 * upload-then-create).
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createStudentsPanel } from '../../components/dashboard/StudentsPanel.js';
import { createBatchesPanel } from '../../components/dashboard/BatchesPanel.js';
import { createClaimRequestsPanel } from '../../components/dashboard/ClaimRequestsPanel.js';
import { createStatGrid } from '../../components/dashboard/StatCard.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import {
  getStudents,
  getStudentCount,
  getBatches,
  createStudent,
  updateStudent,
  deleteStudent,
  createBatch,
  updateBatch,
  deleteBatch,
  adminRemoveClaim,
  uploadStudentAvatarAdmin,
  deleteFile,
  STUDENT_AVATARS_BUCKET,
  getClaimRequests,
  approveClaimRequest,
  rejectClaimRequest,
} from '../../services/index.js';
import { logger } from '../../utils/logger.js';

/**
 * Section-nav labels, in display order — same "the label doubles as
 * the section's identity" reasoning ACADEMIC_SECTIONS documents in
 * AdminAcademicPage.js. 'Requests' added by pre-launch fix #3
 * (Admin-Approved Profile Claim Requests) — see
 * createStudentsTabPanel()'s own branch for it below, and
 * components/dashboard/ClaimRequestsPanel.js for what it renders.
 */
const STUDENT_SECTIONS = ['Students', 'Batches', 'Requests'];

// ── Sub-nav button styling — copied 1:1 from AdminAcademicPage.js's
// ── own ACADEMIC_NAV_BTN_*/createAcademicSectionNavButton()/
// ── setAcademicSectionNavButtonActive(), renamed for this page. Same
// ── "styled inline, not in admin.css" reasoning as that file's own
// ── comment on its version. ──────────────────────────────────────

const STUDENTS_NAV_BTN_BASE_STYLE = 'font-family:var(--ff-body);font-size:13.5px;font-weight:600;'
  + 'padding:9px 16px;border-radius:8px;cursor:pointer;white-space:nowrap;';
const STUDENTS_NAV_BTN_ACTIVE_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);';
const STUDENTS_NAV_BTN_INACTIVE_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);';

/** Applies (or re-applies) the active/inactive inline look to a section-nav button, plus aria-current — copied 1:1 from AdminAcademicPage.js's own version. */
function setStudentsSectionNavButtonActive(button, isActive) {
  button.style.cssText = STUDENTS_NAV_BTN_BASE_STYLE
    + (isActive ? STUDENTS_NAV_BTN_ACTIVE_STYLE : STUDENTS_NAV_BTN_INACTIVE_STYLE);

  if (isActive) {
    button.setAttribute('aria-current', 'page');
  } else {
    button.removeAttribute('aria-current');
  }
}

/** One button in the Admin Student Manager's section nav — copied 1:1 from AdminAcademicPage.js's own version. */
function createStudentsSectionNavButton(label, isActive) {
  const button = createElement('button', {
    classNames: ['students-subnav-btn'],
    attrs: { type: 'button' },
    text: label,
  });

  setStudentsSectionNavButtonActive(button, isActive);

  return button;
}

/**
 * Builds the single content panel for whichever section is active,
 * fetching fresh every call — on initial mount, on every tab-nav
 * click, and after every successful Add/Edit/Delete (via `refresh`,
 * the same function passed back in) — mirroring
 * AdminAcademicPage.js#createAcademicTabPanel()'s 'Subjects' branch
 * for both tabs here (see this file's own header for why neither tab
 * gets the placeholder/local-state treatment Academic Years/Semesters
 * originally did).
 *
 * @param {string} sectionLabel
 * @param {() => void} refresh - rebuilds and swaps in this same tab; passed to every tab's write callbacks
 * @returns {Promise<{ panelEl: HTMLElement, students: object[], batches: object[], claimRequests: object[] }>}
 *   `students`/`batches`/`claimRequests` are returned alongside the
 *   panel so the caller can recompute the stats row from the same
 *   fetch — see this file's own header. claimRequests (pre-launch fix
 *   #3) is fetched regardless of `sectionLabel`, same as
 *   students/batches always were, so the stats row's own "Pending
 *   Requests" card (mount() below) stays live no matter which tab is
 *   actually showing.
 */
async function createStudentsTabPanel(sectionLabel, refresh) {
  const [studentsResult, batchesResult, claimRequestsResult] = await Promise.all([
    getStudents({ activeOnly: false }),
    getBatches({ activeOnly: false }),
    getClaimRequests(),
  ]);
  if (!studentsResult.success) {
    logger.warn('[AdminStudentsPage] Failed to load students:', studentsResult.error);
  }
  if (!batchesResult.success) {
    logger.warn('[AdminStudentsPage] Failed to load batches:', batchesResult.error);
  }
  if (!claimRequestsResult.success) {
    logger.warn('[AdminStudentsPage] Failed to load claim requests:', claimRequestsResult.error);
  }
  const students = studentsResult.success ? studentsResult.data : [];
  const batches = batchesResult.success ? batchesResult.data : [];
  const claimRequests = claimRequestsResult.success ? claimRequestsResult.data : [];

  if (sectionLabel === 'Requests') {
    // display_full_name (021's view) rather than student_full_name:
    // a self-submitted request has no official row yet, so the latter
    // is NULL for exactly the requests this tab exists to review.
    const nameOf = (request) => request.display_full_name || request.student_full_name || 'this student';

    const panelEl = createClaimRequestsPanel({
      requests: claimRequests,
      onApprove: (request) => logger.info('[AdminStudentsPage] "Approve" clicked — opening confirmation.', nameOf(request)),
      onApproveConfirm: async (request) => {
        const result = await approveClaimRequest(request.id);
        if (!result.success) {
          logger.warn('[AdminStudentsPage] "Approve" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't approve this request: ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminStudentsPage] Approved the profile request for "${nameOf(request)}".`);
        ensureAppShellChrome().notify(
          `"${nameOf(request)}" is now an approved student profile.`,
          { type: 'success' }
        );
        refresh();
      },
      onReject: (request) => logger.info('[AdminStudentsPage] "Reject" clicked — opening confirmation.', nameOf(request)),
      onRejectConfirm: async (request, reason) => {
        const result = await rejectClaimRequest(request.id, reason);
        if (!result.success) {
          logger.warn('[AdminStudentsPage] "Reject" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't reject this request: ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminStudentsPage] Declined the profile request for "${nameOf(request)}".`);
        refresh();
      },
    });

    return { panelEl, students, batches, claimRequests };
  }

  if (sectionLabel === 'Batches') {
    const panelEl = createBatchesPanel({
      batches,
      onAddBatch: () => logger.info('[AdminStudentsPage] "Add Batch" clicked — opening dialog.'),
      onAddBatchSubmit: async (values) => {
        const result = await createBatch(values);
        if (!result.success) {
          logger.warn('[AdminStudentsPage] "Add Batch" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't add the batch: ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminStudentsPage] Batch "${result.data.label}" created.`);
        refresh();
      },
      onEdit: (row) => logger.info('[AdminStudentsPage] "Edit" clicked — opening dialog.', row.label),
      onEditSubmit: async ({ id, ...updates }) => {
        const result = await updateBatch(id, updates);
        if (!result.success) {
          logger.warn('[AdminStudentsPage] "Save Changes" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't save the changes: ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminStudentsPage] Batch "${result.data.label}" updated.`);
        refresh();
      },
      onDelete: (row) => logger.info('[AdminStudentsPage] "Delete" clicked — opening confirmation.', row.label),
      // Fresh, on-demand per-row count — same shape as
      // AdminAcademicPage.js's own onCountResourcesForSubject, not a
      // client-side filter of the `students` array above (that array
      // can be stale by the time a specific row's "Delete" is
      // clicked; this always asks the database right then).
      onCountStudentsForBatch: async (row) => {
        const result = await getStudents({ batchId: row.id, activeOnly: false });
        return result.success ? result.data.length : 0;
      },
      onDeleteConfirm: async (row) => {
        const result = await deleteBatch(row.id);
        if (!result.success) {
          logger.warn('[AdminStudentsPage] "Delete" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't delete "${row.label}": ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminStudentsPage] Batch "${row.label}" deleted.`);
        refresh();
      },
    });

    return { panelEl, students, batches, claimRequests };
  }

  // 'Students' — the default active tab.
  const panelEl = createStudentsPanel({
    students,
    batches,
    onAddStudent: () => logger.info('[AdminStudentsPage] "Add Student" clicked — opening dialog.'),
    onAddStudentSubmit: async (values) => {
      const { photo, ...fields } = values;

      const createResult = await createStudent(fields);
      if (!createResult.success) {
        logger.warn('[AdminStudentsPage] "Add Student" failed:', createResult.error);
        ensureAppShellChrome().notify(
          `Couldn't add the student: ${createResult.error || 'please try again.'}`,
          { type: 'error' }
        );
        return false; // keep the dialog open — nothing was created
      }

      const newStudent = createResult.data;
      logger.info(`[AdminStudentsPage] Student "${newStudent.full_name}" created.`);

      if (photo?.mode === 'new') {
        // FINAL ADMIN MICRO-FIX — the row now has a real id, so the
        // staged photo can be uploaded and attached. Create-then-
        // upload (reversed from Teacher's own upload-then-create)
        // specifically so uploadStudentAvatarAdmin() has an id to
        // nest the Storage path under — see that function's own doc
        // comment (services/storage.service.js).
        const uploadResult = await uploadStudentAvatarAdmin(photo.file, newStudent.id);
        if (!uploadResult.success) {
          logger.warn('[AdminStudentsPage] Student photo upload failed:', uploadResult.error);
          ensureAppShellChrome().notify(
            `"${newStudent.full_name}" was added, but the photo couldn't be uploaded — try again from Edit. (${uploadResult.error || 'please try again.'})`,
            { type: 'error' }
          );
          // The student row is real now — reopening "Add Student"
          // would create a duplicate rather than retry the photo, so
          // this closes the dialog (falls through, no `false` return)
          // instead of keeping it open. Edit is where they'd retry.
          refresh();
          return;
        }

        const attachResult = await updateStudent(newStudent.id, { avatar_path: uploadResult.data.path });
        if (!attachResult.success) {
          // Uploaded but never attached to the row — an orphaned
          // Storage object. Roll it back rather than leave it
          // unreferenced (this phase's own spec, §9).
          await deleteFile(STUDENT_AVATARS_BUCKET, uploadResult.data.path);
          logger.warn('[AdminStudentsPage] Attaching student photo failed:', attachResult.error);
          ensureAppShellChrome().notify(
            `"${newStudent.full_name}" was added, but the photo couldn't be saved — try again from Edit. (${attachResult.error || 'please try again.'})`,
            { type: 'error' }
          );
          refresh();
          return;
        }

        logger.info(`[AdminStudentsPage] Photo attached to "${newStudent.full_name}".`);
      }

      refresh();
    },
    onEdit: (row) => logger.info('[AdminStudentsPage] "Edit" clicked — opening dialog.', row.full_name),
    onEditSubmit: async ({ id, photo, ...updates }) => {
      // The row's pre-edit avatar_path — needed after a successful
      // save to know whether (and what) to clean up in Storage. Read
      // from this tab's own already-fetched `students`, the same
      // snapshot EditStudentDialog.js's `student` prop was built from.
      const previousAvatarPath = students.find((s) => s.id === id)?.avatar_path ?? null;

      let uploadedPath; // set only if this attempt uploads a brand-new photo
      if (photo?.mode === 'new') {
        const uploadResult = await uploadStudentAvatarAdmin(photo.file, id);
        if (!uploadResult.success) {
          logger.warn('[AdminStudentsPage] Student photo upload failed:', uploadResult.error);
          ensureAppShellChrome().notify(
            `Couldn't upload the new photo: ${uploadResult.error || 'please try again.'}`,
            { type: 'error' }
          );
          return false; // keep the dialog open — nothing was changed yet
        }
        uploadedPath = uploadResult.data.path;
        updates.avatar_path = uploadedPath;
      } else if (photo?.mode === 'removed') {
        updates.avatar_path = null;
      }
      // photo?.mode === 'unchanged' (or absent) — avatar_path stays
      // out of `updates` entirely, so updateStudent() leaves it as-is.

      const result = await updateStudent(id, updates);
      if (!result.success) {
        // The database write is what actually matters here — if it
        // failed, keep the old photo showing and clean up only what
        // THIS attempt just uploaded (this phase's own spec, §10:
        // "Keep the old photo. Delete the newly uploaded replacement.
        // Report the failure.").
        if (uploadedPath) await deleteFile(STUDENT_AVATARS_BUCKET, uploadedPath);
        logger.warn('[AdminStudentsPage] "Save Changes" failed:', result.error);
        ensureAppShellChrome().notify(
          `Couldn't save the changes: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return false; // keep the dialog open so the admin can retry
      }

      // Only now — after the new state is safely persisted — clean up
      // whatever it just replaced or removed. A legacy external
      // avatar_url is never a Storage object this app owns, so it's
      // never touched here regardless (this phase's own spec, §10).
      if (previousAvatarPath && (photo?.mode === 'new' || photo?.mode === 'removed')) {
        const cleanupResult = await deleteFile(STUDENT_AVATARS_BUCKET, previousAvatarPath);
        if (!cleanupResult.success) {
          // Non-fatal — the student row is already correct; this just
          // leaves one orphaned object in Storage for later cleanup.
          logger.warn('[AdminStudentsPage] Old student photo cleanup failed (non-fatal):', cleanupResult.error);
        }
      }

      logger.info(`[AdminStudentsPage] Student "${result.data.full_name}" updated.`);
      refresh();
    },
    onDelete: (row) => logger.info('[AdminStudentsPage] "Delete" clicked — opening confirmation.', row.full_name),
    onDeleteConfirm: async (row) => {
      const result = await deleteStudent(row.id);
      if (!result.success) {
        logger.warn('[AdminStudentsPage] "Delete" failed:', result.error);
        ensureAppShellChrome().notify(
          `Couldn't delete "${row.full_name}": ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return;
      }
      logger.info(`[AdminStudentsPage] Student "${row.full_name}" deleted.`);
      refresh();
    },
    // Sprint 2 Phase 4 (Student Profile Claiming) — mirrors onDelete/
    // onDeleteConfirm above exactly; adminRemoveClaim() is a plain
    // .update() through the students table's existing admin RLS
    // policy, not an RPC (see that function's own doc comment), so
    // there's nothing else this callback needs to do differently from
    // onDeleteConfirm's own shape.
    onRemoveClaim: (row) => logger.info('[AdminStudentsPage] "Remove Claim" clicked — opening confirmation.', row.full_name),
    onRemoveClaimConfirm: async (row) => {
      const result = await adminRemoveClaim(row.id);
      if (!result.success) {
        logger.warn('[AdminStudentsPage] "Remove Claim" failed:', result.error);
        ensureAppShellChrome().notify(
          `Couldn't remove the claim on "${row.full_name}": ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return;
      }
      logger.info(`[AdminStudentsPage] Claim removed from "${row.full_name}".`);
      refresh();
    },
  });

  return { panelEl, students, batches, claimRequests };
}

export class AdminStudentsPage extends BasePage {
  constructor() {
    super({ title: 'Student Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_STUDENTS,
      activeRouteId: 'admin-students',
      container,
    });

    // Denied: AdminLayout.js already handled it — redirected to
    // "/login" (no session) or rendered "Access Restricted" in
    // place inside `container` (signed in, just not admin/super
    // admin) — see createAdminLayout()'s own header.
    if (!layout) return;
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Student Manager' }));
    header.appendChild(createElement('p', {
      text: 'Manage the student directory and the batches used to organize it.',
    }));
    layout.contentEl.appendChild(header);

    // ── Stats row — loading placeholder now, replaced once the first
    // fetch resolves, and again after every tab switch/write. See
    // this file's own header for why every tab's fetch feeds it.
    // "Pending Requests" added by pre-launch fix #3 — see this
    // section's own renderStats() below for the live value. ──
    let statsGridEl = createStatGrid([
      { label: 'Total Students', value: 0, icon: '🧑\u200d🎓', note: 'Loading…' },
      { label: 'Total Batches', value: 0, icon: '🎓', note: 'Loading…' },
      { label: 'Active Batches', value: 0, icon: '✅', note: 'Loading…' },
      { label: 'Inactive Batches', value: 0, icon: '⏸️', note: 'Loading…' },
      { label: 'Pending Profiles', value: 0, icon: '📥', note: 'Loading…' },
    ]);
    statsGridEl.style.marginBottom = '24px';
    layout.contentEl.appendChild(statsGridEl);

    /** Rebuilds the stats row from `students`/`batches`/`claimRequests` — same "no update-in-place API, always build a fresh grid and replaceChild" recipe AdminUsersPage.js's own renderStats() uses. */
    function renderStats(students, batches, claimRequests, studentCountResult) {
      // Same exact count the homepage shows. If that call failed, the rows already
      // loaded for this tab are the best available figure.
      if (!studentCountResult?.success) logger.warn('[AdminStudentsPage] getStudentCount() failed; using the loaded list length:', studentCountResult?.error);
      const totalStudents = studentCountResult?.success && Number.isFinite(studentCountResult.data)
        ? studentCountResult.data
        : students.length;
      const activeBatches = batches.filter((b) => b.is_active).length;
      const pendingRequests = claimRequests.filter((r) => r.status === 'pending').length;
      const nextStatsGridEl = createStatGrid([
        { label: 'Total Students', value: totalStudents, icon: '🧑\u200d🎓', note: 'Live' },
        { label: 'Total Batches', value: batches.length, icon: '🎓', note: 'Live' },
        { label: 'Active Batches', value: activeBatches, icon: '✅', note: 'Live' },
        { label: 'Inactive Batches', value: batches.length - activeBatches, icon: '⏸️', note: 'Live' },
        { label: 'Pending Profiles', value: pendingRequests, icon: '📥', note: pendingRequests ? 'Needs review' : 'Live' },
      ]);
      nextStatsGridEl.style.marginBottom = '24px';
      layout.contentEl.replaceChild(nextStatsGridEl, statsGridEl);
      statsGridEl = nextStatsGridEl;
    }

    // Section nav + the one active content panel below it — same
    // "local state inside mount(), gone on unmount()" shape as
    // AdminAcademicPage.js. "Students" starts active.
    let activeSection = STUDENT_SECTIONS[0];

    const subNav = createElement('nav', {
      classNames: ['students-subnav'],
      attrs: {
        'aria-label': 'Student manager sections',
        style: 'display:flex;align-items:center;gap:8px;margin:0 0 24px;flex-wrap:wrap;',
      },
    });

    const navButtonsBySection = new Map();
    let activePanelEl = null;

    const renderActiveSection = async () => {
      const [{ panelEl, students, batches, claimRequests }, studentCountResult] = await Promise.all([
        createStudentsTabPanel(activeSection, renderActiveSection),
        // Authoritative headcount — services/students.service.js#getStudentCount().
        getStudentCount(),
      ]);
      if (activePanelEl) {
        layout.contentEl.replaceChild(panelEl, activePanelEl);
      } else {
        layout.contentEl.appendChild(panelEl);
      }
      activePanelEl = panelEl;
      renderStats(students, batches, claimRequests, studentCountResult);
    };

    STUDENT_SECTIONS.forEach((label) => {
      const button = createStudentsSectionNavButton(label, label === activeSection);

      button.addEventListener('click', () => {
        if (label === activeSection) return; // already showing this section

        activeSection = label;
        navButtonsBySection.forEach((btn, btnLabel) => {
          setStudentsSectionNavButtonActive(btn, btnLabel === activeSection);
        });

        renderActiveSection();
      });

      navButtonsBySection.set(label, button);
      subNav.appendChild(button);
    });

    layout.contentEl.appendChild(subNav);
    await renderActiveSection();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminStudentsPage;

/**
 * pages/students/StudentsPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the public Student Directory (Sprint 2 Phase 2,
 * `/students`) — a read-only, searchable, batch-filterable grid of
 * every student in an active batch. No editing, no admin CRUD (later
 * phases against this same schema) — see this file's own Phase 4 note
 * further down for Student Profile Claiming, which is no longer "a
 * later phase" and does touch this page.
 *
 * Same overall shape as pages/vault/VaultPage.js's semester-scoped
 * flat view, its closest existing analogue (toolbar → status line →
 * skeleton-filled grid → fetch → real cards, all in one flat list, no
 * hub/detail split): fetch the small lookup list first (batches, for
 * the toolbar's filter — same order VaultPage.js fetches categories
 * before resources), then fetch the full student list ONCE and do all
 * search/batch filtering client-side afterward
 * (filterStudents() below), same "fetch once, filter in memory,
 * debounce only the re-render" shape as VaultPage.js's own
 * filterAndSortResources() + ResourceToolbar's debounced search — see
 * components/students/StudentToolbar.js's header for why that's the
 * right reuse of "the project's existing debounce pattern" here,
 * rather than re-querying Supabase on every keystroke. No sort
 * control and no session-persisted filter state (services/
 * navigationState.service.js): neither is asked for in this sprint's
 * scope, and getStudents() already returns rows in alphabetical order
 * (see that file's header), so this page adds nothing this brief
 * doesn't call for.
 *
 * FEATURE 3 (Larger Student Profile Popout) made every card clickable
 * — see openProfileModal()/StudentProfileModal.js below. Purely
 * additive: no existing click target (the Facebook link, the toolbar,
 * ProfileRequestStatus.js's own buttons) changed behavior.
 *
 * Loading states go one step further than VaultPage.js's own: that
 * page silently falls back to an empty list on a failed fetch (no
 * distinct error UI exists there today). This sprint's brief
 * explicitly asks for a real Error state alongside Skeleton and
 * Empty, so a failed getStudents() call here shows a dedicated
 * error empty-state with a Retry action — reusing
 * components/common/EmptyState.js exactly as-is (same component
 * Vault's own empty states use), just applied to a third scenario
 * that component was always generic enough to cover. A failed
 * getBatches() call, by contrast, degrades softly (log + empty
 * filter options, page still works) — same treatment VaultPage.js
 * already gives a failed getCategories() call, since batches here are
 * a secondary lookup for the toolbar, not the page's primary content.
 *
 * Sprint 2 Phase 4 (Student Profile Claiming) added the getCurrentUser()/
 * getMyClaimedStudent() calls and the claim state/handlers inside
 * _loadAndRender() below — "No editing. No claiming. No admin CRUD."
 * in this file's own opening line described this page exactly through
 * that phase; claiming has now arrived, and only claiming (no editing,
 * no admin CRUD still apply and remain true). Every read call this
 * page made before this phase (getBatches/getStudents) is unchanged.
 * Anonymous visitors see no Claim action anywhere on this page (no
 * extra network calls are made for them either — see
 * _loadAndRender()); a signed-in visitor with no claim of their own
 * sees one on every unclaimed card; a signed-in visitor who already
 * claims a row sees it as "Claimed by you" and gets no Claim action
 * on any other row. See components/students/StudentCard.js and
 * components/students/ClaimConfirmationDialog.js for the badge/
 * button/dialog themselves.
 *
 * Pre-launch fix #3 (Admin-Approved Profile Claim Requests) made
 * claiming admin-approved. Pre-launch fix #3b
 * (Student-Submitted Profile Onboarding) then removed the
 * directory-selection step entirely, which is what this page looks
 * like now:
 *
 *   * There is NO per-card "Claim this profile" action anymore, on any
 *     row, for anyone. A student no longer has to find themselves in
 *     this directory to get an account (this phase's own §7/§13), so
 *     the button, its confirmation dialog, and the isPendingClaim/
 *     canClaim plumbing that fed them are all gone from here and from
 *     components/students/StudentCard.js. The directory is a
 *     directory again: browse, search, filter.
 *   * A signed-in visitor with no claimed profile instead sees ONE
 *     status panel above the toolbar
 *     (components/students/ProfileRequestStatus.js) — "Create Your
 *     Student Profile", or their pending/declined request's status —
 *     rendered from the single row getMyProfileRequest() returns, the
 *     same row pages/account/AccountPage.js renders from, so the two
 *     pages can never disagree (§12).
 *   * Submitting is handled by pages/common/profileRequestFlow.js,
 *     shared with the Account page for the same reason.
 *   * Anonymous visitors still cause zero extra network calls, and
 *     an already-claimed visitor still sees their own row badged
 *     "Claimed by you" exactly as before — no existing claimed
 *     student's experience changes (§14).
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import {
  getBatches, getStudents,
  getCurrentUser, getMyClaimedStudent, getMyProfileRequest,
} from '../../services/index.js';
import { createStudentToolbar } from '../../components/students/StudentToolbar.js';
import { createStudentCard, createStudentCardSkeleton } from '../../components/students/StudentCard.js';
import { createStudentProfileModal } from '../../components/students/StudentProfileModal.js';
import { createProfileRequestStatus } from '../../components/students/ProfileRequestStatus.js';
import { openProfileRequestDialog } from '../common/profileRequestFlow.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { logger } from '../../utils/logger.js';

const SKELETON_COUNT = 8; // same as VaultPage.js's SKELETON_COUNT

/**
 * Pure filter — takes the full student list and the current toolbar
 * state, returns a new array. Never mutates `students`. No sort pass:
 * getStudents() already orders by full_name and .filter() preserves
 * relative order, so the grid stays alphabetical without needing one
 * — see students.service.js's header.
 *
 * @param {object[]} students - already-flattened rows from getStudents()
 * @param {{ search: string, batchId: string }} state
 * @returns {object[]}
 */
function filterStudents(students, state) {
  const query = state.search.trim().toLowerCase();

  return students.filter((student) => {
    if (state.batchId && student.batch_id !== state.batchId) return false;

    if (query) {
      const haystack = `${student.full_name} ${student.nickname || ''}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

export class StudentsPage extends BasePage {
  constructor() {
    super({ title: 'Student Directory' });
  }

  async mount(container) {
    removeChildren(container);

    const page = createElement('div', { classNames: ['students-page'] });

    // ── Header — same structure/classes-with-a-different-prefix as
    // VaultPage.js's own header (home link, eyebrow, h1, subtitle) ──
    const header = createElement('header', { classNames: ['students-header'] });
    header.appendChild(createElement('a', {
      classNames: ['students-home-link'],
      attrs: { href: '/', 'aria-label': 'ChE Vault home' },
    }, [
      createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }),
      createElement('span', { text: 'Home' }),
    ]));
    header.appendChild(createElement('p', { classNames: ['students-eyebrow'], text: 'RUET · Chemical Engineering' }));
    header.appendChild(createElement('h1', { text: 'Student Directory' }));
    header.appendChild(createElement('p', {
      classNames: ['students-subtitle'],
      text: 'Browse students across every batch — search by name, or filter to one batch at a time.',
    }));
    page.appendChild(header);

    const mainEl = createElement('div', { classNames: ['students-main'] });
    page.appendChild(mainEl);

    container.appendChild(page);

    await this._loadAndRender(mainEl);
  }

  /**
   * The data-dependent body (toolbar + status line + grid). Split out
   * from mount() so a failed load's Retry action can re-run just this
   * part without re-building the static header above it.
   * @param {HTMLElement} mainEl
   */
  async _loadAndRender(mainEl) {
    removeChildren(mainEl);

    // Batches fetched first (small, fast) so the toolbar can render
    // with real filter options right away — same order VaultPage.js
    // fetches categories before resources.
    const batchesResult = await getBatches();
    if (!batchesResult.success) {
      logger.warn('[StudentsPage] Failed to load batches:', batchesResult.error);
    }
    const batchOptions = (batchesResult.success ? batchesResult.data : [])
      .map((batch) => ({ value: batch.id, label: batch.label }));

    let state = { search: '', batchId: '' };

    const toolbar = createStudentToolbar({
      batchOptions,
      onChange: (nextState) => {
        state = { ...state, ...nextState };
        renderGrid();
      },
    });
    mainEl.appendChild(toolbar.el);

    const statusEl = createElement('p', {
      classNames: ['students-status'],
      attrs: { 'aria-live': 'polite' },
      text: 'Loading students…',
    });
    mainEl.appendChild(statusEl);

    const gridEl = createElement('div', {
      classNames: ['students-grid'],
      attrs: { 'aria-label': 'Students', 'aria-busy': 'true' },
    });
    mainEl.appendChild(gridEl);

    for (let i = 0; i < SKELETON_COUNT; i += 1) {
      gridEl.appendChild(createStudentCardSkeleton());
    }

    const studentsResult = await getStudents({ activeOnly: true });
    gridEl.removeAttribute('aria-busy');

    // Hard error state — see this file's header for why this is a
    // distinct branch from the soft-degrade above.
    if (!studentsResult.success) {
      removeChildren(gridEl);
      statusEl.textContent = 'Failed to load the student directory.';
      gridEl.appendChild(createEmptyState({
        icon: '⚠️',
        title: "Couldn't load the student directory.",
        message: studentsResult.error || 'Something went wrong. Please try again.',
        actionLabel: 'Retry',
        onAction: () => this._loadAndRender(mainEl),
      }));
      return;
    }

    const allStudents = studentsResult.data;

    // ── Profile state (pre-launch fix #3b) — fetched once per load,
    // after the hard-error return above so a failed directory load
    // never bothers with it. Zero extra calls for an anonymous
    // visitor (see this file's header): getMyClaimedStudent() and
    // getMyProfileRequest() only ever run once we already know
    // someone is signed in, and the second is skipped entirely once
    // we know they're already claimed — an approved student's request
    // history no longer matters, and the status panel is not shown to
    // them at all.
    //
    // Note what is NOT here anymore: no myPendingRequestStudentId, no
    // per-row claimability, no claim handlers. Nothing about a
    // specific directory ROW is part of onboarding now, so this page
    // keeps exactly one piece of viewer state that the grid reads
    // (myClaimedStudentId, for the "Claimed by you" badge) — the same
    // badge it showed before this phase, unchanged.
    const currentUser = await getCurrentUser();
    const isSignedIn = Boolean(currentUser);

    let myClaimedStudentId = null;
    if (isSignedIn) {
      const myClaimResult = await getMyClaimedStudent();
      if (myClaimResult.success) {
        myClaimedStudentId = myClaimResult.data?.id ?? null;
      } else {
        logger.warn("[StudentsPage] Failed to load the signed-in user's claimed profile:", myClaimResult.error);
      }
    }

    let statusPanelEl = null;

    /**
     * Swaps in a fresh status panel (or none) above the toolbar — used
     * for the initial render below and again after a successful
     * submission, so a stale "declined" panel never lingers once a new
     * request replaces it. Declared before its first call only so it
     * reads top-to-bottom; function declarations are hoisted, so the
     * order itself changes nothing.
     *
     * @param {object|null} request - a claim_requests_with_context row
     *   from getMyProfileRequest(), or null for "no request yet".
     */
    function renderStatusPanel(request) {
      statusPanelEl?.remove();
      statusPanelEl = createProfileRequestStatus({
        request,
        variant: 'banner',
        onCreate: () => openProfileRequest(null),
        onResubmit: (rejected) => openProfileRequest(rejected),
      });
      if (statusPanelEl) mainEl.insertBefore(statusPanelEl, toolbar.el);
    }

    /**
     * Opens the shared create/resubmit flow
     * (pages/common/profileRequestFlow.js — see that file for why the
     * upload/RPC/rollback work lives there rather than here) and, on
     * success, re-reads the caller's own request so the panel reflects
     * the real stored row rather than an optimistic stand-in. That
     * re-read is cheap (one filtered SELECT) and removes a whole class
     * of "the banner says one thing, the database says another" bug
     * the previous implementation had to hand-build a fake row to
     * avoid.
     *
     * @param {object|null} request - the rejected request being edited, or null for a first submission
     */
    async function openProfileRequest(request) {
      await openProfileRequestDialog({
        email: currentUser?.email || '',
        request,
        onSubmitted: async () => {
          const refreshed = await getMyProfileRequest();
          renderStatusPanel(refreshed.success ? refreshed.data : { status: 'pending' });
        },
      });
    }

    if (isSignedIn && !myClaimedStudentId) {
      const myRequestResult = await getMyProfileRequest();
      if (myRequestResult.success) {
        renderStatusPanel(myRequestResult.data);
      } else {
        logger.warn("[StudentsPage] Failed to load the signed-in user's profile request:", myRequestResult.error);
        // Soft-degrade to the "no request yet" panel rather than
        // showing nothing: an unclaimed student who can't see their
        // own status still needs a way in, and submit_student_profile_request()
        // itself rejects a duplicate pending submission with a clear
        // message if they already had one (021, Section 4).
        renderStatusPanel(null);
      }
    }

    function handleResetFilters() {
      state = { search: '', batchId: '' };
      toolbar.setState(state);
      renderGrid();
    }

    /**
     * FEATURE 3 (Larger Student Profile Popout). Opens
     * StudentProfileModal.js for one card — `isOwnClaim` is computed
     * the exact same way renderGrid() below already computes it for
     * StudentCard.js's own badge, so the modal and the card it was
     * opened from never disagree about "Claimed" vs "Claimed by you".
     * Appended to `mainEl` (present for this whole _loadAndRender()
     * call) rather than `gridEl` specifically, so the modal survives a
     * filter change re-rendering the grid underneath it.
     * @param {object} student
     */
    function openProfileModal(student) {
      const modal = createStudentProfileModal(student, {
        isOwnClaim: isSignedIn && student.id === myClaimedStudentId,
      });
      mainEl.appendChild(modal);
    }

    function renderGrid() {
      const visible = filterStudents(allStudents, state);
      removeChildren(gridEl);

      const batchIsEmpty = Boolean(state.batchId)
        && !allStudents.some((student) => student.batch_id === state.batchId);

      if (allStudents.length === 0) {
        gridEl.appendChild(createEmptyState({
          icon: '🎓',
          title: 'No students yet.',
          message: 'The directory is empty right now — check back soon.',
        }));
      } else if (visible.length === 0 && batchIsEmpty) {
        gridEl.appendChild(createEmptyState({
          icon: '🗂️',
          title: 'No students in this batch yet.',
          message: 'Try a different batch, or browse everyone.',
          actionLabel: 'Show All Batches',
          onAction: handleResetFilters,
        }));
      } else if (visible.length === 0) {
        gridEl.appendChild(createEmptyState({
          icon: '🔍',
          title: 'No matching students.',
          message: 'Try a different search term or batch.',
          actionLabel: 'Reset Filters',
          onAction: handleResetFilters,
        }));
      } else {
        // `isOwnClaim` is the only option left — the Claim button and
        // its pending state are gone (see this file's header).
        // `onOpenProfile` is new (FEATURE 3) — see openProfileModal()
        // above.
        visible.forEach((student) => gridEl.appendChild(createStudentCard(student, {
          isOwnClaim: isSignedIn && student.id === myClaimedStudentId,
          onOpenProfile: openProfileModal,
        })));
      }

      const total = allStudents.length;
      statusEl.textContent = `Showing ${visible.length} of ${total} student${total === 1 ? '' : 's'}`;
    }

    renderGrid();
  }

  unmount() {
    // Nothing to tear down: no timers or subscriptions outlive mount()
    // beyond StudentToolbar.js's own debounce, a plain setTimeout
    // scoped to elements discarded along with `container` — same note
    // as VaultPage.js's own unmount().
  }
}

export default StudentsPage;

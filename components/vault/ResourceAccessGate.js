/**
 * components/vault/ResourceAccessGate.js
 * ─────────────────────────────────────────────────────────────────
 * "Members Only" gate rendered in place of the resource grid/hub when
 * the current visitor isn't allowed to browse academic resources —
 * the client-side UX half of database/migrations/
 * 019_academic_resources_members_only.sql's access rule (claimed
 * student or Admin/Super Admin only; the migration's RLS policies are
 * the actual enforcement — this component only exists so an
 * unauthorized visitor sees a clear, honest state instead of a
 * confusing empty Vault).
 *
 * Two copy variants, chosen by the caller via `signedIn`:
 *
 *   signedIn = false -> anonymous visitor. Primary action is "Sign
 *                       In", linking to /login?redirect=<current
 *                       path> — same query-param convention
 *                       pages/account/AccountPage.js and
 *                       layouts/AdminLayout.js already use, so
 *                       pages/auth/LoginPage.js's own
 *                       resolveRedirectTarget() sends the visitor
 *                       back to whichever page rendered this gate.
 *   signedIn = true  -> authenticated but has no approved student
 *                       profile yet. Primary action is "Create
 *                       Profile", linking to the Student Directory
 *                       route, which is where the "Create Your Student
 *                       Profile" panel
 *                       (components/students/ProfileRequestStatus.js)
 *                       renders for exactly this visitor. Pre-launch
 *                       fix #3b: the destination is unchanged, but
 *                       what waits there is — a student no longer
 *                       hunts for their own row to claim, they submit
 *                       their own profile for admin review (see
 *                       database/migrations/021_student_profile_requests.sql).
 *                       The copy below says so, because "Claim" would
 *                       now describe a step that no longer exists.
 *                       This same variant covers a PENDING request
 *                       too: pending is deliberately not member
 *                       access (§11), and the panel on the
 *                       destination page is what shows that status —
 *                       this gate stays one honest "not yet" message
 *                       rather than growing a third variant that
 *                       would need its own request fetch to decide.
 *
 * Both variants also show a "Back to Home" secondary link — plain
 * <a href="/">, no data-router-link, matching how every other
 * cross-app-root link in this codebase (e.g. the Vault header's own
 * "Home" link) already navigates.
 *
 * Shared by pages/vault/VaultPage.js and pages/search/SearchPage.js
 * (both gated by the exact same rule) so the copy/markup can't drift
 * between the two — the same reasoning this folder's ResourceCard.js
 * and ResourceToolbar.js are already shared by both pages today.
 *
 * Deciding WHO is authorized (getCurrentUser() + permissions.isAdmin()
 * + getMyClaimedStudent()) is each page's own job, per
 * components/README.md's "components never import a
 * services/*.service.js module" rule — this file only renders the
 * result of that decision. Content-agnostic in the sense that rule
 * asks for (props in, plain HTMLElement out) even though, unlike
 * components/common/EmptyState.js, its copy is specific to this one
 * feature rather than caller-supplied — a deliberately narrower,
 * purpose-built component rather than a prop bolted onto EmptyState.js
 * for a shape (two link actions, not one callback action) that one
 * doesn't have today.
 *
 * Reuses the existing .empty-state / .empty-state-icon /
 * .empty-state-title / .empty-state-message classes
 * (styles/pages/vault.css) for the same look every other empty/gate
 * state in the app already has — only the two-action row is new
 * (.access-gate-actions / .access-gate-action-secondary, same
 * stylesheet). Both pages already load vault.css (there is no
 * separate search.css — see pages/search/index.html), so this needs
 * no new stylesheet of its own.
 *
 * Pre-launch fix #1: every href below now reads
 * `ROUTES.<X>.historyPath || ROUTES.<X>.path`, the exact idiom
 * services/router.service.js / layouts/AdminLayout.js / the auth
 * pages all already use (see config/routes.config.js's own
 * `historyPath` field reference) — instead of this file's own
 * previous hardcoded path strings. Those were wrong for STUDENTS
 * specifically: `path: '/students'` is a short lookup key, not a
 * real location (the file lives at `pages/students/`, served at
 * `/pages/students` — see routes.config.js's STUDENTS entry) — and
 * this file's anchors are plain `<a href>`, not `data-router-link`,
 * so nothing ever translated `/students` into somewhere real. Every
 * click landed on a 404. LOGIN and HOME both happened to already sit
 * at a real, direct-200 path, so only the "Claim Profile" link (the
 * signedIn=true case) was ever actually broken — but all three now
 * go through the same lookup on principle, so this can't quietly
 * regress the same way again if any of the three ever gets its own
 * historyPath later.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';

/**
 * @param {{ signedIn: boolean }} props
 * @returns {HTMLElement} <div class="empty-state access-gate">
 */
export function createResourceAccessGate({ signedIn = false } = {}) {
  const loginHref = ROUTES.LOGIN.historyPath || ROUTES.LOGIN.path;
  const studentsHref = ROUTES.STUDENTS.historyPath || ROUTES.STUDENTS.path;
  const homeHref = ROUTES.HOME.historyPath || ROUTES.HOME.path;

  const copy = signedIn
    ? {
        title: 'Create Your Student Profile',
        lines: [
          'Academic materials unlock once an administrator approves your student profile.',
          'If you have already submitted one, it is waiting for review.',
        ],
        actionLabel: 'Create Profile',
        actionHref: studentsHref,
      }
    : {
        title: 'ChE Vault Members Only',
        lines: [
          'Academic materials are available to students with an approved ChE Vault profile.',
          'Sign in to continue.',
        ],
        actionLabel: 'Sign In',
        actionHref: `${loginHref}?redirect=${encodeURIComponent(window.location.pathname)}`,
      };

  const gate = createElement('div', {
    classNames: ['empty-state', 'access-gate'],
    attrs: { role: 'status' },
  });

  gate.appendChild(createElement('div', {
    classNames: ['empty-state-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '🔒',
  }));
  gate.appendChild(createElement('p', { classNames: ['empty-state-title'], text: copy.title }));
  copy.lines.forEach((line) => {
    gate.appendChild(createElement('p', { classNames: ['empty-state-message'], text: line }));
  });

  gate.appendChild(createElement('div', { classNames: ['access-gate-actions'] }, [
    createElement('a', {
      classNames: ['empty-state-action'],
      attrs: { href: copy.actionHref },
      text: copy.actionLabel,
    }),
    createElement('a', {
      classNames: ['access-gate-action-secondary'],
      attrs: { href: homeHref },
      text: 'Back to Home',
    }),
  ]));

  return gate;
}

export default createResourceAccessGate;

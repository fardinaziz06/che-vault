/**
 * pages/account/AccountPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the My Account page (`/account`) — Phase 1 (My
 * Account). A signed-in user's own read-only profile: avatar,
 * display name, role, email, and (if available) their account
 * created date, plus sign-out. Not an admin page — extends
 * pages/common/BasePage.js directly, the same way VaultPage.js and
 * SearchPage.js do. layouts/AdminLayout.js is deliberately not used
 * here: that layout composes the Admin Console's sidebar/topbar
 * chrome, which has no place on a personal account page every role
 * (Student included) can open.
 *
 * Auth check: getCurrentUser() (services/auth.service.js) is the
 * same server-validated call layouts/AdminLayout.js's own route
 * guard uses for the same reason — gating something session-
 * sensitive, not just toggling nav UI (see that file's header on why
 * it prefers this over the local-only getSession()). No signed-in
 * user -> redirect to "/login?redirect=<path>", the exact shape
 * AdminLayout.js and services/router.service.js's _canActivate()
 * already redirect with, so pages/auth/LoginPage.js's own
 * resolveRedirectTarget() sends the person back here after signing
 * in. This route has no role restriction (config/routes.config.js's
 * ACCOUNT sets minRole to the lowest tier for every authenticated
 * role — see that file's header for why that's not an omission), so
 * unlike AdminLayout.js there's no second "signed in but not
 * admitted" branch to handle here — the only way in is being signed
 * in at all.
 *
 * Profile data: getCurrentUserProfile() (services/user.service.js)
 * for display_name / avatar_url / role / created_at — the one
 * `profiles` row already keyed to the signed-in user, no new query
 * shape. Email isn't a `profiles` column (see that file's header);
 * it comes from the same `user` object the auth check above already
 * fetched, so this never calls getCurrentUser() twice.
 *
 * Read-only by design (Phase 1 scope) — no editing, no password
 * change, no avatar upload. Logout reuses services/auth.service.js's
 * existing signOut(), the same call layouts/AdminLayout.js's Topbar
 * already wires up, redirecting Home afterward exactly as that does.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { getCurrentUser, getCurrentUserProfile, signOut } from '../../services/index.js';
import { ROLE_LABELS } from '../../config/roles.config.js';
import { formatDate } from '../../utils/formatters.js';
import { logger } from '../../utils/logger.js';

const LOGIN_REDIRECT = '/login'; // same constant/value layouts/AdminLayout.js defines for the same purpose
const HOME_REDIRECT = '/'; // logout destination — same as AdminLayout.js's Topbar onLogout

export class AccountPage extends BasePage {
  constructor() {
    super({ title: 'My Account' });
  }

  async mount(container) {
    const user = await getCurrentUser();

    if (!user) {
      // Same redirect shape AdminLayout.js's route guard and
      // router.service.js's _canActivate() already use for "not
      // signed in" — LoginPage.js reads ?redirect= and only ever
      // follows a same-origin, relative path back to it.
      window.location.replace(`${LOGIN_REDIRECT}?redirect=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    const profileResult = await getCurrentUserProfile();
    if (!profileResult.success) {
      logger.warn('[AccountPage] Failed to load profile:', profileResult.error);
    }

    removeChildren(container);
    container.appendChild(this._buildView({
      user,
      profile: profileResult.success ? profileResult.data : null,
      profileLoadFailed: !profileResult.success,
    }));
  }

  /**
   * @param {{
   *   user: import('@supabase/supabase-js').User,
   *   profile: { display_name?: string, avatar_url?: string, role?: string, created_at?: string }|null,
   *   profileLoadFailed: boolean,
   * }} data
   * @returns {HTMLElement}
   */
  _buildView({ user, profile, profileLoadFailed }) {
    const displayName = profile?.display_name || user.email || 'Signed in';
    const roleKey = profile?.role || 'student';
    const roleLabel = ROLE_LABELS[roleKey] || 'Student';
    const initial = displayName.trim().charAt(0).toUpperCase() || '?';

    const page = createElement('div', { classNames: ['account-page'] });

    // ── Header ──
    const header = createElement('header', { classNames: ['account-header'] });
    header.appendChild(createElement('p', { classNames: ['account-eyebrow'], text: 'RUET · Chemical Engineering' }));
    header.appendChild(createElement('h1', { text: 'My Account' }));
    page.appendChild(header);

    // ── Profile card ──
    const card = createElement('section', {
      classNames: ['account-card'],
      attrs: { 'aria-label': 'Account details' },
    });

    // Avatar (real image if the profile has one; otherwise an
    // initial-letter fallback — the same fallback
    // components/dashboard/Topbar.js already uses for the Admin
    // Console's own avatar, so a user without one sees the same
    // treatment everywhere, not two different placeholders).
    const avatar = createElement('div', {
      classNames: ['account-avatar'],
      attrs: { 'aria-hidden': 'true' },
    });
    if (profile?.avatar_url) {
      const img = createElement('img', { attrs: { src: profile.avatar_url, alt: '' } });
      // Falls back to the initial if the URL is broken/unreachable,
      // rather than leaving a broken-image icon on an otherwise clean
      // card — no avatar upload exists yet to guarantee this is
      // always valid (see this file's header).
      img.addEventListener('error', () => {
        img.remove();
        avatar.textContent = initial;
      }, { once: true });
      avatar.appendChild(img);
    } else {
      avatar.textContent = initial;
    }

    const nameBlock = createElement('div', { classNames: ['account-name-block'] });
    nameBlock.appendChild(createElement('p', { classNames: ['account-display-name'], text: displayName }));
    nameBlock.appendChild(createElement('span', {
      classNames: ['account-role-badge', `account-role-badge--${roleKey}`],
      text: roleLabel,
    }));

    card.appendChild(createElement('div', { classNames: ['account-identity'] }, [avatar, nameBlock]));

    // Fields
    const fields = createElement('dl', { classNames: ['account-fields'] });
    fields.appendChild(this._buildField('Email', user.email || '—'));
    if (profile?.created_at) {
      fields.appendChild(this._buildField('Account Created', formatDate(profile.created_at)));
    }
    card.appendChild(fields);

    if (profileLoadFailed) {
      card.appendChild(createElement('p', {
        classNames: ['account-load-note'],
        text: "Some account details couldn't be loaded — try refreshing the page.",
      }));
    }

    // Logout — reuses the existing signOut() implementation as-is;
    // no new auth logic here.
    const logoutBtn = createElement('button', {
      classNames: ['account-logout-btn'],
      attrs: { type: 'button' },
      text: 'Log Out',
    });
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      logoutBtn.textContent = 'Logging out…';
      await signOut();
      window.location.href = HOME_REDIRECT;
    });
    card.appendChild(logoutBtn);

    page.appendChild(card);
    return page;
  }

  /**
   * One <dt>/<dd> pair inside the .account-fields <dl>.
   * @param {string} label
   * @param {string} value
   * @returns {HTMLElement}
   */
  _buildField(label, value) {
    return createElement('div', { classNames: ['account-field'] }, [
      createElement('dt', { text: label }),
      createElement('dd', { text: value }),
    ]);
  }

  unmount() {
    // Nothing to tear down: the logout click listener above is
    // discarded along with `container`'s children on the next
    // mount/unload, the same "no timers or subscriptions outlive
    // mount()" situation pages/vault/VaultPage.js and
    // pages/search/SearchPage.js already document for themselves.
  }
}

export default AccountPage;

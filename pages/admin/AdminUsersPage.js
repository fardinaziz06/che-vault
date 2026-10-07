/**
 * pages/admin/AdminUsersPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/users — the User Management page.
 *
 * Sprint 2 (User Management), Phase 1: graduates from a bare,
 * inherited AdminPlaceholderPage ("Coming Soon") to a real, read-only
 * page over the `profiles` table (services/user.service.js#getAllProfiles()).
 * Per this sprint's architecture investigation, `profiles` only has
 * id / display_name / role / avatar_url / created_at / updated_at
 * today — no email, no active/inactive status, no last-login — so
 * this page shows exactly what exists (avatar, name, role badge,
 * joined date) rather than inventing any of those. Role editing,
 * delete/invite/activate-deactivate, and an email or last-login
 * column are Phase 2+ concerns and are not built here.
 *
 * Follows the same "controller re-fetches, panel just re-renders"
 * pattern as AdminArchivePage.js: getAllProfiles() runs once at
 * mount() (a small dataset by definition — one department's users,
 * not a public directory) and again from the error state's "Try
 * again" action; the stat-card row is computed from that same fetch,
 * no second backend call (same recipe AdminArchivePage.js's own stats
 * row uses); the display-name search below filters entirely
 * client-side as the person types, same as every other list/filter
 * page in this codebase (AdminArchivePage.js, VaultPage.js,
 * SearchPage.js).
 *
 * A small, purpose-built search field is used here rather than
 * components/vault/ResourceToolbar.js: that component always renders
 * Subject / File Type / Sort selects alongside its search box with no
 * way to turn those off, none of which apply to a user list.
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as before (minRole: ROLES.ADMIN,
 * unchanged in config/routes.config.js).
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createStatGrid } from '../../components/dashboard/StatCard.js';
import { createUsersList, createUsersListSkeleton } from '../../components/dashboard/UsersList.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { createElement, removeChildren, debounce } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { ROLES } from '../../config/roles.config.js';
import { getAllProfiles } from '../../services/index.js';
import { logger } from '../../utils/logger.js';

const SEARCH_DEBOUNCE_MS = 200;

export class AdminUsersPage extends BasePage {
  constructor() {
    super({ title: 'User Management' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_USERS,
      activeRouteId: 'admin-users',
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
    header.appendChild(createElement('h1', { text: 'User Management' }));
    header.appendChild(createElement('p', {
      text: 'Everyone with a ChE Vault account, and what role they hold.',
    }));
    layout.contentEl.appendChild(header);

    // ── Stats row — same "loading placeholder now, replaceChild once
    // the real fetch resolves" recipe as AdminArchivePage.js's own
    // stats row. Computed entirely from the getAllProfiles() call
    // loadUsers() makes below — no second backend call. ──
    let statsGridEl = createStatGrid([
      { label: 'Total Users', value: 0, icon: '👥', note: 'Loading…' },
      { label: 'Students', value: 0, icon: '🎓', note: 'Loading…' },
      { label: 'Admins', value: 0, icon: '🛡️', note: 'Loading…' },
      { label: 'Super Admins', value: 0, icon: '👑', note: 'Loading…' },
    ]);
    statsGridEl.style.marginBottom = '24px';
    layout.contentEl.appendChild(statsGridEl);

    // ── Search — display_name only, the one text field this sprint's
    // investigation confirmed `profiles` actually has to search by. ──
    const searchField = createElement('div', { classNames: ['users-search-field'] });
    searchField.appendChild(createElement('span', {
      classNames: ['users-search-icon'],
      attrs: { 'aria-hidden': 'true' },
      text: '🔎',
    }));
    const searchInput = createElement('input', {
      classNames: ['users-search-input'],
      attrs: {
        type: 'text',
        placeholder: 'Search by name…',
        'aria-label': 'Search users by display name',
        autocomplete: 'off',
      },
    });
    const clearBtn = createElement('button', {
      classNames: ['users-search-clear'],
      attrs: { type: 'button', 'aria-label': 'Clear search' },
      text: '×',
    });
    clearBtn.hidden = true;
    searchField.appendChild(searchInput);
    searchField.appendChild(clearBtn);
    layout.contentEl.appendChild(searchField);

    const statusEl = createElement('p', {
      classNames: ['users-status'],
      attrs: { 'aria-live': 'polite' },
    });
    layout.contentEl.appendChild(statusEl);

    const listSlot = createElement('div');
    layout.contentEl.appendChild(listSlot);

    let profiles = [];
    let searchTerm = '';
    let loadFailed = false;

    /**
     * Rebuilds the stats row from whatever `profiles` currently holds.
     * StatCard.js's grid has no update-in-place API, so — same as
     * AdminArchivePage.js — this always builds a fresh grid and swaps
     * it in via replaceChild.
     */
    function renderStats() {
      const note = loadFailed ? "Couldn't load" : 'Live';
      const counts = { [ROLES.STUDENT]: 0, [ROLES.ADMIN]: 0, [ROLES.SUPER_ADMIN]: 0 };
      profiles.forEach((user) => {
        if (Object.prototype.hasOwnProperty.call(counts, user.role)) counts[user.role] += 1;
      });

      const nextStatsGridEl = createStatGrid([
        { label: 'Total Users', value: profiles.length, icon: '👥', note },
        { label: 'Students', value: counts[ROLES.STUDENT], icon: '🎓', note },
        { label: 'Admins', value: counts[ROLES.ADMIN], icon: '🛡️', note },
        { label: 'Super Admins', value: counts[ROLES.SUPER_ADMIN], icon: '👑', note },
      ]);
      nextStatsGridEl.style.marginBottom = '24px';
      layout.contentEl.replaceChild(nextStatsGridEl, statsGridEl);
      statsGridEl = nextStatsGridEl;
    }

    /** Resets the search box and re-renders — shared by the × button and the "no matches" empty state's own action. */
    function clearSearch() {
      searchTerm = '';
      searchInput.value = '';
      clearBtn.hidden = true;
      searchInput.focus();
      renderList();
    }

    /**
     * Filters `profiles` by the current search term and re-renders the
     * list slot. Only ever called once a load has finished (successfully
     * or not) — loadUsers() owns the loading/error states directly.
     */
    function renderList() {
      // loadUsers()'s failure branch owns the panel while a load has
      // failed — search/clear can still fire (see clearSearch()) but
      // must not paper over the error state with a "No users yet"
      // empty state until a retry actually succeeds.
      if (loadFailed) return;

      const term = searchTerm.trim().toLowerCase();
      const visible = term
        ? profiles.filter((user) => (user.display_name || '').toLowerCase().includes(term))
        : profiles;

      removeChildren(listSlot);

      if (profiles.length === 0) {
        listSlot.appendChild(createEmptyState({
          icon: '👥',
          title: 'No users yet',
          message: "Once people create a ChE Vault account, they'll show up here.",
        }));
      } else if (visible.length === 0) {
        listSlot.appendChild(createEmptyState({
          icon: '🔎',
          title: 'No users match your search',
          message: `No display name matches "${searchTerm.trim()}".`,
          actionLabel: 'Clear search',
          onAction: clearSearch,
        }));
      } else {
        listSlot.appendChild(createUsersList(visible));
      }

      statusEl.textContent = `Showing ${visible.length} of ${profiles.length} user${profiles.length === 1 ? '' : 's'}`;
    }

    /**
     * Fetches every profile fresh. Called once at the bottom of
     * mount() and again by the error state's "Try again" action.
     */
    async function loadUsers() {
      searchInput.disabled = true;
      clearBtn.disabled = true;
      removeChildren(listSlot);
      listSlot.appendChild(createUsersListSkeleton());
      statusEl.textContent = 'Loading users…';

      const result = await getAllProfiles();

      if (!result.success) {
        logger.warn('[AdminUsersPage] Failed to load users:', result.error);
        profiles = [];
        loadFailed = true;
        renderStats();

        removeChildren(listSlot);
        listSlot.appendChild(createEmptyState({
          icon: '⚠️',
          title: "Couldn't load users",
          message: result.error || 'Something went wrong while loading the user list. Please try again.',
          actionLabel: 'Try again',
          onAction: loadUsers,
        }));
        statusEl.textContent = '';
        // Search stays disabled — there's nothing to search until a
        // retry succeeds (renderList() also guards on loadFailed, so
        // this is a visual/UX signal, not the only safeguard).
        return;
      }

      profiles = result.data ?? [];
      loadFailed = false;
      renderStats();
      renderList();
      searchInput.disabled = false;
      clearBtn.disabled = false;
    }

    const emitSearchChange = debounce(() => {
      searchTerm = searchInput.value;
      renderList();
    }, SEARCH_DEBOUNCE_MS);

    searchInput.addEventListener('input', () => {
      clearBtn.hidden = searchInput.value.length === 0;
      emitSearchChange();
    });
    clearBtn.addEventListener('click', clearSearch);

    await loadUsers();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminUsersPage;

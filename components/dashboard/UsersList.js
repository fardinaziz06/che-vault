/**
 * components/dashboard/UsersList.js
 * ─────────────────────────────────────────────────────────────────
 * Sprint 2 (User Management), Phase 1 — read-only row list for the
 * Admin User Management page (pages/admin/AdminUsersPage.js). Renders
 * one row per `profiles` record: avatar, display name, role badge,
 * joined date. Nothing here is editable — no role dropdown, no
 * delete/deactivate button, no email, no last-login — Phase 1 is
 * read-only by design and those fields don't exist on `profiles` yet
 * anyway (see that page's own header for the full picture).
 *
 * Follows the same shape as ResourceCategoryPage.js's
 * createInertResourceList()/createResourceListItem() pair: a private
 * per-row builder plus an exported list builder, both pure
 * presentation — data comes in as props, no services/*.service.js
 * imports here. AdminUsersPage.js owns the getAllProfiles() call and
 * any search filtering; this file only ever renders whatever array
 * it's handed.
 *
 * The role badge reuses components/dashboard/Topbar.js's own
 * `.admin-role-badge` / `.admin-role-badge--${role}` classes and
 * config/roles.config.js#ROLE_LABELS, so a Student/Admin/Super Admin
 * badge here looks identical to the one already shown in the topbar
 * for the signed-in user — no new badge vocabulary invented.
 *
 * createUsersListSkeleton() is this file's loading-state counterpart,
 * same "skeleton lives beside the real thing" convention as
 * components/vault/ResourceCard.js's createResourceCardSkeleton().
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { ROLE_LABELS } from '../../config/roles.config.js';
import { formatDate } from '../../utils/formatters.js';

/**
 * @param {{ display_name?: string|null, avatar_url?: string|null }} user
 * @returns {HTMLElement} <span class="users-avatar">
 */
function createUserAvatar({ display_name, avatar_url }) {
  const initial = (display_name || '?').trim().charAt(0).toUpperCase() || '?';
  const avatar = createElement('span', {
    classNames: ['users-avatar'],
    attrs: { 'aria-hidden': 'true' },
    text: initial,
  });

  // avatar_url is one of the confirmed-available `profiles` columns
  // (Sprint 2 investigation) — shown when present. `alt=""` since the
  // display name right next to it already identifies the row; a
  // broken/expired URL just falls back to the initials circle above
  // instead of a broken-image icon, same fallback
  // Topbar.js#createTopbar() already uses for the signed-in user's
  // own avatar.
  if (avatar_url) {
    const img = createElement('img', {
      attrs: { src: avatar_url, alt: '', loading: 'lazy' },
    });
    img.addEventListener('error', () => img.remove(), { once: true });
    avatar.appendChild(img);
  }

  return avatar;
}

/**
 * @param {{ display_name?: string|null, role: string, avatar_url?: string|null, created_at?: string|null }} user - a `profiles` row (see services/user.service.js)
 * @returns {HTMLElement} <li class="users-list-item">
 */
function createUserListItem(user) {
  const item = createElement('li', { classNames: ['users-list-item'] });
  item.appendChild(createUserAvatar(user));

  const main = createElement('div', { classNames: ['users-list-item-main'] });

  const nameRow = createElement('div', { classNames: ['users-list-item-name-row'] });
  nameRow.appendChild(createElement('span', {
    classNames: ['users-list-item-name'],
    text: user.display_name || 'Unnamed User',
  }));
  nameRow.appendChild(createElement('span', {
    classNames: ['admin-role-badge', `admin-role-badge--${user.role}`],
    text: ROLE_LABELS[user.role] || user.role || 'Unknown role',
  }));
  main.appendChild(nameRow);

  main.appendChild(createElement('p', {
    classNames: ['users-list-item-meta'],
    text: user.created_at ? `Joined ${formatDate(user.created_at)}` : 'Joined date unknown',
  }));

  item.appendChild(main);
  return item;
}

/**
 * @param {object[]} users - `profiles` rows (see services/user.service.js), already filtered/sorted by the caller
 * @returns {HTMLElement} <ul class="users-list">
 */
export function createUsersList(users = []) {
  const list = createElement('ul', { classNames: ['users-list'] });
  users.forEach((user) => list.appendChild(createUserListItem(user)));
  return list;
}

/**
 * Loading placeholder — same row shape as createUsersList() above,
 * shimmering instead of real data. Shown while AdminUsersPage.js's
 * getAllProfiles() call is in flight; aria-hidden since the page's
 * own aria-live status line already announces "Loading users…" for
 * screen readers.
 *
 * @param {number} [count=5]
 * @returns {HTMLElement} <ul class="users-list">
 */
export function createUsersListSkeleton(count = 5) {
  const list = createElement('ul', { classNames: ['users-list'], attrs: { 'aria-hidden': 'true' } });

  for (let i = 0; i < count; i += 1) {
    const item = createElement('li', { classNames: ['users-list-item', 'users-list-item--skeleton'] });
    item.appendChild(createElement('span', { classNames: ['users-avatar'] }));

    const main = createElement('div', { classNames: ['users-list-item-main'] });
    main.appendChild(createElement('span', { classNames: ['users-skeleton-line', 'users-skeleton-line--name'] }));
    main.appendChild(createElement('span', { classNames: ['users-skeleton-line', 'users-skeleton-line--meta'] }));
    item.appendChild(main);

    list.appendChild(item);
  }

  return list;
}

export default createUsersList;

/**
 * components/dashboard/AccessRestrictedScreen.js
 * ─────────────────────────────────────────────────────────────────
 * Rendered by layouts/AdminLayout.js#createAdminLayout() in place of
 * the admin console shell when a signed-in user fails
 * canAccessRoute() for an admin-only route (a student hitting
 * /admin/users, say) — see that file's own ACCESS_DENIED_REDIRECT
 * comment for the history here. Before this component existed, that
 * same case fell through to a hard `window.location.replace()` back
 * to Vault — correct security-wise (nothing admin-only ever
 * rendered), but from the visitor's side it looked like "Loading…"
 * flashing and then silently reloading back to Vault, with no
 * explanation. This replaces that bounce with an honest, in-place
 * screen; a session-less visitor is still redirected to /login,
 * unchanged — this component is only for the "signed in, just not
 * admin" case.
 *
 * Fills the same #admin-app slot every admin page's own index.html
 * static ".admin-gate-loading" placeholder occupies before
 * createAdminLayout() resolves — same min-height: 100vh, same
 * reasoning — so there's no layout jump between "Checking access…"
 * and this.
 *
 * Content-agnostic per components/README.md: props in
 * (`returnHref`), a plain HTMLElement out, no services/*.service.js
 * import — AdminLayout.js is the one deciding *when* to show this
 * and *where* "Return to Vault" goes (ACCESS_DENIED_REDIRECT, the
 * same destination the old redirect used).
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @param {{ returnHref: string }} props
 * @returns {HTMLElement} <div class="admin-access-restricted">
 */
export function createAccessRestrictedScreen({ returnHref }) {
  const screen = createElement('div', {
    classNames: ['admin-access-restricted'],
    attrs: { role: 'status' },
  });

  screen.appendChild(createElement('div', {
    classNames: ['admin-access-restricted-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '🔒',
  }));

  screen.appendChild(createElement('h1', {
    classNames: ['admin-access-restricted-title'],
    text: 'Access Restricted',
  }));

  screen.appendChild(createElement('p', {
    classNames: ['admin-access-restricted-message'],
    text: "You don't have permission to access this area.",
  }));

  screen.appendChild(createElement('p', {
    classNames: ['admin-access-restricted-message'],
    text: 'This section is available to administrators only.',
  }));

  screen.appendChild(createElement('a', {
    classNames: ['admin-access-restricted-action'],
    attrs: { href: returnHref },
    text: 'Return to Vault',
  }));

  return screen;
}

export default createAccessRestrictedScreen;

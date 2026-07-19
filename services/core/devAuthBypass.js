/**
 * services/core/devAuthBypass.js
 * ─────────────────────────────────────────────────────────────────
 * 🚧 TEMPORARY, DEV-ONLY 🚧 — see the warning below.
 *
 * Single source of truth for "no login screen exists yet, so treat
 * every Admin Console visitor as a signed-in Super Admin." Originally
 * defined only inside layouts/AdminLayout.js (Phase 4.2), where it
 * gates the *initial* full-page render of any admin page.
 *
 * Milestone 2.3 (Single Page Application Conversion) adds a second,
 * independent consumer: services/router.service.js's _canActivate(),
 * which guards every *subsequent* client-side navigation between
 * already-open Admin Console pages (Dashboard -> Academic Structure,
 * etc. — see that file's own Milestone 2.3 section). Before this
 * extraction, that guard had no knowledge of the bypass at all, so —
 * with Supabase left unconfigured, exactly as this project ships —
 * the very first click on a Sidebar link to a *different* admin
 * section would silently fail authentication and go nowhere, even
 * though the page already on screen only rendered in the first place
 * because AdminLayout.js's own copy of this same bypass let it. That
 * split — one real guard bypassed, a second real guard (this
 * milestone's own new one) not — is exactly the kind of drift a
 * single shared flag prevents, so the constants now live here once,
 * and both files import from this module instead of each keeping
 * their own copy. Per this project's own "no duplicated routing
 * logic" rule (README.md, Milestone 2.3 / Part 10).
 *
 * TODO(auth): delete this entire file, and every `if (DEV_BYPASS_AUTH)`
 * branch that imports from it (currently: layouts/AdminLayout.js,
 * services/router.service.js), once real authentication (a login
 * screen + services/auth.service.js#initAuth() session bootstrap) is
 * implemented. Do NOT ship this to production while DEV_BYPASS_AUTH
 * is true — it disables real access control on every route with
 * `requiresAuth: true`. Set DEV_BYPASS_AUTH = false first if this file
 * is ever deployed before the real guard is restored.
 * ─────────────────────────────────────────────────────────────────
 */

export const DEV_BYPASS_AUTH = true;

/**
 * Fake Supabase-shaped user, present only so downstream reads —
 * getUserRole()/canAccessRoute() (app_metadata.role) and the
 * uploadedBy lookup in AdminResourcesPage.js (user_metadata.full_name
 * / email) — see a real-looking Super Admin instead of null.
 */
export const DEV_MOCK_ADMIN_USER = Object.freeze({
  id: 'dev-mock-super-admin',
  email: 'dev@chevault.local',
  app_metadata: Object.freeze({ role: 'super_admin' }),
  user_metadata: Object.freeze({ full_name: 'Dev Super Admin (mock)' }),
});

export default { DEV_BYPASS_AUTH, DEV_MOCK_ADMIN_USER };

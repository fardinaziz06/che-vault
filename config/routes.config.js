/**
 * config/routes.config.js
 * ─────────────────────────────────────────────────────────────────
 * The single source of truth for every route in ChE Vault.
 *
 * Any future navigation UI (a Navbar component, footer links, the
 * router service, redirects, breadcrumbs, sitemaps...) should read
 * from here rather than hardcoding paths/labels in multiple places.
 *
 * Field reference:
 *   id          – stable identifier, used for lookups
 *   path        – the URL path the route responds to
 *   title       – human-readable page title (used for <title> too)
 *   file        – the static HTML entry point for this route
 *   module      – ES6 module that controls the page (null = fully
 *                 static page with no JS controller, e.g. Home)
 *   requiresAuth– if true, the router checks for an authenticated
 *                 session before allowing navigation
 *   minRole     – optional ROLES.* constant (config/roles.config.js).
 *                 When set, the router additionally requires the
 *                 signed-in user's role to be at least this rank
 *                 (e.g. ROLES.ADMIN also admits Super Admin). Only
 *                 meaningful when requiresAuth is true. Omit it and
 *                 a requiresAuth route falls back to the legacy
 *                 "must be Admin or above" check — see
 *                 services/permissions.service.js#canAccessRoute.
 *   showInNav   – whether public nav components should list this
 *   status      – 'implemented' | 'planned'
 *                   'implemented' → page exists and is live
 *                   'planned'     → route is reserved; no UI yet
 *   rootId      – (Milestone 2.2) id of the DOM element this route's
 *                 controller mounts into (e.g. 'admin-app'). Read by
 *                 services/router.service.js to decide whether a
 *                 navigation can be handled client-side (the target
 *                 root already exists in the current document) or
 *                 needs a real full-page navigation (it doesn't).
 *                 Omit for routes with `module: null` (fully static
 *                 pages have no mount point to swap). Two or more
 *                 routes sharing the same rootId means they're
 *                 client-side-navigable between each other — see
 *                 this file's Milestone 2.3 note below for VAULT/SEARCH.
 *   historyPath – (Milestone 2.3) the URL services/router.service.js
 *                 writes into the address bar (via history.pushState)
 *                 when this route is entered client-side. Defaults to
 *                 `path` when omitted — correct for every route where
 *                 `path` is *also* a real, directly-servable location
 *                 (every ADMIN_* route: see admin/README.md for why
 *                 that's true there). Set this explicitly when it
 *                 isn't: VAULT/SEARCH's `path` values (`/vault`,
 *                 `/search`) are short, memorable identifiers used as
 *                 lookup keys throughout the app, but no top-level
 *                 `/vault` or `/search` directory exists — only
 *                 `pages/vault/` and `pages/search/` do — so `path`
 *                 alone would 404 on refresh; `historyPath` points
 *                 somewhere real instead, so refresh/bookmark/direct-
 *                 URL always resolves (spec Part 8).
 *
 *                 Final Stabilization sprint (Milestone 2.3, Part 1)
 *                 bug fix: `historyPath` used to be the literal file
 *                 path (`/pages/vault/index.html`). That file *exists*,
 *                 but this project's static server (`npx serve`, see
 *                 package.json) 301-redirects any `/…/index.html`
 *                 request in two hops — first to `/…/index`, then to
 *                 `/…` — before it ever reaches the browser's address
 *                 bar. So the literal file path was never what
 *                 `window.location.pathname` actually held once a real
 *                 navigation (or a refresh) landed: it was always the
 *                 redirected, extension-less form. getRouteByPath()
 *                 couldn't match that against `path` (too short),
 *                 `historyPath` (had the un-redirected form), or
 *                 `/`+`file` (same) — so a route lookup made from the
 *                 real, post-redirect URL silently returned null. That
 *                 URL is exactly what a Back/Forward's popstate hands
 *                 _onPopState(), which is why "Vault -> Search -> Back"
 *                 rendered nothing: the router found no route for the
 *                 page it was already looking at, logged a warning, and
 *                 gave up, leaving Search's content frozen on screen
 *                 under a silently-changed URL. `historyPath` is now
 *                 the redirect-free form the server actually serves
 *                 directly (confirmed with curl -D during this fix —
 *                 `/pages/vault`, no trailing slash, is a direct 200);
 *                 pushing this exact string means a client-side nav's
 *                 address bar always matches what a hard refresh would
 *                 land on too, and getRouteByPath() (below) additionally
 *                 normalizes away this whole family of equivalent forms
 *                 now, so this class of mismatch can't recur even if a
 *                 future host redirects slightly differently.
 *
 * Milestone 3.2.5 status: Home is implemented. Vault and Search are
 * student-resource routes reserved for future UI work.
 *
 * Phase 3.5.1 (Vault Console Layout) status: the Admin Dashboard and
 * its five sections (Academic Structure, Resource Manager, Archive
 * Manager, User Management, Settings) are implemented as layout-only
 * shells — auth-gated, navigable, "Coming Soon" content only. No
 * CRUD, uploads, or database queries yet; see admin/README.md.
 *
 * Phase 4.3 (Search Integration Fix) status: the Search route is now
 * 'implemented' — pages/search/index.html exists and mounts
 * SearchPage.js, and a link to it lives in the Vault page header
 * (pages/vault/VaultPage.js). SearchPage.js's own mount() is still
 * the original stub — this phase wires the existing pieces together
 * per the integration-fix spec; it does not build new Search UI.
 *
 * Milestone 2.1 (Unified Navigation & Application Architecture): no
 * routes were added — every route below already existed and was
 * already 'implemented'. This milestone only wires the existing
 * routes together (Homepage -> Vault -> Search / Academic Structure /
 * Archive / Admin Console, plus a way back from every page) — see
 * pages/vault/VaultPage.js, components/dashboard/Sidebar.js, and
 * index.html's "Enter ChE Vault" button. The one content change here:
 * ADMIN_DASHBOARD's title is renamed 'Admin Dashboard' ->
 * 'Management Center' (the outward-facing nav label everywhere else
 * links to it from) per the milestone spec — its `id`, `path`, and
 * `file` are unchanged, so this is a label change only, not a route
 * change.
 *
 * Milestone 2.2 (Navigation Intelligence & Dynamic User Experience):
 *   - One route added: ABOUT (`/about`, static, no auth) — the
 *     homepage's top-nav "About" link previously scrolled to the
 *     #stats section by mistake; the spec calls for a real page, so
 *     one now exists. pages/README.md's older "About intentionally
 *     not in the route tree" note is superseded by this — see that
 *     file for the update.
 *   - `rootId` added to VAULT, SEARCH, and every ADMIN_* route (see
 *     the field reference above) so services/router.service.js can
 *     tell, at click-time, whether a same-shell client-side
 *     navigation is possible. HOME and ABOUT don't get one — both
 *     are `module: null`, so they never take that code path.
 *   - No routes removed, no `path`/`file`/`id` changed on any
 *     existing route.
 *
 * Milestone 2.3 (Single Page Application Conversion):
 *   - VAULT and SEARCH now share `rootId: 'library-app'` (previously
 *     'vault-app' / 'search-app'), so services/router.service.js can
 *     navigate between them client-side — see that file's own
 *     Milestone 2.3 section for the full picture, and
 *     components/dashboard/Sidebar.js's header for why the Admin
 *     Console is deliberately still a separate cluster from this one,
 *     not merged into it.
 *   - `historyPath` added to VAULT and SEARCH (see the field reference
 *     above) — a latent gap, not a behaviour change: nothing pushed
 *     `path` to the address bar for either route before this
 *     milestone (client-side navigation didn't reach them yet), so
 *     there's no prior working behaviour this alters.
 *   - HOME and ABOUT are unchanged and still take no part in any of
 *     this — see README.md's Milestone 2.3 section for why, in the
 *     same spirit as Milestone 2.2's own reasoning for scoping client-
 *     side navigation to the Admin Console only, at the time.
 *
 * Final Stabilization & Acceptance Testing Sprint (bug fix):
 *   - VAULT/SEARCH `historyPath` corrected from the literal file path
 *     (`/pages/vault/index.html`) to the redirect-free path this
 *     project's static server actually serves (`/pages/vault`) — see
 *     the field reference above for the full chain of cause and
 *     effect. This is what made "Vault -> Search -> Back" render
 *     nothing.
 *   - `historyPath: '/pages/about'` added to ABOUT purely so
 *     services/router.service.js's static-page fallback can skip the
 *     same redirect for a real navigation there too; About still never
 *     takes part in a client-side swap (unchanged).
 *   - getRouteByPath() now normalizes both sides of every comparison
 *     (see normalizePath() below) as defense-in-depth alongside the
 *     historyPath fix, not a replacement for it.
 *
 * Milestone 3.2 (Supabase Auth Integration):
 *   - Four routes added: LOGIN (`/login`), SIGNUP (`/signup`),
 *     FORGOT_PASSWORD (`/forgot-password`), RESET_PASSWORD
 *     (`/reset-password`) — see pages/auth/README.md. All four share
 *     `rootId: 'auth-app'` so services/router.service.js can navigate
 *     between them client-side (e.g. Login's "Don't have an account?"
 *     link to Signup), the same mechanism VAULT/SEARCH already use for
 *     their pair. No `historyPath` needed on any of the four: like
 *     every ADMIN_* route, `path` already IS a real, directly-servable
 *     location (`login/index.html` etc. live at the project root,
 *     mirroring the file's own existing note on ADMIN_* above) —
 *     RESET_PASSWORD in particular has to work this way, since
 *     Supabase's password-reset email links straight to it with no
 *     prior client-side navigation to fall back on.
 *   - None of HOME, VAULT, SEARCH, ABOUT, or any ADMIN_* route's
 *     `requiresAuth` changed. Vault/Search remain publicly browsable —
 *     an explicit product decision this milestone's spec preserves,
 *     not an oversight; see pages/auth/README.md for where auth is
 *     actually required (accounts, profiles, uploads, admin).
 *
 * Phase 1 (My Account):
 *   - One route added: ACCOUNT (`/account`) — the homepage's
 *     session-aware nav swap ("Sign in" -> "My Account") used to open
 *     the Vault by mistake; it now opens this dedicated, read-only
 *     profile page instead. Same `pages/<name>/` + `historyPath`
 *     shape as VAULT/SEARCH (the file lives at
 *     pages/account/index.html, not a real top-level path — see the
 *     field reference above), since this route follows their
 *     structure, not ADMIN_*'s.
 *   - `requiresAuth: true`, but every signed-in role may open it —
 *     students included, not an Admin-only area — so `minRole` is
 *     explicitly `ROLES.STUDENT` (the lowest tier) rather than
 *     omitted. Omitting it would fall back to
 *     services/permissions.service.js#canAccessRoute()'s legacy
 *     "Admin or above" default (see the field reference above),
 *     which would have silently locked students out of their own
 *     account page.
 *   - `showInNav: false`, same as every ADMIN_* route: the homepage's
 *     nav swap is this route's only entry point for now, not a public
 *     Navbar/Footer listing.
 *
 * Sprint 2 Phase 2 (Public Student Directory):
 *   - One route added: STUDENTS (`/students`) — a fully public,
 *     read-only directory of students, browsable without an account
 *     (`requiresAuth: false`, no `minRole`), same "students browse
 *     without signing in" precedent VAULT/SEARCH already set. Same
 *     `pages/<name>/` + `historyPath` shape as VAULT/SEARCH/ACCOUNT
 *     (file lives at pages/students/index.html, not a real top-level
 *     path — see the field reference above).
 *   - No `rootId`: this route has no client-side-swap sibling yet (no
 *     other route shares a shell with it), the same situation ACCOUNT
 *     is in — see that route's own comment and
 *     pages/students/index.html's bootstrap script for what that
 *     means in practice.
 *   - `showInNav: true`: a nav item ("Students") now links to this
 *     route from index.html's `.nav-links` (the same list Library/
 *     Uploads/About already use), pointing at `/pages/students` — the
 *     real, direct-200 URL, same as those three, not the shorter
 *     `path` above (see the field reference's own historyPath section
 *     for why `path` alone would 404 here). The homepage's own top nav
 *     is still hand-written HTML, not driven by getNavRoutes() —
 *     `true` here documents that the link now exists, it doesn't
 *     create it; if that nav item is ever removed, flip this back to
 *     `false` in the same change so the two don't drift out of sync.
 *
 * Sprint 3 Phase 2 (Public Department Gallery):
 *   - One route added: GALLERY (`/gallery`) — a fully public, read-only
 *     gallery of department "memories" (a title plus a mixed collection
 *     of images/videos/external links), browsable without an account
 *     (`requiresAuth: false`, no `minRole`), same "browse without
 *     signing in" precedent VAULT/SEARCH/STUDENTS already set. Same
 *     `pages/<name>/` + `historyPath` shape as STUDENTS (file lives at
 *     pages/gallery/index.html, not a real top-level path — see the
 *     field reference above).
 *   - No `rootId`: no client-side-swap sibling yet, same situation
 *     STUDENTS/ACCOUNT are already in.
 *   - `showInNav: true`: a nav item ("Gallery") now links to this route
 *     from index.html's `.nav-links`, appended after Students, pointing
 *     at `/pages/gallery` — the real, direct-200 URL, same as every
 *     other `.nav-links` entry (see the field reference's own
 *     historyPath section for why `path` alone would 404 here).
 *   - Sprint 3 Phase 1 (already merged before this phase started)
 *     shipped the `gallery_memories`/`gallery_media` schema, RLS, and
 *     `gallery` Storage bucket this route's page reads through
 *     services/gallery.service.js — no migration, RLS, or Storage
 *     policy changes ship with this phase; see that service file's own
 *     header. Uploading, editing, and an Admin Gallery Manager are
 *     explicitly deferred to Sprint 3 Phase 3 — this phase is read-only.
 * ─────────────────────────────────────────────────────────────────
 */

import { ROLES } from './roles.config.js';


export const ROUTES = Object.freeze({
  HOME: {
    id: 'home',
    path: '/',
    title: 'Home',
    file: 'index.html',
    module: null,
    requiresAuth: false,
    showInNav: true,
    status: 'implemented',
  },

  VAULT: {
    id: 'vault',
    path: '/vault',
    historyPath: '/pages/vault', // real, direct-200 URL (no server redirect) — see field reference above
    title: 'Vault',
    file: 'pages/vault/index.html',
    module: '/pages/vault/VaultPage.js',
    rootId: 'library-app', // Milestone 2.3 — shared with SEARCH, see this file's header
    requiresAuth: false,
    showInNav: true,
    status: 'implemented', // Phase 4.3 — Student Resource Library Experience
  },

  SEARCH: {
    id: 'search',
    path: '/search',
    historyPath: '/pages/search', // real, direct-200 URL (no server redirect) — see field reference above
    title: 'Search',
    file: 'pages/search/index.html',
    module: '/pages/search/SearchPage.js',
    rootId: 'library-app', // Milestone 2.3 — shared with VAULT, see this file's header
    requiresAuth: false,
    showInNav: true,
    status: 'implemented', // Phase 4.3 (Integration Fix) — routed + linked from Vault; SearchPage.js's own UI is still the original stub, see that file's header.
  },

  ABOUT: {
    id: 'about',
    path: '/about',
    historyPath: '/pages/about', // real, direct-200 URL — About takes no part in client-side swaps (module: null) but router.service.js's static-page fallback now prefers this over `file` to skip the same redirect hop for consistency
    title: 'About',
    file: 'pages/about/index.html',
    module: null, // fully static informational page — no controller, same as HOME
    requiresAuth: false,
    showInNav: true,
    status: 'implemented', // Milestone 2.2 — see this file's header
  },

  // ─── Student Directory — Sprint 2 Phase 2 ──────────────────────────
  // Fully public, read-only. See this file's header for why `rootId`
  // and `showInNav` are omitted/false respectively.

  STUDENTS: {
    id: 'students',
    path: '/students',
    historyPath: '/pages/students', // real, direct-200 URL (no server redirect) — same reasoning as VAULT/SEARCH/ACCOUNT above
    title: 'Student Directory',
    file: 'pages/students/index.html',
    module: '/pages/students/StudentsPage.js',
    requiresAuth: false,
    showInNav: true, // homepage nav item added — see this file's header
    status: 'implemented',
  },

  // ─── Department Teacher Directory — UI Polish phase (spec §12) ────
  // Same shape as STUDENTS above: fully public, no auth — guests can
  // browse the directory and open any teacher's profile. Promoted into
  // the homepage's primary nav (Semesters / Students / Teachers /
  // Alumni / Gallery / About) in the Alumni + navigation update; it
  // stays in the footer's Department column too. If that nav item is
  // ever removed again, flip showInNav back to false.
  TEACHERS: {
    id: 'teachers',
    path: '/teachers',
    historyPath: '/pages/teachers',
    title: 'Teachers',
    file: 'pages/teachers/index.html',
    module: '/pages/teachers/TeachersPage.js',
    requiresAuth: false,
    showInNav: true, // primary homepage nav item — see comment above
    status: 'implemented',
  },

  // ─── Alumni Directory — Alumni + navigation update ────────────────
  // Same shape as TEACHERS above: fully public (guests included), no
  // auth, listed in the homepage's primary nav. Alumni are plain
  // directory entries — there is no alumni role and no account/claim
  // flow. Records are managed at ADMIN_ALUMNI below. Data + RLS:
  // database/migrations/024_alumni_directory.sql.
  ALUMNI: {
    id: 'alumni',
    path: '/alumni',
    historyPath: '/pages/alumni',
    title: 'Alumni',
    file: 'pages/alumni/index.html',
    module: '/pages/alumni/AlumniPage.js',
    requiresAuth: false,
    showInNav: true,
    status: 'implemented',
  },

  // ─── Department Gallery — Sprint 3 Phase 2 ─────────────────────────
  // Fully public, read-only (uploading/editing/an Admin Gallery Manager
  // are Sprint 3 Phase 3). See this file's header for why `rootId` is
  // omitted and `showInNav` is true.

  GALLERY: {
    id: 'gallery',
    path: '/gallery',
    historyPath: '/pages/gallery', // real, direct-200 URL (no server redirect) — same reasoning as STUDENTS/VAULT/SEARCH/ACCOUNT above
    title: 'Department Gallery',
    file: 'pages/gallery/index.html',
    module: '/pages/gallery/GalleryPage.js',
    requiresAuth: false,
    showInNav: true, // homepage nav item added — see this file's header
    status: 'implemented',
  },

  // ─── Auth — Milestone 3.2 (Supabase Auth Integration) ─────────────
  // Each `file` lives at the project root (mirroring its `path`
  // exactly), same reasoning as the Admin Console below — see
  // pages/auth/README.md. All four share `rootId: 'auth-app'` so
  // services/router.service.js can navigate between them client-side.

  LOGIN: {
    id: 'login',
    path: '/login',
    title: 'Sign In',
    file: 'login/index.html',
    module: '/pages/auth/LoginPage.js',
    rootId: 'auth-app',
    requiresAuth: false,
    showInNav: false,
    status: 'implemented',
  },

  SIGNUP: {
    id: 'signup',
    path: '/signup',
    title: 'Sign Up',
    file: 'signup/index.html',
    module: '/pages/auth/SignupPage.js',
    rootId: 'auth-app',
    requiresAuth: false,
    showInNav: false,
    status: 'implemented',
  },

  FORGOT_PASSWORD: {
    id: 'forgot-password',
    path: '/forgot-password',
    title: 'Forgot Password',
    file: 'forgot-password/index.html',
    module: '/pages/auth/ForgotPasswordPage.js',
    rootId: 'auth-app',
    requiresAuth: false,
    showInNav: false,
    status: 'implemented',
  },

  RESET_PASSWORD: {
    id: 'reset-password',
    path: '/reset-password', // must stay a real, direct-200 top-level path — config/supabase.config.js#AUTH_REDIRECT_URLS links here straight from the password-reset email, with no prior page to fall back from
    title: 'Reset Password',
    file: 'reset-password/index.html',
    module: '/pages/auth/ResetPasswordPage.js',
    rootId: 'auth-app',
    requiresAuth: false,
    showInNav: false,
    status: 'implemented',
  },

  // ─── Account — Phase 1 (My Account) ────────────────────────────────
  // A signed-in user's own read-only profile page. Any authenticated
  // role may open it — see minRole below and this file's header.

  ACCOUNT: {
    id: 'account',
    path: '/account',
    historyPath: '/pages/account', // real, direct-200 URL (no server redirect) — file lives under pages/, same reasoning as VAULT/SEARCH above
    title: 'My Account',
    file: 'pages/account/index.html',
    module: '/pages/account/AccountPage.js',
    requiresAuth: true,
    minRole: ROLES.STUDENT, // lowest tier — Admin/Super Admin are also admitted (roleAtLeast()); NOT omitted, see this file's header for why
    showInNav: false,
    status: 'implemented',
  },

  ADMIN_DASHBOARD: {
    id: 'admin-dashboard',
    path: '/admin',
    title: 'Management Center', // Milestone 2.1 — renamed from 'Admin Dashboard'; id/path/file unchanged
    file: 'admin/index.html',
    module: '/pages/admin-dashboard/AdminDashboardPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN, // Super Admin is also admitted — see roleAtLeast()
    showInNav: false,
    status: 'implemented',
  },

  // ─── Admin Console — Phase 3.5.1 (Vault Console Layout) ───────────
  // Layout/navigation shells only — no CRUD, uploads, or queries yet.
  // Each `file` lives under the top-level admin/ folder (mirroring its
  // `path` exactly) rather than under pages/, so a plain static file
  // server resolves it with no rewrite rules. See admin/README.md.

  ADMIN_ACADEMIC: {
    id: 'admin-academic',
    path: '/admin/academic',
    title: 'Academic Structure',
    file: 'admin/academic/index.html',
    module: '/pages/admin/AdminAcademicPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  ADMIN_RESOURCES: {
    id: 'admin-resources',
    path: '/admin/resources',
    title: 'Resource Manager',
    file: 'admin/resources/index.html',
    module: '/pages/admin/AdminResourcesPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  ADMIN_ARCHIVE: {
    id: 'admin-archive',
    path: '/admin/archive',
    title: 'Archive Manager',
    file: 'admin/archive/index.html',
    module: '/pages/admin/AdminArchivePage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  ADMIN_USERS: {
    id: 'admin-users',
    path: '/admin/users',
    title: 'User Management',
    file: 'admin/users/index.html',
    module: '/pages/admin/AdminUsersPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  // Sprint 2 Phase 3 (Admin Student Manager): one route added, same
  // shape as every ADMIN_* route above (file under the top-level
  // admin/ folder, rootId: 'admin-app', minRole: ROLES.ADMIN) — see
  // admin/students/index.html and pages/admin/AdminStudentsPage.js.
  // Placed after ADMIN_USERS/before ADMIN_SETTINGS in both this list
  // and components/dashboard/Sidebar.js's SIDEBAR_NAV_ITEMS, grouping
  // the two people-directory sections (Users, Students) together.
  ADMIN_STUDENTS: {
    id: 'admin-students',
    path: '/admin/students',
    title: 'Student Manager',
    file: 'admin/students/index.html',
    module: '/pages/admin/AdminStudentsPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  // Sprint 3 Phase 3A (Admin Gallery Memory Management): one route
  // added, same shape as every ADMIN_* route above (file under the
  // top-level admin/ folder, rootId: 'admin-app', minRole: ROLES.ADMIN)
  // — see admin/gallery/index.html and pages/admin/AdminGalleryPage.js.
  // Placed after Student Manager/before Settings — the same "newest
  // section goes right before Settings" slot ADMIN_STUDENTS's own
  // comment above already established for itself.
  ADMIN_GALLERY: {
    id: 'admin-gallery',
    path: '/admin/gallery',
    title: 'Gallery Manager',
    file: 'admin/gallery/index.html',
    module: '/pages/admin/AdminGalleryPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  // UI Polish phase (spec §12): one route added, same shape as every
  // ADMIN_* route above. See admin/teachers/index.html and
  // pages/admin/AdminTeachersPage.js. Placed after Gallery Manager/
  // before Settings — the same "newest section goes right before
  // Settings" slot ADMIN_STUDENTS's own comment above established.
  ADMIN_TEACHERS: {
    id: 'admin-teachers',
    path: '/admin/teachers',
    title: 'Teacher Manager',
    file: 'admin/teachers/index.html',
    module: '/pages/admin/AdminTeachersPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  // Alumni + navigation update: one route added, same shape and the
  // SAME guard (requiresAuth + minRole ADMIN) as every other ADMIN_*
  // route — no new permission tier. See admin/alumni/index.html and
  // pages/admin/AdminAlumniPage.js. Placed right after Teacher Manager.
  ADMIN_ALUMNI: {
    id: 'admin-alumni',
    path: '/admin/alumni',
    title: 'Alumni Manager',
    file: 'admin/alumni/index.html',
    module: '/pages/admin/AdminAlumniPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },

  ADMIN_SETTINGS: {
    id: 'admin-settings',
    path: '/admin/settings',
    title: 'Settings',
    file: 'admin/settings/index.html',
    module: '/pages/admin/AdminSettingsPage.js',
    rootId: 'admin-app',
    requiresAuth: true,
    minRole: ROLES.ADMIN,
    showInNav: false,
    status: 'implemented',
  },
});

export const ROUTE_LIST = Object.values(ROUTES);

export function getRouteById(id) {
  return ROUTE_LIST.find((route) => route.id === id) || null;
}

/**
 * Resolves a route by URL path. Matches against `path` (the canonical
 * lookup key), `historyPath` (Milestone 2.3 — what the address bar
 * actually shows for routes where that differs from `path`; see the
 * field reference above), or `/file` (the real, always-servable
 * location) — so a route can be found regardless of which of the
 * three equivalent strings a caller has in hand.
 *
 * Both the incoming path and all three candidates are run through
 * normalizePath() first (Final Stabilization sprint, Part 1) so that
 * query strings, a trailing slash, a trailing `/index` or `/index.html`,
 * or a bare `.html` extension never cause an otherwise-identical path to
 * miss a match — see normalizePath()'s own comment for why this matters
 * here specifically.
 *
 * @param {string} path
 * @returns {object|null}
 */
export function getRouteByPath(path) {
  const bare = normalizePath(path);
  return ROUTE_LIST.find(
    (route) =>
      normalizePath(route.path) === bare ||
      (route.historyPath && normalizePath(route.historyPath) === bare) ||
      normalizePath(`/${route.file}`) === bare,
  ) || null;
}

/**
 * Normalizes a URL path so equivalent forms compare equal:
 *   /pages/vault/index.html  →  /pages/vault
 *   /pages/vault/index       →  /pages/vault   (npx serve's own first redirect hop)
 *   /pages/vault/            →  /pages/vault
 *   /pages/vault             →  /pages/vault   (unchanged)
 *   /                        →  /              (root is never stripped down to '')
 *
 * Final Stabilization sprint, Part 1 — added as a defense-in-depth
 * companion to the historyPath fix above, not a replacement for it:
 * historyPath now matches what this static server actually serves
 * without a redirect, but a route lookup can still receive any of the
 * forms above (a hard refresh after a *different* host redirects its
 * own way, someone pasting a URL with a trailing slash, the original
 * pre-redirect file path from a fetch() or a stale bookmark, etc.).
 * Comparing normalized forms on both sides means none of that can
 * silently drop back into the exact bug this sprint fixed.
 *
 * @param {string} path
 * @returns {string}
 */
function normalizePath(path) {
  let bare = String(path || '').split('?')[0].split('#')[0];
  if (!bare) return '/';
  bare = bare.replace(/\/index(\.html)?$/, '') || '/';
  bare = bare.replace(/\.html$/, '') || '/';
  if (bare.length > 1 && bare.endsWith('/')) bare = bare.slice(0, -1);
  return bare;
}

/** Routes a public Navbar/Footer component can safely list. */
export function getNavRoutes() {
  return ROUTE_LIST.filter((route) => route.showInNav);
}

export default ROUTES;

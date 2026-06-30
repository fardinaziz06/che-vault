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
 *
 * Milestone 3.2.5 status: Home is implemented. Vault and Search are
 * student-resource routes reserved for future UI work.
 *
 * Phase 3.5.1 (Vault Console Layout) status: the Admin Dashboard and
 * its five sections (Academic Structure, Resource Manager, Archive
 * Manager, User Management, Settings) are implemented as layout-only
 * shells — auth-gated, navigable, "Coming Soon" content only. No
 * CRUD, uploads, or database queries yet; see admin/README.md.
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
    title: 'Vault',
    file: 'pages/vault/index.html',
    module: '/pages/vault/VaultPage.js',
    requiresAuth: false,
    showInNav: true,
    status: 'planned',
  },

  SEARCH: {
    id: 'search',
    path: '/search',
    title: 'Search',
    file: 'pages/search/index.html',
    module: '/pages/search/SearchPage.js',
    requiresAuth: false,
    showInNav: true,
    status: 'planned',
  },

  ADMIN_DASHBOARD: {
    id: 'admin-dashboard',
    path: '/admin',
    title: 'Admin Dashboard',
    file: 'admin/index.html',
    module: '/pages/admin-dashboard/AdminDashboardPage.js',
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

export function getRouteByPath(path) {
  return ROUTE_LIST.find((route) => route.path === path) || null;
}

/** Routes a public Navbar/Footer component can safely list. */
export function getNavRoutes() {
  return ROUTE_LIST.filter((route) => route.showInNav);
}

export default ROUTES;

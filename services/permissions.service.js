/**
 * services/permissions.service.js
 * ─────────────────────────────────────────────────────────────────
 * Role & permission helpers for ChE Vault.
 *
 * This generalises the single-role check that already existed in
 * auth.service.js#isAdmin(user) into the full three-tier system:
 * Student → Admin → Super Admin (config/roles.config.js).
 * auth.service.js#isAdmin() is untouched and keeps working exactly
 * as before for any code already using it — this module is the new,
 * richer surface for everything going forward.
 *
 * Covered operations:
 *   getUserRole         – read a user's role (defaults to 'student')
 *   getCurrentUserRole  – same, but for the currently signed-in user
 *   isStudent           – true iff role is exactly 'student'
 *   isAdmin             – true iff role is 'admin' OR 'super_admin'
 *                          ("at least admin" — see note below)
 *   isSuperAdmin        – true iff role is exactly 'super_admin'
 *   hasPermission       – true iff the user's role grants a given
 *                          PERMISSIONS.* constant
 *   canAccessRoute      – route-protection helper for the router;
 *                          prepares future admin pages without
 *                          building any of their UI
 *
 * Role hierarchy note:
 *   isAdmin() is intentionally hierarchical (Super Admin counts as
 *   Admin too), because a Super Admin should never be locked out of
 *   something an Admin can do. isStudent() is an exact match — every
 *   role technically "starts" at Student, so an "at least Student"
 *   check would be true for everyone and wouldn't mean anything
 *   useful. If you need an exact-tier Admin check (excluding Super
 *   Admin), use `getUserRole(user) === ROLES.ADMIN` directly.
 *
 * These are deliberately plain, synchronous, pure functions of a
 * `user` object (same shape auth.service.js works with) — no network
 * calls, nothing hidden, easy to unit test and to reuse from a page,
 * a component, or another service. Pass in whatever you already got
 * back from getCurrentUser(), or use getCurrentUserRole() for a
 * one-line async convenience.
 * ─────────────────────────────────────────────────────────────────
 */

import { getCurrentUser } from './auth.service.js';
import {
  ROLES,
  DEFAULT_ROLE,
  isValidRole,
  roleAtLeast,
  getPermissionsForRole,
} from '../config/roles.config.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'permissions.service';

// ─── Role resolution ────────────────────────────────────────────────

/**
 * Read a user's role. Falls back to the least-privileged role
 * (Student) for a missing/unrecognised role or a null user, so a
 * misconfigured account can never accidentally gain elevated access.
 *
 * @param {import('@supabase/supabase-js').User|null} user
 * @returns {string} one of ROLES.*
 */
export function getUserRole(user) {
  const role = user?.app_metadata?.role;
  return isValidRole(role) ? role : DEFAULT_ROLE;
}

/**
 * Same as getUserRole(), but for the currently authenticated user.
 * Convenience wrapper for call sites that don't already have a user
 * object in hand — mirrors auth.service.js's isAuthenticated() shape.
 *
 * @returns {Promise<string>} one of ROLES.*
 *
 * @example
 * const role = await getCurrentUserRole();
 * if (role === ROLES.SUPER_ADMIN) { ... }
 */
export async function getCurrentUserRole() {
  const user = await getCurrentUser();
  return getUserRole(user);
}

// ─── Role checks ─────────────────────────────────────────────────────

/**
 * @param {import('@supabase/supabase-js').User|null} user
 * @returns {boolean} true iff the user's role is exactly Student.
 */
export function isStudent(user) {
  return getUserRole(user) === ROLES.STUDENT;
}

/**
 * @param {import('@supabase/supabase-js').User|null} user
 * @returns {boolean} true iff the user has Admin-level access or
 *          above (Admin or Super Admin). See the hierarchy note up top.
 */
export function isAdmin(user) {
  return roleAtLeast(getUserRole(user), ROLES.ADMIN);
}

/**
 * @param {import('@supabase/supabase-js').User|null} user
 * @returns {boolean} true iff the user's role is exactly Super Admin.
 */
export function isSuperAdmin(user) {
  return getUserRole(user) === ROLES.SUPER_ADMIN;
}

// ─── Permission checks ────────────────────────────────────────────────

/**
 * @param {import('@supabase/supabase-js').User|null} user
 * @param {string} permission – a PERMISSIONS.* constant
 * @returns {boolean} true iff the user's role grants `permission`.
 *
 * @example
 * import { PERMISSIONS } from '../config/roles.config.js';
 * if (hasPermission(user, PERMISSIONS.UPLOAD_RESOURCE)) { ... }
 */
export function hasPermission(user, permission) {
  if (!permission) return false;
  return getPermissionsForRole(getUserRole(user)).includes(permission);
}

/**
 * Checks several permissions at once.
 *
 * @param {import('@supabase/supabase-js').User|null} user
 * @param {string[]} permissions
 * @param {{ mode?: 'all'|'any' }} [options]
 * @returns {boolean}
 */
export function hasAnyPermission(user, permissions = [], { mode = 'any' } = {}) {
  if (!Array.isArray(permissions) || permissions.length === 0) return false;
  const granted = getPermissionsForRole(getUserRole(user));
  return mode === 'all'
    ? permissions.every((p) => granted.includes(p))
    : permissions.some((p) => granted.includes(p));
}

// ─── Route protection prep ────────────────────────────────────────────

/**
 * Decides whether `user` may activate `route`, given the route's
 * `requiresAuth` / `minRole` / `requiredPermission` fields from
 * config/routes.config.js.
 *
 * This is route-protection PREP for future admin pages — it doesn't
 * render anything and no admin page calls it yet. services/router.
 * service.js already wires this into navigation guarding so the
 * logic is ready the moment a real admin page is built; until then
 * only the planned `/admin` route is affected, and it stays exactly
 * as guarded as it was before this phase (now correctly also
 * recognising Super Admin).
 *
 * Resolution order per route:
 *   1. !requiresAuth                 → always allowed
 *   2. no signed-in user             → never allowed
 *   3. route.minRole set             → roleAtLeast(user's role, minRole)
 *   4. route.requiredPermission set  → hasPermission(user, permission)
 *   5. otherwise                     → isAdmin(user)  (legacy default —
 *                                       matches every requiresAuth route
 *                                       that exists today)
 *
 * @param {import('@supabase/supabase-js').User|null} user
 * @param {{ requiresAuth?: boolean, minRole?: string, requiredPermission?: string, id?: string }} route
 * @returns {boolean}
 */
export function canAccessRoute(user, route) {
  if (!route?.requiresAuth) return true;
  if (!user) return false;

  if (route.minRole) {
    if (!isValidRole(route.minRole)) {
      logger.warn(`[${SERVICE}.canAccessRoute] Route "${route.id}" has an unrecognised minRole "${route.minRole}".`);
      return false;
    }
    return roleAtLeast(getUserRole(user), route.minRole);
  }

  if (route.requiredPermission) {
    return hasPermission(user, route.requiredPermission);
  }

  return isAdmin(user);
}

export default {
  getUserRole,
  getCurrentUserRole,
  isStudent,
  isAdmin,
  isSuperAdmin,
  hasPermission,
  hasAnyPermission,
  canAccessRoute,
};

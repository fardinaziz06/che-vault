/**
 * config/roles.config.js
 *
 * Pure role and permission definitions for ChE Vault.
 *
 * A user's trusted role lives in `user.app_metadata.role` (Supabase Auth).
 * This file only defines local constants and helpers used by services and
 * route guards; it does not talk to Supabase or the DOM.
 */

export const ROLES = Object.freeze({
  STUDENT: 'student',
  ADMIN: 'admin',
  SUPER_ADMIN: 'super_admin',
});

export const ROLE_LIST = Object.freeze(Object.values(ROLES));
export const DEFAULT_ROLE = ROLES.STUDENT;

export const ROLE_LEVEL = Object.freeze({
  [ROLES.STUDENT]: 0,
  [ROLES.ADMIN]: 1,
  [ROLES.SUPER_ADMIN]: 2,
});

export const ROLE_LABELS = Object.freeze({
  [ROLES.STUDENT]: 'Student',
  [ROLES.ADMIN]: 'Admin',
  [ROLES.SUPER_ADMIN]: 'Super Admin',
});

export function isValidRole(role) {
  return ROLE_LIST.includes(role);
}

export function getRoleLevel(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_LEVEL, role) ? ROLE_LEVEL[role] : -1;
}

export function roleAtLeast(role, minRole) {
  return getRoleLevel(role) >= getRoleLevel(minRole);
}

export const PERMISSIONS = Object.freeze({
  // Vault (semesters / courses / books)
  VIEW_VAULT: 'vault:view',
  MANAGE_VAULT: 'vault:manage',

  // Resources & uploads
  UPLOAD_RESOURCE: 'resource:upload',
  EDIT_RESOURCE: 'resource:edit',
  DELETE_RESOURCE: 'resource:delete',

  // Users & roles
  VIEW_ALL_USERS: 'users:view-all',
  CHANGE_USER_ROLE: 'users:change-role',

  // Admin Dashboard shell
  ACCESS_ADMIN_DASHBOARD: 'admin:access-dashboard',
  MANAGE_FEATURE_FLAGS: 'admin:manage-feature-flags',
});

export const PERMISSION_LIST = Object.freeze(Object.values(PERMISSIONS));

const STUDENT_PERMISSIONS = Object.freeze([
  PERMISSIONS.VIEW_VAULT,
]);

const ADMIN_PERMISSIONS = Object.freeze([
  ...STUDENT_PERMISSIONS,
  PERMISSIONS.MANAGE_VAULT,
  PERMISSIONS.UPLOAD_RESOURCE,
  PERMISSIONS.EDIT_RESOURCE,
  PERMISSIONS.DELETE_RESOURCE,
  PERMISSIONS.VIEW_ALL_USERS,
  PERMISSIONS.ACCESS_ADMIN_DASHBOARD,
]);

const SUPER_ADMIN_PERMISSIONS = Object.freeze([
  ...ADMIN_PERMISSIONS,
  PERMISSIONS.CHANGE_USER_ROLE,
  PERMISSIONS.MANAGE_FEATURE_FLAGS,
]);

export const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.STUDENT]: STUDENT_PERMISSIONS,
  [ROLES.ADMIN]: ADMIN_PERMISSIONS,
  [ROLES.SUPER_ADMIN]: SUPER_ADMIN_PERMISSIONS,
});

export function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] ?? [];
}

export default {
  ROLES,
  ROLE_LIST,
  DEFAULT_ROLE,
  ROLE_LEVEL,
  ROLE_LABELS,
  isValidRole,
  getRoleLevel,
  roleAtLeast,
  PERMISSIONS,
  PERMISSION_LIST,
  ROLE_PERMISSIONS,
  getPermissionsForRole,
};

/**
 * services/index.js
 *
 * Barrel export for the student academic resource platform services.
 *
 * Usage in pages/components:
 *   import { signIn, getAcademicYears, getSubjectsBySemester } from '../services/index.js';
 *
 * Naming convention:
 *   auth        -> signIn, signOut, getCurrentUser, getSession, isAuthenticated,
 *                  initAuth, onAuthStateChange, isAdmin,
 *                  getAuthErrorMessage, AUTH_ERROR_CODES
 *                  (checkSession is a deprecated alias for getSession)
 *   academic    -> getAcademicYears, getAcademicYearById, getAcademicYearWithSemesters,
 *                  getFullAcademicStructure,
 *                  getSemestersByYear, getAllSemesters, getSemesterById,
 *                  getSemesterWithSubjects, updateSemester,
 *                  getSubjectsBySemester, getSubjectById,
 *                  createSubject, updateSubject, deleteSubject,
 *                  reorderSubjects, setSubjectActive
 *   vault       -> getSemesters, getCoursesBySemester, getFeaturedBooks, ...
 *                  (legacy helpers — prefer academic.service for new code)
 *   resource    -> getResourcesByCourse, createResource, updateResource, deleteResource, ...
 *   storage     -> uploadResourceFile, uploadImage, deleteFile, getPublicUrl, getSignedUrl
 *   search      -> search, searchResources
 *   stats       -> getVaultStats, getCourseResourceCount
 *   user        -> getCurrentUserProfile, updateCurrentUserProfile, setUserRole, ...
 *   router      -> Router, router (singleton)
 *   permissions -> namespaced (see below), not star-exported. Its
 *                  isAdmin() is the role-hierarchy-aware version and would
 *                  shadow auth.service.js's existing isAdmin() if flattened.
 *
 *     import { permissions } from '../services/index.js';
 *     permissions.isStudent(user);
 *     permissions.isAdmin(user);
 *     permissions.isSuperAdmin(user);
 *     permissions.hasPermission(user, PERMISSIONS.X);
 *
 * Auth error utilities (re-exported from auth.service.js for login screens):
 *   getAuthErrorMessage(err)  – maps any Supabase error to a display-ready string
 *   AUTH_ERROR_CODES          – { code: 'user-friendly message', … }
 */

export * from './auth.service.js';
export * from './academic.service.js';
export * from './vault.service.js';
export * from './resource.service.js';
export * from './storage.service.js';
export * from './search.service.js';
export * from './stats.service.js';
export * from './user.service.js';
export { Router, router } from './router.service.js';
export * as permissions from './permissions.service.js';

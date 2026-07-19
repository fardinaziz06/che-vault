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
 *                  (Milestone 3.4A, Supabase-wired, course_id-based — kept
 *                  as-is; see resourceManager below for Phase 4.1's
 *                  category-based mock layer instead of extending this one)
 *   storage     -> uploadResourceFile, uploadImage, deleteFile, getPublicUrl, getSignedUrl
 *   search      -> search, searchResources
 *   stats       -> getVaultStats, getCourseResourceCount
 *   user        -> getCurrentUserProfile, updateCurrentUserProfile, setUserRole, ...
 *   router      -> Router, router (singleton)
 *   navigationState -> saveFilterState, getFilterState, saveLastRoute,
 *                  getLastRoute (Milestone 2.3 — session-scoped filter
 *                  memory + "recently opened page"; see that file's
 *                  own header for why it's sessionStorage-backed
 *                  rather than an in-memory store)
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
 *   resourceManager -> namespaced (see below), not star-exported — Phase
 *                  4.1's mock CRUD for the Resource Manager module
 *                  (Academic Year -> Semester -> Subject -> Category).
 *                  Its createResource/updateResource/deleteResource would
 *                  collide with the resource.service.js exports of the
 *                  same name above if flattened, exactly the shadowing
 *                  problem permissions.* already solves for isAdmin() — see
 *                  services/resourceManager.service.js's header comment for
 *                  the full "why a separate file" rationale.
 *
 *     import { resourceManager } from '../services/index.js';
 *     resourceManager.getResources({ category: 'Books' });
 *     resourceManager.getResource(id);
 *     resourceManager.createResource(payload);
 *     resourceManager.updateResource(id, updates);
 *     resourceManager.deleteResource(id);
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
export * from './navigationState.service.js';
export { Router, router } from './router.service.js';
export * as permissions from './permissions.service.js';
export * as resourceManager from './resourceManager.service.js';

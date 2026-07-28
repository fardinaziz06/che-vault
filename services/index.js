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
 *                  getSubjectsBySemester, getAllSubjects, getSubjectById,
 *                  createSubject, updateSubject, deleteSubject,
 *                  reorderSubjects, setSubjectActive
 *   vault       -> getSemesters, getCoursesBySemester, getFeaturedBooks, ...
 *                  (legacy helpers — prefer academic.service for new code)
 *   resource    -> getCategories, getCategoryBySlug, getResources,
 *                  getResourcesBySubject, getResourcesByCategory,
 *                  getResourceCounts, getResourceById, getRecentUploads,
 *                  createResource, updateResource, deleteResource,
 *                  deleteResourceCompletely, deleteResourcesForSubject
 *                  (Milestone 3.3 — rebuilt against subject_id/category_id/
 *                  storage_path/is_archive; the real data source for both
 *                  the Admin Resource Manager and the student Vault. The
 *                  resourceManager/resourceLibrary mock layers this
 *                  replaced no longer exist — see git history if you need
 *                  Phase 4.1's category-based mock for reference)
 *   storage     -> uploadResourceFile, uploadImage, deleteFile, getPublicUrl, getSignedUrl
 *   search      -> search, searchResources, getSubjectResourceCount
 *                  (Milestone 3.3 — rebuilt against resources_with_context
 *                  + the real `fts` column; see search.service.js's header)
 *   stats       -> getVaultStats, getSubjectResourceCount
 *                  (Milestone 3.3 — getVaultStats() now calls a real,
 *                  shipped RPC; see stats.service.js's header)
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
 * Milestone 3.3 housekeeping: resourceManager.service.js and
 * resourceLibrary.service.js (Phase 4.1's mock CRUD + mock read-only
 * library, respectively — both in-memory, neither ever touched
 * Supabase) have been deleted. Every former caller
 * (AdminResourcesPage.js, ResourcesPage.js/ResourceCategoryPage.js's
 * page controllers, VaultPage.js, SearchPage.js) now calls the real
 * resource.service.js above instead. Neither mock was ever
 * star-exported from this barrel, so removing them changes nothing
 * about this file's own export surface — only the header
 * documentation above, which described them.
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

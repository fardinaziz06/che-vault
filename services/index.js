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
 *                  deleteResourceCompletely
 *   folders    -> getFolders, getFolderById, getFolderCatalog,
 *                 getFolderResourceCounts, getFoldersForLocation,
 *                 createFolder, updateFolder, deleteFolder
 *   archive    -> getArchiveBatches, getArchiveBatchById, createArchiveBatch,
 *                 getArchiveFolders, getArchiveResources, getArchiveTree,
 *                 archiveResourceToBatch, archiveSemesterToBatch,
 *                 restoreResourceFromArchive, getSemesterArchivePreview
 *                  (Milestone 3.3 — rebuilt against subject_id/category_id/
 *                  storage_path/is_archive; the real data source for both
 *                  the Admin Resource Manager and the student Vault. The
 *                  resourceManager/resourceLibrary mock layers this
 *                  replaced no longer exist — see git history if you need
 *                  Phase 4.1's category-based mock for reference)
 *   storage     -> uploadResourceFile, uploadImage, deleteFile, getPublicUrl,
 *                  getSignedUrl, getResourceFileUrl (019_academic_resources_members_only.sql
 *                  — the resource-specific, ACADEMIC_RESOURCES_BUCKET-bound
 *                  signed-URL wrapper VaultPage.js/SearchPage.js/the two
 *                  admin resource pages/the homepage all now use instead
 *                  of getPublicUrl for actual resource files),
 *                  uploadGalleryMedia, GALLERY_BUCKET,
 *                  uploadBrandingAsset, BRANDING_BUCKET,
 *                  uploadStudentAvatar, STUDENT_AVATARS_BUCKET,
 *                  uploadTeacherPhoto, TEACHER_PHOTOS_BUCKET
 *                  (uploadGalleryMedia + GALLERY_BUCKET: Sprint 3
 *                  Phase 3B — Media Uploads + External Links; see
 *                  gallery.service.js's own barrel entry below for its
 *                  three write functions built on top of it.
 *                  uploadBrandingAsset + BRANDING_BUCKET: Admin
 *                  Settings — Backend Integration phase; see the
 *                  settings barrel entry below for the read/write
 *                  service built on top of it.
 *                  uploadStudentAvatar + STUDENT_AVATARS_BUCKET and
 *                  uploadTeacherPhoto + TEACHER_PHOTOS_BUCKET: FINAL
 *                  PRE-LAUNCH FIX — Student Profile Photo Upload +
 *                  Teacher Photo Upload (database/migrations/
 *                  018_student_and_teacher_photo_uploads.sql); see the
 *                  students/teachers barrel entries below for the
 *                  read/write services built on top of each)
 *   search      -> search, searchResources, getSubjectResourceCount
 *                  (Milestone 3.3 — rebuilt against resources_with_context
 *                  + the real `fts` column; see search.service.js's header)
 *   stats       -> getVaultStats, getPublicResourceCounts, getSubjectResourceCount
 *                  (Milestone 3.3 — getVaultStats() now calls a real,
 *                  shipped RPC; see stats.service.js's header.
 *                  getPublicResourceCounts() added alongside the
 *                  members-only fix — 019_academic_resources_members_only.sql —
 *                  as the public, non-admin-gated counts source
 *                  index.html's homepage needs now that getVaultStats()
 *                  and a plain resources fetch both require access
 *                  getVaultStats() never had and an anonymous visitor
 *                  no longer has either)
 *   user        -> getCurrentUserProfile, updateCurrentUserProfile, setUserRole, ...
 *   students    -> getBatches, getStudents, getStudentCount,
 *                  createStudent, updateStudent, deleteStudent,
 *                  createBatch, updateBatch, deleteBatch,
 *                  updateMyStudentAvatar, getMyClaimedStudent, adminRemoveClaim,
 *                  submitStudentProfileRequest, getMyProfileRequest,
 *                  getClaimRequests, approveClaimRequest, rejectClaimRequest
 *                  (getBatches/getStudents: Sprint 2 Phase 2 — Public
 *                  Student Directory; read-only, public-SELECT, no
 *                  session required. The six create/update/delete
 *                  functions: Sprint 2 Phase 3 — Admin Student
 *                  Manager, Admin-only writes against the same two
 *                  tables. getMyClaimedStudent()/adminRemoveClaim():
 *                  Sprint 2 Phase 4 — Student Profile Claiming,
 *                  unchanged since. updateMyStudentAvatar(): FINAL
 *                  PRE-LAUNCH FIX — Student Profile Photo Upload; a
 *                  signed-in caller acting on their own claimed row
 *                  via an RPC, built on storage.service.js's
 *                  uploadStudentAvatar() above for the actual file
 *                  upload. The five submit/get/approve/reject
 *                  functions: pre-launch fix #3 — Admin-Approved
 *                  Profile Claim Requests
 *                  (020_student_profile_claim_requests.sql) — and
 *                  pre-launch fix #3b — Student-Submitted Profile
 *                  Onboarding (021_student_profile_requests.sql),
 *                  which replaced the earlier
 *                  claimStudentProfile()/submitClaimRequest() pair
 *                  (both retired, neither exported anymore — see
 *                  students.service.js's own "PROFILE ONBOARDING"
 *                  section header for why).
 *                  submitStudentProfileRequest() is any signed-in,
 *                  unclaimed user submitting THEIR OWN profile for
 *                  admin review (via an RPC; nothing official is
 *                  created until approval — see that function's own
 *                  doc comment); getMyProfileRequest() is the
 *                  caller's own latest request, if any, and the one
 *                  source of truth for request status across the app;
 *                  getClaimRequests()/approveClaimRequest()/
 *                  rejectClaimRequest() are Admin-only. See
 *                  students.service.js's own header for the batches/
 *                  students schema, why getStudents() returns rows
 *                  pre-flattened with batch_label, and why the admin
 *                  page always overrides the read functions' own
 *                  `activeOnly: true` default.)
 *   teachers    -> TEACHER_TITLES, getTeachers,
 *                  createTeacher, updateTeacher, deleteTeacher
 *                  (UI Polish phase, spec §12 — Department Teacher
 *                  Directory. getTeachers(): public, no session
 *                  required, same `activeOnly: true` default/admin-
 *                  override shape as students.service.js#getStudents()
 *                  above. The three create/update/delete functions:
 *                  Admin-only writes. FINAL PRE-LAUNCH FIX — Teacher
 *                  Photo Upload: createTeacher/updateTeacher now also
 *                  accept photo_path (018), the Storage path
 *                  storage.service.js's uploadTeacherPhoto() above
 *                  returns; getTeachers() resolves it to a public
 *                  photo_url, same precedent students.service.js's
 *                  avatar_path/avatar_url already set. See
 *                  teachers.service.js's own header for the full
 *                  design.)
 *   alumni      -> ALUMNI_GRADUATION_YEAR_MIN/MAX, isHttpUrl,
 *                  normalizeProfileUrl, getAlumni, createAlumni,
 *                  updateAlumni, deleteAlumni
 *                  (Alumni + navigation update — Alumni Directory.
 *                  Same shape as `teachers` above: getAlumni() is
 *                  public, no session required, `activeOnly: true`
 *                  default with an admin override; the three
 *                  create/update/delete functions are Admin-only
 *                  writes. Alumni is its own table, NOT a flag on
 *                  students, and has no role. Photo upload lives in
 *                  storage.service.js as uploadAlumniPhoto() +
 *                  ALUMNI_PHOTOS_BUCKET. See alumni.service.js's own
 *                  header and database/migrations/024_alumni_
 *                  directory.sql for the full design.)
 *   gallery     -> getMemories, getMemoryById,
 *                  createMemory, updateMemoryTitle, deleteMemory,
 *                  addGalleryImage, addGalleryVideo, addGalleryLink,
 *                  deleteGalleryMedia, clearMemoryMedia
 *                  (Sprint 3 Phase 2 — Public Department Gallery;
 *                  read-only, public-SELECT, no session required, same
 *                  precedent students.service.js's getBatches/
 *                  getStudents already set. getMemories() is the hub
 *                  grid's list call — each memory comes back with a
 *                  lightweight media_count/preview instead of its full
 *                  media list. getMemoryById() is the detail view's
 *                  call, fetched fresh when a memory is opened, and
 *                  returns the full ordered media array. See
 *                  gallery.service.js's own header for the memories/
 *                  media schema and why the two read functions return
 *                  different shapes on purpose. Sprint 3 Phase 3A
 *                  (Admin Gallery Memory Management) adds the three
 *                  Admin-only writes — createMemory/updateMemoryTitle/
 *                  deleteMemory — for pages/admin/AdminGalleryPage.js,
 *                  and extends getMemories()'s own per-memory summary
 *                  with image_count/video_count/link_count, purely
 *                  additively — the Public Gallery's return-shape
 *                  contract is unchanged. Sprint 3 Phase 3B (Media
 *                  Uploads + External Links) adds addGalleryImage/
 *                  addGalleryVideo/addGalleryLink — the first two call
 *                  storage.service.js's own uploadGalleryMedia() above,
 *                  then insert the gallery_media row and roll the
 *                  upload back if that insert fails; addGalleryLink()
 *                  never touches Storage. Sprint 3 Phase 3C (Media
 *                  Deletion, Storage Cleanup & UI Polish) adds
 *                  deleteGalleryMedia() (one media item — Storage
 *                  object first, DB row second, same order as
 *                  resource.service.js's own
 *                  deleteResourceCompletely()) and clearMemoryMedia()
 *                  (every media item in one memory, keeping the memory
 *                  itself; best-effort, same shape as
 *                  the resource Storage cleanup pattern), and also changes what
 *                  deleteMemory() above does internally — it now cleans
 *                  up every image/video Storage object a memory owns
 *                  before deleting the memory row, refusing to delete
 *                  the row at all if any of that cleanup fails, rather
 *                  than the row-only delete Phase 3A/3B shipped. See
 *                  gallery.service.js's own header for the full
 *                  breakdown of all three.)
 *   settings    -> getSettings, updateSettings
 *                  (Admin Settings — Backend Integration phase; the
 *                  Admin Settings page's General fields (Application/
 *                  Department/Institution Name) and Branding (Department
 *                  Logo/Banner) now persist to the app_settings table
 *                  added by database/migrations/016_app_settings.sql,
 *                  instead of only reading config/app.config.js#
 *                  APP_CONFIG and never actually saving. getSettings()
 *                  still falls back to those same APP_CONFIG values
 *                  whenever the row (or Supabase itself) isn't
 *                  available, so nothing breaks in an environment that
 *                  hasn't applied 016 yet. See settings.service.js's
 *                  own header for the full design, and storage.
 *                  service.js's barrel entry above for
 *                  uploadBrandingAsset(), the upload half of Branding
 *                  that this service doesn't itself perform.)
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
 * [Admin Settings phase note: both files were still physically present
 * on disk, unwired and broken — resourceLibrary.service.js imported
 * createResource/RESOURCE_CATEGORIES from models/resource.model.js,
 * which had already stopped exporting them — despite this comment
 * already describing them as deleted. That mismatch is now resolved
 * for real; nothing else about this paragraph's description changes,
 * since it was accurate about every caller and this barrel's own
 * exports the whole time.]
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
export * from './students.service.js';
export * from './teachers.service.js';
export * from './alumni.service.js';
export * from './gallery.service.js';
export * from './settings.service.js';
export * from './navigationState.service.js';
export { Router, router } from './router.service.js';
export * as permissions from './permissions.service.js';
export * from './folder.service.js';
export * from './archive.service.js';

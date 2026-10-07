# pages/admin/

Route-level controllers for the Management Center. Controllers orchestrate page state and call `services/*.service.js`; shared layout and permission checks come from `layouts/AdminLayout.js`.

## Current controllers

| Controller | Route | Current responsibility |
|---|---|---|
| `AdminAcademicPage.js` | `/admin/academic` | Academic Structure UI; Subjects are DB-backed CRUD while Years/Semesters use configuration-backed presentation data |
| `AdminResourcesPage.js` | `/admin/resources` | Folder-first Resource Manager, upload/edit/move/archive/delete, Lab system sections |
| `AdminArchivePage.js` | `/admin/archive` | Batch snapshot Archive browser and restore |
| `AdminUsersPage.js` | `/admin/users` | Read-only profiles listing/search/statistics |
| `AdminStudentsPage.js` | `/admin/students` | Student/Batch CRUD, profile-request review, claims, photos |
| `AdminGalleryPage.js` | `/admin/gallery` | Gallery memory/media management |
| `AdminTeachersPage.js` | `/admin/teachers` | Teacher CRUD and teacher photo management |
| `AdminAlumniPage.js` | `/admin/alumni` | Alumni CRUD, active/inactive state, alumni photo management |
| `AdminSettingsPage.js` | `/admin/settings` | Persistent settings and branding management |
| `AdminPlaceholderPage.js` | legacy/fallback | Shared placeholder controller retained for older/fallback surfaces |

## Resource Manager

The active navigation is:

```text
Category → Academic Year → Semester → Folder → Resources
```

Lab inserts fixed system sections between Category and Academic Year:

```text
Lab → fixed section → Academic Year → Semester → Folder → Resources
```

Normal folders support Create, Rename, Move, Delete, and nested children. Resources support Open, Move, Archive, Delete, Edit, and upload. Upload/edit remains dialog-blocking until the asynchronous Storage + database operation succeeds.

### Year → Semester repair

The Resource Manager contains an explicit renderer for the intermediate `yearId && !semesterId` state. Selecting an Academic Year now renders that year's Odd/Even Semester cards before the Folder view. The same state transition is used for normal categories and the fixed Lab section context.

## Archive

Archive browsing uses the independent Batch destination model finalized by Migrations 031/032:

```text
Batch → Category → (Lab section) → Year → Semester → Folder → Resources
```

The browser resolves context from independent Archive folders and archive-resource context. Folder placement is optional, and direct resources are rendered at the year/semester location. Existing legacy source-folder metadata remains available only for migration compatibility. Management Center batch loading has explicit loading/error/retry states, tolerates partial tree reads with a visible warning, reuses the selected batch row returned by the batch list, deduplicates in-flight tree requests, and stored-file URLs are signed only when a resource folder is opened.

Restore uses the `restore_resource_from_archive` database RPC and can rebuild missing active folder hierarchy.

## Shared navigation

All controllers use `AdminLayout.js`, shared components, and the project's design tokens. The Management Center sidebar supplies **Home** and **Back to Vault** utility links. Resource browsing uses **Back to Resources** and icon-only **Previous Page** controls.

### 2026-10-08 Resource Manager / Archive update

The Resource Manager now permits resources directly at a semester without a custom folder. Archive Manager is an independent destination: admins can create Archive folders, upload directly into Archive, archive a whole active folder, restore to a saved or selected active location, and permanently delete an Archive resource. Archive search is available at the Archive root.


### 2026-10-08 Archive controls

- Archive root has dedicated title/file/description search plus **Back to Resources**.
- Every deeper Archive level keeps **Back to Resources** alongside local Archive/Previous navigation.
- Admin Archive rows expose **Open**, **Restore** (when applicable), and **Delete**.
- Direct **Upload to Archive** is available from a batch root; **Upload Here** is available in a semester/folder context.
- Archive folders are independent; the active folder ancestry is not auto-recreated by individual archive actions.
- Folder is optional for both active resource upload and direct Archive upload.

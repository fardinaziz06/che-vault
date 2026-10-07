# admin/

Static entry points for the Management Center (Admin Console). The folder structure mirrors the `/admin/*` routes so the project works with plain static servers that do not provide SPA rewrites.

## Current entry points

```text
admin/
├── index.html             /admin
├── academic/index.html   /admin/academic
├── resources/index.html  /admin/resources
├── archive/index.html    /admin/archive
├── users/index.html      /admin/users
├── students/index.html   /admin/students
├── gallery/index.html    /admin/gallery
├── teachers/index.html   /admin/teachers
├── alumni/index.html     /admin/alumni
└── settings/index.html   /admin/settings
```

Every shell loads the shared styles and its route controller. `layouts/AdminLayout.js` owns the common sidebar/topbar and the Admin/Super Admin route guard.

## Current implemented areas

- **Management Center:** dashboard and shared Admin shell/navigation.
- **Academic Structure:** four-year/eight-semester presentation; Subjects use real Supabase CRUD. Academic Years and Semesters remain configuration-backed/local UI in the current controller.
- **Resource Manager:** folder-first Vault management, upload/edit, normal-folder Create/Rename/Move/Delete, nested folders, resource Move, Archive, Delete, and Lab fixed sections.
  Folder creation uses a single-submit guard and idempotent in-memory catalog updates so repeated clicks cannot create the same folder twice from one dialog.
- **Archive Manager:** Batch snapshot browsing, archive-resource opening, and restore.
- **User Management:** read-only account/profile listing with search and role/status statistics from the current profiles model.
- **Student Manager:** Student/Batch CRUD, profile-request review/approval, claims management, and student photo management.
- **Gallery Manager:** gallery memory/media management and uploads/links.
- **Teacher Manager:** teacher CRUD plus Storage-backed teacher photo management.
- **Alumni Manager:** alumni CRUD, activation state, profile data, and Storage-backed alumni photos.
- **Settings:** persistent application/department identity settings and branding assets.

No CRUD or Storage logic belongs in the HTML shells; controller/service modules remain the source of application behavior.

## Resource Manager navigation

```text
Category
  → Academic Year
  → Semester
  → Folder
  → Resources
```

Lab is:

```text
Lab
  → Lab Reports / Quiz Notes / Lab & Quiz Questions
  → Academic Year
  → Semester
  → Folder
  → Resources
```

Archive is a separate snapshot browser. Its academic context is reconstructed from snapshot folders, source-folder fallback metadata, and unambiguous subject context for older snapshots; the folder badge count remains recursive and resource lists remain direct-only:



```text
Batch
  → Category
  → Lab section (when applicable)
  → Academic Year
  → Semester
  → Folder
  → Resources
```

## Navigation utilities — 2026-10-05

The Resource Manager uses **Back to Resources** for a direct return to the hub and **Previous Page** for one-level navigation within the active hierarchy. The Management Center sidebar provides button-style **Home** and **Back to Vault** utility links. No floating Home control is used.

## Upload reliability — 2026-10-05

The Resource Manager upload/edit workflow waits for Storage and resource-row operations to finish before closing the dialog. Failures remain visible inline for retry. See `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md`.

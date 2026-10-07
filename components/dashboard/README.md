# components/dashboard/

Reusable Management Center components. These modules follow the project's DOM/factory conventions and keep service-layer calls in route controllers/services rather than presentational components.

| Component | Purpose |
|---|---|
| `Sidebar.js` | Management Center navigation + Home/Back to Vault utilities |
| `Topbar.js` | Admin top bar, profile and logout controls |
| `StatCard.js` | Statistic cards/grids |
| `AcademicYearsPanel.js` | Academic Year presentation panel |
| `SemestersPanel.js` | Semester presentation panel |
| `SubjectsPanel.js` | Database-backed Subject management UI |
| `StudentsPanel.js` / `BatchesPanel.js` | Student and batch management |
| `ClaimRequestsPanel.js` | Student profile-request review |
| `UsersList.js` | Profiles/user listing |
| `GalleryMemoriesPage.js` / `GalleryMemoryDetailPage.js` | Admin Gallery management views |
| `TeacherFormDialog.js` | Teacher create/edit dialog |
| `AlumniFormDialog.js` | Alumni create/edit dialog |
| `UploadResourceDialog.js` | Resource upload/edit; Category → Year → Semester → Folder; optional Subject metadata |
| `FolderDialog.js` | Folder create/rename/move |
| `MoveResourceDialog.js` | Resource destination-folder selection |
| `ArchiveBatchDialog.js` | Batch selection/creation for archive actions |
| `DeleteConfirmationDialog.js` | Shared destructive-action confirmation |
| `ArchiveYearDialog.js` | Legacy archive dialog retained for compatibility |

## Resource Manager behavior

The current hierarchy is:

```text
Category → Academic Year → Semester → Folder → Resources
```

For Lab:

```text
Lab → fixed system section → Academic Year → Semester → Folder → Resources
```

`UploadResourceDialog.js` supports both create and edit flows. Its Folder selector includes a real “No folder — place directly here” choice even when folders already exist; Folder is never a required field. The controller awaits Storage/database work, keeps the dialog open on failure, prevents duplicate submission while busy, and only closes after a successful operation.

## Navigation controls — 2026-10-05

Resource views share the `.resources-back-link` family. **Back to Resources** returns to the hub; **Previous Page** is a compact icon-only control that moves one hierarchy level upward.

The shared sidebar renders **Home** and **Back to Vault** as utility links outside the main Admin section list.

### 2026-10-08

`UploadResourceDialog` treats Folder as optional. `ArchiveResourceDialog` provides direct Archive uploads while reusing the existing ChE-Vault dialog tokens; Archive Folder is optional and independent from the active Vault. `ArchiveRestoreDialog` is used when a direct-to-Archive resource has no saved active destination. Archive folder paths can be nested, including under each fixed Lab section.

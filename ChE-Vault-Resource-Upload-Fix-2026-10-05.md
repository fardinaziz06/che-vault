# ChE Vault — Resource Upload Fix

## Date
2026-10-05

## Scope
Admin Resource Manager academic-resource uploads and edits. This report documents frontend behavior; the repository now also contains the subject/folder synchronization and Migration 026 replay-safety follow-up. Live Supabase migration state must be verified directly.

## Root cause
The Migration 026 folder-aware Storage path builder in `services/core/storagePaths.js` had lost two internal slugification constants and the `RESOURCE_STATUS_SEGMENTS` import during the Vault architecture refactor. `uploadResourceFile()` reached the path-builder call, hit a JavaScript `ReferenceError`, and returned through an unhandled rejected promise before the Supabase Storage upload request. Because the upload dialog closed immediately after validation, the failure appeared as a disappearing form with no new Storage object or resource row.

## Fixes
- Restored `SLUG_UNSAFE` and `TRIM_HYPHENS` in `services/core/storagePaths.js`.
- Restored the `RESOURCE_STATUS_SEGMENTS` import required by `statusSegment()`.
- Added guarded Storage-path construction in `uploadResourceFile()` so unexpected path-builder errors become normal `ServiceResponse` failures instead of uncaught exceptions.
- Changed `UploadResourceDialog.js` to await the controller operation and close only after success.
- Added an inline failure message, submission busy state, and duplicate-submit protection.
- Prevented backdrop/Escape/cancel actions from closing the dialog while an upload/save is in progress.
- Updated `AdminResourcesPage.js` to return the actual `ServiceResponse` from upload/edit handlers so the dialog can distinguish success from failure.
- Preserved existing Storage rollback: when a file upload succeeds but the `resources` insert fails, the just-uploaded object is deleted.

## Resulting upload flow

```text
Validate form
    ↓
Admin clicks Upload Resource
    ↓
Uploading… (dialog remains open)
    ↓
Resolve folder context
    ↓
Build folder-aware Storage path
    ↓
Upload to private `resources` bucket
    ↓
Create `resources` row
    ↓
Refresh Resource Manager
    ↓
Close dialog only after success
```

On any Storage or database failure, the dialog stays open and the error remains visible so the admin can retry without losing the entered data.

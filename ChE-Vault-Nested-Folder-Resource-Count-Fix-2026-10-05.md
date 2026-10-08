# ChE Vault — Nested Folder Resource Count Fix (2026-10-05)

## Root cause

The folder-count regression was caused by using a direct resource-to-folder comparison (`resource.folder_id === folder.id`) for parent and child folder badges. That expression counts only resources directly assigned to the displayed folder. It cannot see resources stored in child or deeper descendant folders.

The project already had a correct recursive helper in `utils/folderCounts.js`, but the Subject/folder synchronization wave removed its active UI integration from the Admin Resource Manager and student Vault. The result was the original symptom returning: a parent such as `Economis` displayed `0` while its child folders contained resources.

## Final implementation

`utils/folderCounts.js` is the single source of truth for folder totals. For each resource, the helper walks from its current folder up through every parent and increments every ancestor. The traversal is cycle-safe. The helper accepts configurable resource and parent fields so the same algorithm works for both active folders and archived snapshot folders.

Active folder badges in the student Vault and Management Center now consume `buildFolderResourceCounts()`. Lab system-section totals use the same ancestor traversal. Archive folder badges in the student Vault and Management Center use the same helper with `archive_folder_id` and `parent_archive_folder_id`. `folder.service.js#getFolderResourceCounts()` also uses the helper, preventing the service API from reverting to direct-only semantics.

The folder detail/resource grid is intentionally unchanged: it renders resources whose `folder_id` matches the current folder directly. Only the numeric total is recursive.

## Expected behavior

```text
Economis → 6
├── Economics Notes → 3
└── Economics Problems → 3
```

At any depth, a parent includes all descendants:

```text
Root → 1
└── A → 1
    └── B → 1
        └── C → 1 resource
```

## Regression coverage

`scripts/test/folder_counts.test.mjs` verifies:

- direct resources;
- one-level child folders;
- deep descendants;
- independent branches;
- cycle-safe traversal; and
- archive-specific resource/parent field names; and
- the reported `Economis` shape (two child folders containing three resources each, parent expected total `6`).

Run:

```bash
npm run test:folder-counts
```

Repository-wide JavaScript syntax checks and environment generation are also run before release packaging.

## Release note

This is a working-tree patch until the user commits it. No unrelated Storage changes are part of this count correction; the pre-existing `services/core/storagePaths.js` and `services/storage.service.js` working-tree changes are preserved separately.

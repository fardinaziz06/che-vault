# ChE Vault — Vault Navigation and Semester Search Fix

Date: 2026-10-06

## Scope

This fix addresses the final Vault navigation regression found in the archive rebuild:

- Normal Vault category cards could fail because the shared folder-count helper import had been removed from `pages/vault/VaultPage.js`.
- Archive category/year/semester/folder cards could leave the Archive renderer because the top-level Vault render dispatcher looked only at `state.category`. After selecting an archive category, `state.category` is a normal category slug, so the next render could incorrectly enter the live-resource renderer.
- Browse by Semester links in the Vault were still targeting the Vault instead of Search. Search did not read the semester query parameter, so the semester context was not applied there.

## Final behavior

### Normal Vault

`Category → Academic Year → Semester → Folder → Resources` remains unchanged. Folder badge counts continue to aggregate direct and descendant resources using `utils/folderCounts.js`.

### Archive in the Vault

`Archive → Batch → Category → (Lab section) → Academic Year → Semester → Folder → Resources` is now an explicit render mode whenever `archiveBatchId` is present. Internal Archive navigation therefore cannot fall through into the live Vault renderer.

### Browse by Semester

Clicking a semester in the Vault now navigates directly to:

`/pages/search?semester=<semester-id>`

Search reads that ID into a non-visual `semester` filter and applies it to `resource.semester_id`. Existing numeric `/pages/vault?semester=N` bookmarks are redirected to the same Search flow for backward compatibility.

## Regression guards

The final source audit must keep these invariants:

1. `VaultPage.render()` checks `state.archiveBatchId` before live category rendering.
2. `VaultPage.js` imports `buildFolderResourceCounts`.
3. Vault semester links target `/pages/search?semester=<semester-id>`.
4. Search preserves the deep-linked semester while visible toolbar filters change.

## Why the category cards appeared frozen

Two independent regressions interacted. First, `VaultPage.js` had stopped importing `buildFolderResourceCounts()` even though the live category renderer still called it. The resulting `ReferenceError` happened inside the asynchronous render started by the card click, so the click itself appeared to do nothing. Second, the Archive renderer changed `state.category` to the selected real category slug while retaining `state.archiveBatchId`; the top-level renderer then checked only `state.category` and fell through to the live `renderActiveCategory()` path. A user could therefore enter Archive successfully but lose the historical renderer on the first category click.

The final dispatcher treats `archiveBatchId` as the stronger mode signal, so every Archive descendant view stays in the Archive renderer until the user explicitly leaves the batch.

## Semester behavior

The Vault's Browse-by-Semester links now navigate directly to Search with the real semester UUID. Search reads the query parameter into a non-visual state field and filters the fetched resources by `resource.semester_id`. The semester context is preserved when the user changes the visible Search toolbar filters. Old numeric `/pages/vault?semester=N` bookmarks are redirected to the same Search flow for compatibility.

## Regression coverage

`scripts/test/vault_navigation.test.mjs` protects the import, archive render-mode guard, semester link target, Search query parsing, and Search filter preservation. It is included in `npm run test:all`.


## Final regression observed in the supplied release candidate

The supplied release candidate had two small regressions from the preceding Archive work. The shared `buildFolderResourceCounts()` import had been replaced by the Archive index import, even though the normal category renderer still called the helper. That made a normal category click reject during rendering. In addition, the Vault render dispatcher decided between live and Archive rendering from `state.category` alone; after an Archive category card was clicked, the category became a normal slug while `archiveBatchId` remained set, so the next render could fall through to the live renderer.

The final repair restores the import and makes `archiveBatchId` the strongest render-mode signal. A render-level error boundary was also added so a future async navigation failure produces an explicit error/retry panel instead of leaving the previous screen looking frozen. Resource URL signing in the live Vault is resilient per resource so one bad Storage URL cannot block an entire category.

## Final user-visible navigation contract

- Clicking any normal Vault category opens that category.
- Clicking any Archive category keeps the user inside the selected historical batch.
- Archive year, semester, Lab-section, folder, child-folder and breadcrumb actions remain in the Archive renderer until the user leaves the batch.
- Clicking a Vault semester opens `/pages/search?semester=<semester-id>` and Search displays resources whose `semester_id` matches that ID.
- Changing visible Search filters preserves the semester scope until Reset Filters is used.

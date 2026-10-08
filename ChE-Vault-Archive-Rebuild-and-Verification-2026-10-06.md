# ChE Vault — Archive Rebuild, Context Repair & Verification

**Date:** 2026-10-06  
**Scope:** Student Vault Archive + Management Center Archive Manager

## Final root causes

The reported Archive behavior had more than one cause. The important regression was that the application had introduced a shared fallback context model but the two page-level archive caches were still copying only `folders` and `resources`. The new `sourceFolders` and `subjectContexts` needed by the fallback resolver were discarded before `utils/archiveNavigation.js` saw them. As a result, the UI could still show a correct category total while the academic year/semester layer saw no historical context and displayed `0`.

The underlying data model also explains why this was easy to miss. `archive_resources` has no `academic_year_id` or `semester_id`; its historical location is `archive_folder_id`. Older snapshots can have incomplete values on an `archive_folders` row. In those cases historical context must be reconstructed from the archived-folder ancestor chain, the surviving `source_folder_id` hierarchy, or (last resort) the archived resource's retained `subject_id` and its semester/year relationship.

Management Center had a separate navigation reliability issue. The batch page re-fetched an individual batch even though the list page had just returned the complete batch row. A failed tree request was also previously easy to experience as a blank/unresponsive transition. The final implementation now uses the already-loaded batch row, shows loading immediately, deduplicates in-flight batch loads, surfaces mandatory failures with Retry, and can still render a partial snapshot when only one archive table is readable.

## Final Archive architecture

Both Archive UIs now consume one shared snapshot navigation index in `utils/archiveNavigation.js`. The navigation model is:

```text
Batch
└── Category
    └── (Lab section, when applicable)
        └── Academic Year
            └── Semester
                └── Folder
                    ├── Child Folder(s)
                    └── Archived Resource(s)
```

Historical context is resolved in this order:

1. persisted resource-snapshot `academic_year_id` / `semester_id` / `lab_section_id`;
2. archived folder fields and archived ancestors;
3. surviving source-folder metadata/ancestors, when available;
4. archived resource `subject_id → semester → academic_year`, only when snapshot/source context is incomplete.

The resolver also infers missing parent-folder context from a descendant resource subtree only when that subtree has a single unambiguous value. Mixed/corrupt subtrees are not silently assigned to an arbitrary semester.

Folder badges are hierarchical: direct resources + all descendant resources at any depth. Folder detail pages remain direct-resource-only, with child-folder cards rendered beside them. This preserves the browsing semantics while fixing totals.

## Why the user's `Provided Copies → 2 → 1st Year → 0` occurred

The category total could use `archive_resources.category_id`, which existed on the resource snapshot. The next level tried to obtain year/semester information from data that was absent or incomplete. The first attempted repair moved the year/semester resolution into a shared helper, but the page caches discarded the helper's fallback payload. Therefore the helper still had no source-folder or subject fallback data.

The final patch preserves the full archive-tree payload and makes the helper independently resilient to incomplete snapshot rows. Migration 030 additionally stores the resolved historical year/semester directly on each archived resource, which makes the normal path self-contained rather than dependent on optional fallback queries. A batch with two Provided Copies resources can therefore resolve to the correct year/semester even when an old snapshot omitted those fields on one or more archive-folder rows.

## Management Center batch navigation

`AdminArchivePage.js` now:

- shows an immediate `Loading archived batch…` panel on navigation;
- reuses the already-loaded batch-list row instead of making an unnecessary `.single()` request;
- deduplicates concurrent tree requests for the same batch;
- keeps `sourceFolders` and `subjectContexts` in the tree cache;
- renders a visible error and Retry action when mandatory archive queries fail;
- signs stored-file URLs only when a folder containing resources is opened, so Storage signing cannot prevent the hierarchy from appearing.

The static `/admin/archive` entry point also awaits its first page mount before registering the shared Admin router, removing an initial mount/router race.

## Database repairs

`database/migrations/028_repair_archive_snapshot_context.sql` repairs missing context from archived-folder ancestors.

`database/migrations/029_repair_archive_navigation_sources.sql` follows it for older snapshots whose archive-folder rows are missing context but still have a surviving `source_folder_id`, or whose resources retain an unambiguous subject → semester relationship.

`database/migrations/030_archive_resource_historical_context.sql` makes the snapshot self-contained by adding historical year/semester/Lab context directly to `archive_resources`, repairing existing rows from folder/source/subject evidence where possible, and updating `archive_resource_to_batch` so future snapshots capture that context before the live resource is detached.

All three migrations are non-destructive and safe to re-run. They do not delete resources, archive folders, Storage objects, or live resource rows. Existing migrations 026–029 are not rewritten; Migration 030 is additive.

## Regression coverage

`npm run test:all` covers:

- direct, one-level, and deep nested folder totals;
- the reported parent-with-two-child-folders (Economis-style) regression;
- archive-specific folder fields;
- persisted resource-level archive year/semester context;
- missing archive folder context repaired by a source-folder fallback;
- missing archive folder context repaired by subject metadata;
- archive academic-year and semester discovery;
- Lab section inheritance;
- direct-resource-only folder detail semantics.

Additional source audits confirm that neither the Vault Archive block nor the Admin Archive page reads `resource.semester_id` / `resource.academic_year_id` for archived navigation.

## Verification limits

All project JavaScript files were syntax-checked, the regression suites pass, `npm run generate:env` succeeds, and the final migration files were statically checked for balanced blocks. A live Supabase session/database cannot be authenticated from this build environment, so the final package does not claim to have directly queried Batch 24. Migration 030 plus the documented Batch 24 audit query provide the live-data verification step.


## Vault archive render-mode regression repair — 2026-10-06

A final audit of the student Vault found that Archive was visually reachable but its category cards could not continue the historical navigation. The issue was a render-mode regression: after selecting an Archive category, the state contained both `archiveBatchId` and a real category slug, and the dispatcher treated the slug as a live category. The final implementation gives `archiveBatchId` priority, keeping every descendant card in the Archive renderer. The normal Vault also restores its shared nested-count import. This is separate from the Management Center Archive renderer, which already has its own explicit batch state.

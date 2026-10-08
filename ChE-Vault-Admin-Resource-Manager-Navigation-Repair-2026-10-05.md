# ChE-Vault — Admin Resource Manager Navigation Repair

Date: 2026-10-05

## Symptom

In the Admin Resource Manager, selecting a category displayed the four Academic
Year cards, but selecting a Year appeared to do nothing. The page re-rendered the
Year grid because there was no explicit renderer for the `yearId && !semesterId`
state.

## Root cause

`pages/admin/AdminResourcesPage.js` had branches for:

- Folder selected
- Semester + Year selected
- Lab section selected
- Category root / Year grid

but it lacked the intermediate **Academic Year → Semester** branch for normal
categories (and the equivalent Lab Year state). Updating `state.yearId` therefore
left `state.semesterId` empty and fell through to the Year grid.

## Repair

Added an explicit year-level renderer that:

1. Reads the selected year's existing `semesters` array.
2. Renders the same two-semester card pattern used by the student Vault.
3. Preserves Lab's fixed system-section filtering and breadcrumb context.
4. Sets `state.semesterId` on semester-card selection and enters the existing
   Folder → Resources branch.

## Scope

Frontend navigation only. No SQL, Migration 026, Storage, upload path, RLS,
permissions, archive, resource CRUD, or data changes were made.

## Validation

- JavaScript syntax check: passed.
- `git diff --check`: passed.
- Static navigation assertions: Year-level renderer exists before the
  Semester → Folder renderer; normal and Lab year click handlers set
  `state.semesterId` only through the semester cards.

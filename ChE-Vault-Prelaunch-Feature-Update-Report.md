# ChE Vault — Pre-Launch Feature Update: Historical Implementation Report

> **Historical record (2026-09).** This report describes the feature state at the time it was written. Later committed work, especially Migrations 024–026, extended/replaced parts of this implementation. It is not the current Vault architecture document; use `README.md`, `database/README.md`, and `services/STORAGE_ARCHITECTURE.md` for current behavior.

This covers both pieces of work delivered in this session:

- **Part A** — the five pre-launch features (folder navigation, external URL resources, larger student/teacher profile popouts, Head of Department title).
- **Part B** — a follow-up fix adding Nickname and Bio to the student self-registration form.

At the time of this report, these changes were delivered as a pre-commit working snapshot. They were subsequently incorporated into the repository history. The report remains useful as a milestone record, not as a statement of current Git state.

---

## Part A — The Five Features

### 1. Files changed

**Database**
- `database/migrations/022_folder_nav_external_url_hod.sql` *(new)*

**Services**
- `services/resource.service.js` — optional file, `external_url` writable, safer deletes
- `services/storage.service.js` — `getResourceFileUrl()` null-safe
- `services/teachers.service.js` — added "Head of Department" to `TEACHER_TITLES`

**Models**
- `models/resource.model.js` — icon/accent for the new "Suggested Videos" category

**Components**
- `components/vault/ResourceCard.js` — "Open Resource ↗" for links, no fake download button
- `components/vault/ResourceToolbar.js` — added `showSubjectFilter` option
- `components/dashboard/ResourceCategoryPage.js` — Edit action, link-aware Open, Archive hidden for link-only rows
- `components/dashboard/UploadResourceDialog.js` — now Create **and** Edit; External URL field; file optional
- `components/students/StudentCard.js` — clickable, opens the profile modal
- `components/students/StudentProfileModal.js` *(new)*
- `components/teachers/TeacherCard.js` — clickable, opens the profile modal
- `components/teachers/TeacherProfileModal.js` *(new)*

**Pages**
- `pages/admin/AdminResourcesPage.js` — edit flow wired up; upload flow fixed to support URL-only/file-optional creation
- `pages/vault/VaultPage.js` — Category → Subject folder → resource list navigation
- `pages/students/StudentsPage.js` — wires the profile modal
- `pages/teachers/TeachersPage.js` — wires the profile modal

**Styles**
- `styles/pages/vault.css`, `styles/pages/admin.css` — folder-card polish, subject-folder grid, breadcrumb, card action links, Edit button
- `styles/pages/students.css`, `styles/pages/teachers.css` — clickable-card treatment, full profile modal styles

### 2. Database migration

One migration, three independent, additive changes bundled together because they ship in the same update:

1. **`resources.external_url`** (nullable) added; `file_name`/`file_type`/`file_size`/`storage_path` changed from `NOT NULL` to nullable, with a new `resources_has_content` check requiring a file, a URL, or both. The `resources_with_context` view is rebuilt to expose the new column. No existing row is affected — every current resource already has all four file columns filled in, so this only *widens* what's valid.
2. **One new category row: "Suggested Videos"** (`slug: suggested_videos`). See §3 below for why this was the one category added, and why "Viva Questions" (also in the feature brief's example tree) was not.
3. **Teacher title constraint widened** to include "Head of Department" — a plain `ALTER ... CHECK`, no data touched.

**At the time of this report, the next required step was to run this migration** in the Supabase SQL Editor before the new code will work end-to-end (the app will still load without it, but URL-only resources and the HOD title will fail at the database layer until it's applied). It's idempotent — safe to re-run.

### 3. Implementation notes and judgment calls

**Feature 1 — Folder navigation.** The existing category-card hub (`Books`, `Class Notes`, `Lab Reports`, `CT Questions`, `Semester Questions`, `Provided Copies`, plus a virtual `Archive` card) already existed before this update. The actual "large unstructured dump" was *inside* a category — all resources across every subject in one flat, dropdown-filtered grid. That's what got fixed: opening a category now shows **Subject folders** first (one tile per subject with a live count), and only clicking into a subject shows its resource list, with a breadcrumb back out. This matches the brief's own concrete example (`Resources → Books → Physics → resource list`) exactly.

I deliberately did **not** build the illustrative tree's "Lab" and "Question Papers" wrapper groups (each bundling several categories under one folder) — the brief itself says the tree is "similar to" a target and to adapt to the real taxonomy, and the six categories are explicitly locked at the database and RLS layer ("no add/remove functionality... at the app or RLS layer"). Introducing a fake grouping layer above them would have meant either inconsistent folder depth (some categories 3 levels deep, some 4) or inventing category names that don't match what's already in the Resource Manager's dropdown. I kept one vocabulary everywhere instead. This is easy to layer on later as a pure display concern if you still want it — happy to add it as a follow-up.

**Feature 2 — External URL.** A resource can now be file-based, URL-based, or both, exactly as specified. The Resource Manager didn't have an *Edit* flow at all before this (only Create/Delete/Archive), and "admin can edit/remove the URL" requires one — so `UploadResourceDialog.js` now does double duty as Create/Edit, the same pattern this codebase's own `TeacherFormDialog.js` already used. Students see "Open Resource ↗" for links and the unchanged "Open →" for files (both, if a resource has both) — never a fake download button for a link-only resource.

**"Suggested Videos" got its own category; "Viva Questions" did not.** The brief gives "Suggested Videos" a concrete use case with named example items ("Simple Pendulum Experiment," "Titration Experiment") and ties it directly to this update's new URL capability — a real, current need. "Viva Questions" appears only inside the illustrative tree with no concrete detail anywhere else in the brief. Adding a real database category for the former is well-justified; speculatively adding one for the latter isn't. If you do want a "Viva Questions" folder, it's a one-line addition to reach parity with how "Suggested Videos" was added (see the migration's own comments) — flagging this as a natural follow-up.

**Feature 5 — a real discrepancy caught.** The brief lists existing teacher titles as "Professor, Assistant Professor, Lecturer." The actual code and database have **four**, not three — "Associate Professor" was already there but wasn't mentioned in the brief. I added "Head of Department" to the real four-title list (now five), not the brief's incomplete three, and appended it at the *end* of the list rather than the front (the brief's own ordering) — the Add Teacher dialog defaults its title dropdown to the first item in the list, so putting "Head of Department" first would have made it the pre-selected title for every newly-added teacher, which is a footgun for a rank exactly one person should hold.

**Two bugs I found and fixed while verifying my own work**, both worth knowing about:
- The admin's *create* flow (`handleUploadSubmit`) initially still assumed a file was always present when I built the rest of Feature 2 around it — it would have broken URL-only creation. Fixed: it now only uploads when a file was actually picked, and always passes `external_url` through.
- "Archive" moves a file's Storage object between folders — a link-only resource has no file to move, so trying to archive one would have failed with a confusing low-level error. Fixed: the Archive button is now hidden for a resource with no file (Editing a link-only resource's metadata/URL still works normally).

**Scope decision:** the Admin Resource Manager's own resource list stays a flat list (unchanged) rather than gaining the same Subject-folder browsing as the student Vault. The "unstructured dump" complaint was framed around the student experience; an admin managing resources benefits more from a scannable flat list with inline actions than from clicking through folders. This is easy to extend later if wanted.

### 4. Validation performed

I don't have a live Supabase instance to run against in this environment, so validation here means: careful manual tracing of every code path, plus everything mechanically checkable —

- `node --check` (real JS syntax/parse validation, not just a brace count) on all 20 touched/created `.js` files — **all pass**.
- Brace-balance check on all 4 touched CSS files — **all balanced**.
- Structural sanity check on both new SQL files (parenthesis balance, even `$$` dollar-quote pairs) — **both pass**.
- Traced the full data path end to end for `external_url`: table → view → `getResources()`/`getResourceById()` (both `select('*')` on the view, so nothing else needed updating) → every rendering surface (`ResourceCard.js`, `ResourceCategoryPage.js`'s default row renderer, used by both the Resource Manager and the Archive Manager, and `SearchPage.js`, which reuses `ResourceCard.js` directly).
- Traced the Create and Edit flows against the DB's `resources_has_content` constraint to confirm the UI can't produce a state the database would reject (and confirmed the DB still rejects it if the UI is ever bypassed).
- Confirmed `getCategories()`/`getResourceCounts()` have no hardcoded assumption about category count, so the new "Suggested Videos" row needed no other code changes to appear correctly everywhere categories are listed.
- Confirmed the new Subject-folder state (`outerState.subject`) is correctly invalidated when it doesn't belong to the category being viewed (e.g., after switching categories), so it can't silently show an empty, mismatched view.
- Confirmed the Student/Teacher profile modals expose only fields already shown on the existing cards (cross-checked against the actual database columns in the `students`/`department_teachers` tables — no email, phone, or other private field exists to accidentally expose).

I could not verify: actually applying the migration to a real database, actually rendering the pages in a browser, or a screen-reader pass. I'd treat those as the remaining steps before calling this launch-ready.

### 5. Manual Supabase steps required

1. Open the Supabase Dashboard → SQL Editor.
2. Run `022_folder_nav_external_url_hod.sql` (Part A), then `023_student_request_nickname_bio.sql` (Part B) — see that migration in Part B below. Order matters only in that both should run after everything already applied (021 and earlier); they don't depend on each other.
3. No Storage bucket, policy, or bucket-config changes are needed for either migration.

### 6. Follow-up items worth knowing about

- **"Viva Questions" folder** — not added; see §3. Straightforward to add later the same way "Suggested Videos" was.
- **Lab / Question Papers wrapper grouping** — not built; see §3. Would be a pure front-end display layer on top of what's already here.
- **Replacing a file *and* changing its subject in the same edit** — the new file is written to the *same* Storage path the old file had (via `replaceResourceFile`, which overwrites in place), which was originally named after the *old* subject. This is cosmetic only — the app's behavior, security, and display are all driven by the database columns, not the Storage path string — but the path name in the Storage bucket itself will look slightly stale in this specific combination. Not fixed here to avoid a riskier delete-and-re-upload dance for a purely cosmetic issue.
- **Editing a resource whose subject has since been marked inactive** — handled (the dialog now keeps that one subject selectable even though it's inactive), but flagging it since it's a subtle case.

---

## Part B — Student Self-Registration: Nickname + Bio

### What was wrong

The self-registration form (`StudentProfileRequestDialog.js`, opened from the Students page and the Account page) was missing Nickname and Bio, even though the admin's own "Add Student" form has always had them. This was actually a deliberate decision in the original build ("directory decoration, not identity evidence") — this fix reverses that decision for just these two fields, exactly as requested.

### Files changed

- `database/migrations/023_student_request_nickname_bio.sql` *(new)*
- `services/students.service.js` — passes `nickname`/`bio` through to the RPC
- `components/students/StudentProfileRequestDialog.js` — added the two fields
- `pages/common/profileRequestFlow.js` — pre-fills them on resubmission, sends them on submit
- `components/dashboard/ClaimRequestsPanel.js` — shows them on the admin's review card

### How it works

Nickname and Bio are collected exactly like the existing Department field on the same form: optional, plain text (Bio is a short textarea), no format validation — matching the admin form's own treatment precisely. Nothing about who can submit, who can approve, the RLS on the requests table, or the claimed-student access model changed.

The data path: the self-registration RPC (`submit_student_profile_request`) gained two new optional parameters and stores them on the pending request row. When an admin **approves a request that creates a brand-new student** (no existing directory match), those values are copied onto the new official row exactly once — the same way name, roll, department, and photo already are. When approval instead **claims an existing student record**, nothing is overwritten — not the new fields, not any of the others — following the exact rule already in place for every other field ("an existing official record is never overwritten by a submission").

I also added Nickname/Bio to the admin's request-review card, since otherwise an admin approving a request would have no way to see what was submitted before it becomes part of the official record.

`facebook_url` was intentionally left out — you asked for Nickname and Bio specifically, and the reasoning for excluding it originally (further from "identity evidence" than the other two) still applies to it alone.

### How I verified it

- `node --check` on all four touched `.js` files — all pass.
- Structural check on the new migration SQL (parens balanced, `$$` pairs even) — passes.
- Traced the full path by hand: form field → `values.nickname`/`values.bio` → `profileRequestFlow.js` → `submitStudentProfileRequest()` → RPC parameter → `submitted_nickname`/`submitted_bio` column → (on approval, new-row path only) `students.nickname`/`students.bio` → visible on the student's card and in the new larger profile popout from Part A.
- Confirmed the "existing row is never overwritten" branch of `approve_claim_request()` is untouched, so claiming an existing directory entry still can't alter that student's own nickname/bio.
- Confirmed the admin review card's existing `createDetailRow()` helper already skips a field cleanly when it's empty (returns `null`, filtered out before rendering), so the common case — a request with no nickname/bio filled in — doesn't clutter the review card with blank rows.
- Could not verify by actually submitting a request end-to-end against a live database, for the same reason noted in Part A.

### Manual Supabase step required

Run `023_student_request_nickname_bio.sql` (after 022, and after everything already applied through 021) in the SQL Editor.

---

## Everything not touched

Per the brief for Part A and the explicit instructions for Part B, the following were deliberately left exactly as they were: authentication, all RLS policies apart from the new `resources_has_content`/title-constraint widenings described above (no *access* rule changed), the three application roles (Super Admin / Admin / Student — no new role was added anywhere), the claim/approval workflow's logic and permissions, existing Archive behavior for file-based resources, existing file-based resources and their download behavior, the Student/Teacher Directory's overall design, and unrelated homepage/admin pages.

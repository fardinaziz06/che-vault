# ChE Vault — UI/Experience Polish: Historical Implementation Report

> **Historical record (2026-09-10).** This report captures the UI-polish/Teacher Directory milestone as implemented at that time. Later work added Storage-backed teacher photos, Alumni, the folder-first Vault, and further navigation/upload fixes. For current behavior, use the root README and the current architecture/storage documents.

## 1. Implementation Summary

This phase polished the existing ChE Vault UI and added the Department Teacher Directory, without rebuilding the application, replacing the resource architecture, or converting Academic Years/Semesters into CRUD. Every change below is additive or a targeted swap on top of the working codebase from the previous (Resource Library + Admin Settings) phase.

**Fully implemented and verified:**
- Homepage navigation, hero copy, footer cleanup
- Homepage real-data wiring: Resource Preview, Recently Added, Vault by Numbers, Semester counts — all pulling from Supabase, zero fake data
- Vault interior: animated background, CSS header orb, enhanced card hover, `prefers-reduced-motion` handling
- Vault Academic Dashboard navigation (Year 1–4 / Semester 1–8)
- Department Teacher Directory: migration, service, public page, admin manager
- A shared Admin Console control styling layer, applied to the new Teacher Manager and to the specific buttons the spec named

**Partially implemented — see §9 (Known Limitations) for the honest scope boundary:**
- Admin Console UI consistency (§11): the shared layer exists and is used by new/targeted work; most existing dialogs still carry their own original inline styles
- Responsive verification (§13): every new/changed CSS rule includes responsive breakpoints, but there was no browser available in this environment to visually confirm rendering — see §8

---

## 2. Files Added

| File | Purpose |
|---|---|
| `database/migrations/017_department_teachers.sql` | Teacher Directory schema + RLS |
| `services/teachers.service.js` | `getTeachers`/`createTeacher`/`updateTeacher`/`deleteTeacher` |
| `pages/teachers/index.html`, `pages/teachers/TeachersPage.js` | Public Teacher Directory (`/pages/teachers`) |
| `admin/teachers/index.html`, `pages/admin/AdminTeachersPage.js` | Admin Teacher Manager (`/admin/teachers`) |
| `components/teachers/TeacherCard.js` | Public directory card |
| `components/dashboard/TeacherFormDialog.js` | Add/Edit Teacher dialog (one file, both modes) |
| `styles/pages/teachers.css` | Public Teacher Directory styles |
| `ChE-Vault-UI-Polish-Implementation-Report.md` | This report |

## 3. Files Modified

| File | What changed |
|---|---|
| `index.html` | Nav simplified; hero copy/CTA updated; footer cleaned up; Resource Preview/Recently Added/Vault by Numbers/Semester counts rewired to real Supabase data (was: hard-coded) |
| `pages/vault/VaultPage.js` | Background canvas + header orb mounted; new Academic Dashboard nav prepended to the hub panel |
| `styles/pages/vault.css` | CSS for the background canvas layering, orb, Academic Dashboard nav |
| `styles/pages/admin.css` | New shared `.admin-input`/`.admin-select`/`.admin-btn`/`.admin-action-group` layer; enhanced `.resources-category-card` hover; fixed `.admin-content` missing `min-width:0` (the Gallery empty-state clipping bug); Teacher Manager list styles |
| `components/dashboard/StudentsPanel.js` | "+ Add Student"/Edit/Delete/Remove Claim retrofitted onto the shared button classes; dead inline-style constants removed |
| `components/dashboard/GalleryMemoriesPage.js` | "+ Add Memory" and Delete retrofitted onto the shared button classes |
| `components/dashboard/Sidebar.js` | "Teacher Manager" entry added |
| `config/routes.config.js` | `TEACHERS` and `ADMIN_TEACHERS` routes added |
| `services/index.js` | `teachers.service.js` exported; also removed a stale reference to the two dead mock resource files (see §9) |

**Removed:** `services/resourceLibrary.service.js`, `services/resourceManager.service.js` — these had been reintroduced (likely accidentally) since the previous phase's delivery. Re-verified they were still dead/broken (unwired from the barrel, importing exports that no longer exist) and removed them again.

## 4. Database Migration

`017_department_teachers.sql` — one table, `department_teachers`:

```
id, name, email, photo_url, title, display_order, is_active, created_at, updated_at
```

- `title` is a `CHECK` constraint against the 4 fixed ranks (Professor / Associate Professor / Assistant Professor / Lecturer) — not a lookup table, matching how this project already treats other small fixed sets.
- `photo_url` was the external-URL representation used at this milestone; later Migration 018 added Storage-backed teacher photos, which are current.
- RLS: public `SELECT`, Admin/Super Admin `INSERT`/`UPDATE`/`DELETE`, reusing `is_admin()` exactly as every other table in this project.
- No seed data — the directory starts genuinely empty.

**Verified** by installing PostgreSQL locally and replaying migrations 003→017 against it (twice, confirming idempotency), plus role-based tests: anonymous read, admin write, student writes rejected, invalid `title`/blank `name` rejected by their `CHECK` constraints, and the existing `01_functional_tests.sql` regression suite re-run with zero failures.

## 5. Homepage Changes

- **Nav:** Semesters / Students / Gallery / About / Sign in. Removed Library, Uploads, the duplicate "Enter ChE Vault" nav button, and the eyebrow line.
- **Hero:** headline unchanged; sub-copy replaced with "Everything for ChE, in one place."; only the one primary CTA remains.
- **Footer:** "Semesters" column retitled "Academic Years"; dead Faculty/Research/Events/Contact links replaced with real About/Teachers links; copyright → 2026.
- **Resource Preview, Recently Added, Vault by Numbers, Semester counts:** one `getResources({ activeOnly: true, isArchive: false })` call feeds all four sections (plus `getAllSubjects`/`getStudents` for the two remaining stats), each with its own clean empty state. Verified with `jsdom`: ran the actual script against a real DOM with zero data (confirms every stat shows `0`, not a fake placeholder, and both list sections show their empty state) and again with synthetic resource data (confirms correct rendering **and** that newly-added HTML-escaping correctly neutralizes a title containing `<`, `"`, `&` — this page had never rendered admin-provided data into `innerHTML` before this phase).
- `get_vault_stats()` (the existing admin dashboard RPC) turned out to be `is_admin()`-gated and unusable for a public page — the four stats are computed from the public-read services instead.

## 6. Vault Interior Changes

- **Background:** a canvas-based particle network (slow drift, faint proximity lines, subtle glow) — a deliberately more restrained relative of the homepage's own background, not a copy of its full effect.
- **Header orb:** pure CSS — three rotating rings at different axes/speeds around a glowing core. No canvas, no library.
- **Cards:** `.resources-category-card` (shared between the Admin Resource Manager and the student Vault) got more elevation, a border-color shift, and an accent-tinted glow on hover.
- **Academic Dashboard nav:** new section on the Vault hub — Year 1–4, each with its two semesters, every link a plain `/pages/vault?semester=N` deep link (the same parameter the existing semester-scoped view already reads — no new routing).
- **Reduced motion:** the canvas checks `prefers-reduced-motion` in JS and, when set, draws exactly one static frame with fewer particles and never starts its animation loop at all (verified at runtime — see §8). Every CSS `animation`/`transition` added this phase (orb rings, card hover, nav link hover) is automatically covered by the project's existing global `prefers-reduced-motion` rule in `base.css`, which applies to `*, *::before, *::after` site-wide.

## 7. Admin UI Changes

- New shared layer in `admin.css`: `.admin-input`/`.admin-select`/`.admin-textarea` (including a custom `<select>` chevron, since CSS alone can't reskin the browser-default one), and `.admin-btn` with `--primary`/`--secondary`/`--danger`/`--special` variants plus `.admin-action-group`. Colors/spacing were pulled from the existing inline-style patterns already in use, not invented.
- Applied to: the new Teacher Manager (built with it from the start), and — matching the spec's own named examples — "+ Add Student", "+ Add Memory", Edit, Delete, and Remove Claim. Remove Claim now uses the new `--special` (amber) variant rather than reusing Delete's red, matching the spec's own 4-category naming (Primary/Secondary/Danger/Special) — this is a deliberate change from the previous phase's reasoning that it should look identical to Delete; both are documented in the code.
- Fixed the Gallery empty-state horizontal clipping: `.admin-content` was missing `min-width: 0`, which `.admin-main` (its own parent) already had. A flex child without it won't shrink below its longest unwrapped text — Gallery's empty-state message happens to be the longest such string anywhere in the Admin Console, which is why it was the one that visibly clipped; the bug itself wasn't Gallery-specific.
- **Not retrofitted this phase:** the existing per-entity dialogs (`AddStudentDialog.js`, `EditStudentDialog.js`, `AddSubjectDialog.js`, `AddSemesterDialog.js`, and others) still use their own original inline styles. They already look consistent with each other today; moving them onto the shared classes is a real, mechanical, low-risk follow-up — just one this phase's remaining footprint didn't extend to in full. This is stated plainly rather than left implicit.

## 8. Teacher Directory Changes

- **Public** (`/pages/teachers`): a simple directory grid — Photo, Name, Title, Email only, matching the spec exactly. No search/filter (not asked for; the directory is short).
- **Admin** (`/admin/teachers`): Add/Edit/Delete, a simple flat list (no batches/sub-grouping the way Students has), added to the sidebar.
- **Historical photo representation:** teacher photos were treated as external URLs in this milestone. Later Migration 018 introduced the current `teacher-photos` Storage flow.

## 9. Validation Performed

| Check | Result |
|---|---|
| `node --check` on every `.js` file in the project | Pass |
| `git diff --check` | Clean |
| Full module import graph (17 core files: barrel, every touched/new page, layout, dialog) actually executed in Node | Imports cleanly, no missing exports |
| Migration 017 applied twice against real PostgreSQL 16 | Clean both times (idempotent) |
| Role-based RLS tests (anon/student/admin) against `department_teachers` | Pass |
| Existing `01_functional_tests.sql` regression suite | Pass, zero regressions |
| Homepage script run against a real DOM (`jsdom`), zero-data case | Every stat shows `0`; both list sections show clean empty states |
| Homepage script run against a real DOM with synthetic resource data | Renders correctly; HTML-escaping confirmed working against a deliberately hostile title string |
| Vault background canvas run against a real DOM with a mock 2D context | Normal motion: RAF loop runs and draws; `unmount()` provably cancels it (draw count stops incrementing). Reduced motion: exactly one draw call, RAF loop never started |
| CSS parse validation (`css-tree`) on every new/changed stylesheet | Clean, including isolating each new block to rule out any interaction with a pre-existing, unrelated parse issue elsewhere in `admin.css` (confirmed via a fresh copy of the original zip — not something introduced this phase) |
| Archived resources excluded from homepage previews | Confirmed (`isArchive: false` on the homepage's resource fetch) |

**Not performed — being direct about this, per the spec's own instruction not to claim otherwise:** there is no browser or browser-automation tool available in this environment. Nothing in this report claims a visual pass happened. Everything above was verified through Node execution, `jsdom`, real PostgreSQL, and static parsing — real, but not a substitute for opening the actual pages. Before shipping:
- Load the homepage, Vault, Teacher Directory (public + admin), and the retrofitted admin screens in an actual browser at desktop/tablet/mobile widths.
- Confirm the particle background and orb render and animate as intended, and that reduced-motion settings in a real OS/browser actually suppress them.
- Click through resource browsing/search/filtering and admin CRUD end-to-end against a real Supabase project (this phase's changes to `VaultPage.js` were limited to wrapping the existing hub panel — its filtering logic itself wasn't touched — but only a real run confirms nothing broke).
- Apply migration 017 to the real Supabase project, then exercise the Teacher Directory for real: add a teacher with a real photo URL, confirm it appears publicly, edit and delete it.

## Known Limitations

- Admin Console control consistency (§11) is a foundation plus a targeted pass, not a full retrofit — see §7 for exactly what's covered.
- No responsive browser verification was possible — see §9.
- Teacher photos were external URLs in this milestone (§8); current releases use the `teacher-photos` Storage bucket.
- The homepage's semester-card "courses" preview text (e.g. "ChE 101 · Math 101 · Phy 101 · Chem 101") is unchanged, decorative curriculum text — the spec asked for real *resource counts* on these cards, which are now live; the course-name text was out of that scope.


## 2026-10-05 — Final Management Center sidebar utility link repair

The last navigation visual defect was in the shared Admin sidebar utility links. The `.admin-sidebar-back` rule had a malformed selector/declaration boundary, so **Home** and **Back to Vault** fell back to mostly unstyled inline content and appeared clipped against the sidebar edge. The rule is now a valid contained layout with a 12px sidebar gutter, consistent button-like border/radius/padding/typography, explicit box sizing, and responsive drawer compatibility.

No page route, JavaScript behavior, permissions, database, Storage, or resource-management logic was changed by this repair.


## Upload dialog reliability — 2026-10-05
The resource upload/edit dialog keeps the existing visual design but now remains mounted while the controller performs its asynchronous work. It shows failures inline, disables duplicate submission during the operation, and closes only after a successful result.


## 2026-10-05 — Admin Resource Manager — Year → Semester navigation repair

The folder-first Admin Resource Manager had a missing intermediate renderer for
the state created by selecting an Academic Year. The controller now shows that
year's Odd/Even Semester cards before entering the existing folder view, with Lab
retaining its fixed system-section scope. This was a frontend-only repair and did
not alter the upload/storage, database, permissions, or resource-management logic.


### Current Vault semester-navigation behavior (2026-10-06)
The current implementation supersedes the earlier `/pages/vault?semester=N` hub-link behavior described above. Clicking a semester in the Vault now opens `/pages/search?semester=<semester-id>`, and Search applies that semester ID to its resource filter. The older numeric Vault URL is retained only as a compatibility redirect.

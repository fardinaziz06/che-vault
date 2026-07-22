# ChE Vault

Student academic resource platform for Chemical Engineering, RUET.

**Milestone 3.3.0 — Supabase Authentication Foundation**

This milestone implements the complete authentication foundation using Supabase Authentication. No UI pages were built; the homepage, animations, styling, routing structure, and existing page controllers were not modified.

The project is now ready for future login screens and protected routes.

> **Note:** this file's headline above was not updated by the milestones that followed (consistent with how that earlier milestone left this file alone). Their work is documented in full where it lives:
> - Milestone 3.4A — Resource Database Architecture → `database/README.md`
> - Milestone 3.4B — Storage Architecture for Academic Resources → `services/STORAGE_ARCHITECTURE.md` and `database/README.md`
> - Phase 3.5.1 — Vault Console Layout (Admin Dashboard shell) → `admin/README.md`, `pages/admin/README.md`, `layouts/README.md`, `components/dashboard/README.md`
> - Phase 4.3 — Student Resource Library Experience & Search Integration Fix → `pages/vault/VaultPage.js`, `config/routes.config.js`
> - Milestone 2.1 — Unified Navigation & Application Architecture → [§ below](#milestone-21--unified-navigation--application-architecture), and this file's `## Routes` table

## What was added in 3.3.0

### New: `services/core/authErrors.js`

A dedicated error classification module that maps Supabase Auth error codes and HTTP status codes to user-friendly messages. Used internally by `auth.service.js`; re-exported from `services/index.js` for future login screens.

| Export | Purpose |
|---|---|
| `AUTH_ERROR_CODES` | Map of GoTrue error codes → display-ready messages |
| `AUTH_STATUS_MESSAGES` | HTTP status code fallbacks |
| `getAuthErrorMessage(err)` | Resolves any Supabase error to a display-ready string |

### Enhanced: `services/auth.service.js`

| Change | Detail |
|---|---|
| `getSession()` added | Canonical function for reading the current session from localStorage. `checkSession()` is now a deprecated alias. |
| `initAuth(onStateChange?)` added | Single startup call that restores the persisted session and subscribes to auth events. Returns `{ user, unsubscribe }`. |
| `signIn()` improved | Now uses `getAuthErrorMessage()` so the `error` field in the ServiceResponse is suitable for direct display in a login form. |
| `signOut()` improved | Logs a confirmation message on success. |
| `getAuthErrorMessage`, `AUTH_ERROR_CODES` re-exported | Login screens can import these from `services/index.js` without reaching into `services/core/`. |

### Enhanced: `services/core/supabaseClient.js`

Added `flowType: 'pkce'` to the Supabase client auth configuration. PKCE (Proof Key for Code Exchange) is more secure than the implicit flow for email-confirmation and password-reset links, and is required for OAuth flows in future phases. No breaking change for email/password auth.

### Enhanced: `config/supabase.config.js`

Added `AUTH_REDIRECT_URLS` and `AUTH_ALLOWED_ORIGINS` for centralised management of Supabase Auth redirect paths. `resetPassword()` now reads `AUTH_REDIRECT_URLS.RESET_PASSWORD` instead of hardcoding the path.

## Authentication foundation

`services/auth.service.js` is the only module that talks to Supabase Auth.

| Need | Function | Notes |
|---|---|---|
| Sign in | `signIn(email, password)` | Returns `ServiceResponse`; `error` is display-ready |
| Sign out | `signOut()` | Returns `ServiceResponse`; clears localStorage session |
| Detect current user (server-validated) | `getCurrentUser()` | Network call; use for security-sensitive gates |
| Get session (local, fast) | `getSession()` | localStorage read; no network call |
| Quick logged-in check | `isAuthenticated()` | Boolean; built on `getSession()` |
| Startup session restore + listener | `initAuth(onStateChange?)` | Returns `{ user, unsubscribe }` |
| Auth state subscription | `onAuthStateChange(callback)` | Returns unsubscribe function |
| Map an error to a display string | `getAuthErrorMessage(err)` | Ready for login form error display |
| Error code catalogue | `AUTH_ERROR_CODES` | Branch on `code` in a login screen |
| Legacy admin check | `isAdmin(user)` | Unchanged; prefer `permissions.isAdmin(user)` |
| Password helpers | `resetPassword(email)`, `updatePassword(newPassword)` | Unchanged |

## Session persistence

Sessions survive page refreshes automatically. Three SDK options cooperate to achieve this:

| Option | Value | Effect |
|---|---|---|
| `persistSession` | `true` | Stores the session in `localStorage` |
| `autoRefreshToken` | `true` | Silently refreshes the JWT before it expires |
| `detectSessionInUrl` | `true` | Exchanges email-link one-time tokens for a full session |
| `flowType` | `'pkce'` | Secures email confirmation and password-reset links |

On page load, calling `initAuth()` (or `getSession()`) restores the persisted session without a network call.

## Using initAuth() in a future page controller

```js
// In pages/vault/VaultPage.js (example — not built yet):
import { initAuth } from '../../services/index.js';

export default class VaultPage {
  async mount(root) {
    const { user, unsubscribe } = await initAuth((user, event) => {
      if (event === 'SIGNED_OUT') window.location.href = '/';
    });

    this._unsubscribe = unsubscribe;

    // Render immediately using the restored session:
    if (user) this._renderAuthed(root, user);
    else      this._renderPublic(root);
  }

  unmount() {
    this._unsubscribe?.();
  }
}
```

## Using signIn() in a future login screen

```js
import { signIn, getAuthErrorMessage, AUTH_ERROR_CODES } from '../../services/index.js';

async function handleSubmit(email, password) {
  const { success, data, error, code } = await signIn(email, password);

  if (!success) {
    showFormError(error);   // already user-friendly; no translation needed

    // Branch on specific codes when you need custom UI:
    if (code === 'email_not_confirmed') {
      showResendConfirmationButton();
    }
    return;
  }

  // data.user and data.session are available here:
  console.log('Signed in as', data.user.email);
}
```

## Role and permission system

Roles remain:

- `student`
- `admin`
- `super_admin`

The trusted role source is `user.app_metadata.role` in Supabase Auth.

| Need | Where it lives |
|---|---|
| Role constants and hierarchy | `config/roles.config.js` |
| Permission catalogue | `config/roles.config.js` |
| Role checks | `services/permissions.service.js` |
| Route access checks | `services/permissions.service.js#canAccessRoute` |
| Router guard wiring | `services/router.service.js#_canActivate` |

### Milestone check — role & permission system

This project already contained the full three-tier role/permission system
described above. Continuing onto this milestone, every requested item was
audited against the existing code (no rebuilding, no parallel/duplicate
logic added) and confirmed correct with a temporary behavioural check
(student / admin / super admin / no-role / invalid-role / signed-out users,
run against every helper below and against `canAccessRoute()` for both a
public and an auth-gated route):

| Requested item | Status | Lives in |
|---|---|---|
| Three roles: Student, Admin, Super Admin | ✅ Already present | `config/roles.config.js` (`ROLES`) |
| `isStudent()` | ✅ Already present | `services/permissions.service.js` |
| `isAdmin()` | ✅ Already present | `services/permissions.service.js` |
| `isSuperAdmin()` | ✅ Already present | `services/permissions.service.js` |
| `hasPermission()` | ✅ Already present | `services/permissions.service.js` |
| Route protection utilities for future protected pages | ✅ Already present | `services/permissions.service.js#canAccessRoute` + `services/router.service.js#_canActivate` (guards `/admin`; no page UI built) |
| Permission logic centralised, not scattered across pages | ✅ Already present | `config/roles.config.js` (data) + `services/permissions.service.js` (logic) |
| No duplicate role-check logic | ✅ Confirmed | `services/index.js` deliberately namespaces `permissions.*` instead of flattening it, so it never shadows the pre-existing `auth.service.js#isAdmin()` — see the comment block at the top of `permissions.service.js` |
| Login UI / Dashboard / Student pages / DB tables / Upload system | ✅ Confirmed not built | `AdminDashboardPage.mount()`, `VaultPage.mount()`, `SearchPage.mount()` all intentionally throw/no-op; `profiles` table is documented only, not created |

No application code changed as part of this check — this section is documentation only.

## Service layer

| Service | Purpose |
|---|---|
| `auth.service.js` | Supabase Auth foundation (signIn, getSession, initAuth, …) |
| `permissions.service.js` | Role and permission helpers |
| `vault.service.js` | Semester CRUD, course CRUD, featured books |
| `resource.service.js` | Resource CRUD |
| `storage.service.js` | Academic resource storage (Milestone 3.4B: upload/replace/archive/restore/delete, URLs, existence/metadata checks, Resources-table sync) + legacy image upload helper. See `services/STORAGE_ARCHITECTURE.md`. |
| `search.service.js` | Resource-only full-text search |
| `stats.service.js` | Vault statistics RPC and course resource count |
| `user.service.js` | Profile and role helpers |
| `router.service.js` | Framework-free route guard / navigation prep |

Core utilities:

| Module | Purpose |
|---|---|
| `services/core/supabaseClient.js` | Singleton Supabase client with auth config |
| `services/core/apiClient.js` | ServiceResponse helpers, serviceCall(), normaliseError() |
| `services/core/authErrors.js` | Auth error code map and getAuthErrorMessage() |

## Supabase setup

### Credentials

Open `config/supabase.config.js` and set:

```js
export const SUPABASE_URL      = 'https://your-project-id.supabase.co';
export const SUPABASE_ANON_KEY = 'your-anon-public-key';
```

Never commit real credentials. See `.env.example` for credential injection notes.

### Authentication provider

In the Supabase Dashboard → Authentication → Providers:

- Enable **Email** provider (on by default)
- Optionally enable **Confirm email** for new signups

### Redirect URLs

In Supabase Dashboard → Authentication → URL Configuration → Redirect URLs, add:

```
http://localhost:5500/reset-password
http://127.0.0.1:5500/reset-password
```

Add your production URL when deploying. Also update `AUTH_ALLOWED_ORIGINS` in `config/supabase.config.js`.

### Expected tables

The service layer expects these Supabase tables (created in a future milestone):

- `semesters`
- `courses`
- `resources`
- `books`
- `profiles`

### Storage buckets

- `resources` — academic resource files (PDF, DOCX, PPTX, ZIP, JPG, JPEG, PNG). Folder structure: `<year>/<semester>/<subject>/<current|archive>/<file>`. Bucket creation, size/MIME limits, and Row Level Security are defined in `database/migrations/006_storage_architecture.sql`; the JS-side Storage Service is `services/storage.service.js` (see `services/STORAGE_ARCHITECTURE.md` for the full design write-up).
- `images` — cover art, thumbnails, resource previews (unchanged from the Authentication milestone).

## Routes

| Route | Path | Status |
|---|---|---|
| Home | `/` | Implemented — now links into the Vault ("Enter ChE Vault", nav + hero) |
| About | `/pages/about/index.html` | Implemented (Milestone 2.2) — static page, no controller |
| Vault | `/pages/vault/index.html` | Implemented (Phase 4.3) — now the app's central hub (Milestone 2.1) |
| Search | `/pages/search/index.html` | Routed + linked from Vault (Phase 4.3); UI itself still a stub, see `pages/search/SearchPage.js` |
| Management Center (formerly "Admin Dashboard") | `/admin` | Implemented (layout only — Phase 3.5.1), auth-gated for Admin / Super Admin |
| Academic Structure | `/admin/academic` | Implemented (layout only — Phase 3.5.1), auth-gated |
| Resource Manager | `/admin/resources` | Implemented (layout only — Phase 3.5.1), auth-gated |
| Archive Manager | `/admin/archive` | Implemented (layout only — Phase 3.5.1), auth-gated |
| User Management | `/admin/users` | Implemented (layout only — Phase 3.5.1), auth-gated |
| Settings | `/admin/settings` | Implemented (layout only — Phase 3.5.1), auth-gated |

"Layout only" = sidebar, topbar, route guard, and a "Coming Soon" placeholder.
No CRUD, uploads, or database queries yet — see `admin/README.md`.

The Path column shows each route's real, working static file path, not the
conceptual `path` field some `config/routes.config.js` entries use (e.g.
`VAULT.path` is `/vault`) — this project has no build step and no server
rewrites (see `admin/README.md`), so only a real file path resolves. Every
link added in Milestone 2.1 and Milestone 2.2 below uses the real path. The
six admin routes are the one exception: their `path` *is* their real,
resolvable path (a static server serves `index.html` for a bare directory
request), which is exactly what makes the client-side navigation added in
Milestone 2.2 safe to `pushState` to — see that section below.

## Milestone 2.1 — Unified Navigation & Application Architecture

Connects the pages above into one experience. No new pages, no new routes,
no changes to CRUD/upload/search logic or to any page's visual design —
every route in the table above already existed and was already
"Implemented"; this milestone only adds the links between them (plus one
label rename). Full reasoning lives as comments in each file touched.

**Navigation changes**
- Homepage: added a prominent "Enter ChE Vault" button, in both the sticky
  nav and the hero, each with a short fade transition before handing off to
  the Vault. Every existing homepage section, animation, and button is
  untouched.
- Vault: the single Search link added in the Phase 4.3 Integration Fix is
  generalized into a small hub nav — Dashboard (Vault itself), Search,
  Academic Manager, Archive, Management Center — so every major existing
  feature is one click away, per the milestone spec's own "Vault becomes
  the central hub" requirement.
- Search: added one static link back to the Vault (it had no header/nav of
  its own to add one to — `SearchPage.js`'s `mount()` is still a stub).
- Admin Console (all six pages): added one link back to the Vault in the
  shared `Sidebar.js`, so it appears on every admin page at once via
  `layouts/AdminLayout.js` without editing each page individually.
- "Admin Dashboard" is renamed "Management Center" everywhere it's used as
  a nav-facing label (`config/routes.config.js`, the `/admin` page's
  `<title>`, `AdminDashboardPage.js`'s title metadata). The route's `id`
  and URL (`/admin`) are unchanged, and so is everything the page renders
  — its own on-page heading already just said "Dashboard", matching
  `Sidebar.js`'s "Dashboard" landing item within the console, so neither
  needed to change.

**Pages connected:** Home ↔ Vault ↔ Search, Vault → Academic Structure /
Archive Manager / Management Center, and Management Center's existing
Sidebar (Dashboard ↔ Academic Structure ↔ Resource Manager ↔ Archive
Manager ↔ User Management ↔ Settings, already fully wired — see
`components/dashboard/Sidebar.js`) ↔ Vault. Every page now has a path back
to the Vault; nothing is a dead end.

**Routes added:** none. See the note under the table above.

**Existing components reused:** `components/dashboard/Sidebar.js` (given
one new element, not rebuilt), the `.nav-cta` / `.btn-primary` button
styles already defined in `index.html` (the new "Enter ChE Vault" buttons
reuse these rather than introducing new ones), and the
`.vault-header-row` layout the Phase 4.3 Integration Fix already
established (its one link is generalized into several, same slot).

## Milestone 2.2 — Navigation Intelligence & Dynamic User Experience

Builds on Milestone 2.1 rather than redoing it — most of that milestone's
navigation wiring (the homepage's semester cards, resource-category pills,
and footer links) turned out to already deep-link correctly into the Vault,
so this milestone's actual footprint is narrower than its spec first
suggests. No existing page was rebuilt, no visual identity changed; every
addition below either reuses an existing page with new deep-link filters or
extends a component already designed for exactly this.

**Navigation fixes (Part 1 — homepage elements that didn't go where their
label said)**
- Top nav "Uploads" was scrolling to the homepage's own upload-preview
  section (`#uploads`) instead of opening a real page. Now links to
  `/pages/vault/index.html?sort=newest` — see the `sort` addition below;
  no new page needed, since the Vault unfiltered and sorted newest-first
  already *is* "recent uploads."
- Top nav "About" was scrolling to `#stats` (the "vault by numbers"
  section) — a mislabeled link, not a missing feature. Now opens the new
  About page (see Part 1 addition below).
- Hero "Browse resources" button was scrolling to the homepage's own
  `#quick-resources` section instead of opening the Resource Library. Now
  links to `/pages/vault/index.html`.
- "Enter ChE Vault," "Explore semesters," the "Library"/"Semesters" nav
  items, all 8 semester cards, and all 7 resource-category pills were
  already correct (Milestone 2.1) and are unchanged.

**Part 1 addition: About page.** `pages/about/index.html` — static,
`module: null` in `config/routes.config.js` (no controller, same shape as
Home), styled via a new `styles/pages/about.css` against the existing
token system. Its category-breakdown section reads live from
`models/resource.model.js`'s `RESOURCE_CATEGORY_LIST` /
`RESOURCE_CATEGORY_META` rather than duplicating those 7 labels by hand.
`pages/README.md`'s older "About intentionally not in the route tree" note
is updated to reflect this — that was a real prior decision, superseded by
this milestone's spec explicitly asking for the page.

**Part 2 (resource shortcuts):** the 7 existing category pills already
covered Books / Class Notes / Semester Questions / Lab Reports / Provided
Copies / Archive correctly. Added an 8th pill, "Search," linking to
`/pages/search/index.html` — the one shortcut in the spec's list that
isn't a Vault category filter, so it carries its own `href` instead of
going through the `?category=` pattern the other 7 share.

**Part 3 (semester pages) — enhancement, not a new page.** A semester
card's destination was already correct (`?semester=N`, Milestone 2.1).
Added to `pages/vault/VaultPage.js`: a scope banner shown only when
`?semester=` is present — a link back to the semester picker, a "Viewing:
Nth Semester" label, and 5 one-click category shortcuts (Books / Notes /
Questions / Labs / Provided Copies, the set Part 3 names) that apply the
*same* category filter the toolbar's own dropdown already does. Also
fixed a real bug while in there: the toolbar's `onChange` used to replace
`state` wholesale with the toolbar's own state shape, which has no
`semester`/`year` keys — touching *any* toolbar control while viewing a
semester deep link silently dropped back to the full, unscoped library.
Now merged instead of replaced.

**Part 4 (SPA-like behaviour) — scoped deliberately, see below.** The
Admin Console's six pages already shared one layout (`layouts/
AdminLayout.js`, one root element, one `mount()`/`unmount()` contract per
page — see `pages/common/BasePage.js`) built for exactly this;
`services/router.service.js` already had the History API plumbing with
its dynamic-import path stubbed out and documented as a "future phase."
That future phase is now built: Sidebar navigation between the six admin
pages swaps page content in place (no full reload) instead of a real
navigation, self-guarding — a client-side transition is only attempted
when the destination's root element already exists in the *current*
document (true within the Admin Console; not true anywhere else in the
app), and it falls straight through to a real navigation on any failure,
so a broken transition can never trap a user and a direct link or hard
refresh to any admin route still works exactly as before. **Deliberately
not done:** a single persistent shell across Home ↔ Vault ↔ Search ↔
About. Those pages have genuinely different chrome by design (the
homepage's animated hero/canvas/cursor vs. Vault's plain toolbar-driven
layout), and unifying them into one shared header/nav/footer would be a
real redesign of pages this milestone's own spec says not to redesign —
plus a meaningful regression risk to hand-tuned animations that can't be
verified without a live browser in this environment. Browser Back/Forward
already worked correctly by default for ordinary navigation (nothing was
broken there to begin with) and continues to work correctly for the new
client-side admin transitions too, via the browser's own same-document-
vs-different-document popstate semantics — no special-case handling was
needed for that part. Separately, extended the existing `.js-enter-vault`
fade transition (Milestone 2.1's "Enter ChE Vault" buttons) to the rest of
the homepage's outbound links — top nav, semester cards, resource pills,
"View full library"/"View all" — so leaving the homepage feels consistent
everywhere, not just from two buttons.

**Part 5 (nav spacing):** `.nav-links` gap increased 32px → 40px. Left
`#nav`'s padding and the logo/links/actions three-way layout alone — the
"compressed" feedback reads as being about the links themselves, not the
overall frame, and the existing `space-between` layout already keeps
logo/nav/buttons visually balanced.

**Part 6 (semester structure):** all 8 semesters were already shown
correctly (Milestone 2.1). Added a "Coming soon" empty state to
`VaultPage.js` for a semester that genuinely has zero resources — distinct
from the existing "no results for your search" state, since "Reset
Filters" doesn't help when there's nothing in the semester to reset back
to. Not visible with today's mock data (all 8 semesters currently have at
least one resource — see `services/resourceLibrary.service.js`); this is
forward-looking for when that stops being true.

**Parts 7–9 (verification):** covered by construction by the fixes above,
checked directly rather than re-narrated here — every internal `href`/`src`
across all 10 HTML files was checked to resolve to a real file, all 64 JS
files pass a syntax check, all 6 CSS files have balanced rules, and the
new pill/category-grid rendering logic was run against the real data it
reads from (`models/resource.model.js`) rather than only reviewed by eye.

**Routes added:** one — `ABOUT` (`/about`, real path
`/pages/about/index.html`, static, `requiresAuth: false`).

**Existing components reused:** `components/vault/ResourceToolbar.js`
(exports its sort values now, for the deep-link parser to validate
against, instead of a second hardcoded list), `components/common/
EmptyState.js` (the "Coming soon" state is a new configuration of it, not
a new component), `components/dashboard/Sidebar.js` (existing links
gained `data-router-link`; nothing about their markup, styling, or
`data-route-id` usage changed), `base.css`'s `.back-to-vault` (reused as-is
for the About page's own back-link, styling only).

## Milestone 2.3 — Single Page Application (SPA) Conversion

Extends Milestone 2.2's client-side router rather than replacing it —
`services/router.service.js`'s dynamic-import-and-mount mechanism, its
`rootId`-based "only go client-side when the destination's mount point
already exists in the current document" guard, and its automatic
full-reload fallback are all unchanged. This milestone widens *where*
that mechanism applies, adds the pieces of "feel like one application"
it didn't yet cover (shared filter memory, scroll restoration, a loading
indicator, a notification channel), and fixes one real bug the new
end-to-end testing surfaced along the way. No page was redesigned, no
component was replaced, and every route still resolves to a real,
directly-loadable static file — a hard refresh, a bookmark, or a
JS-disabled visit all still work exactly as before.

**Part 1 (Application Shell).** The Admin Console's six pages already
shared one persistent shell (`layouts/AdminLayout.js`, Phase 3.5.1) —
unchanged. New this milestone: Vault and Search now share one too.
`config/routes.config.js`'s `VAULT`/`SEARCH` entries both carry
`rootId: 'library-app'` (previously two separate ids, `'vault-app'` /
`'search-app'`), so the router's existing mechanism now also covers that
pair — no new navigation *mechanism* needed, only a second cluster of
routes sharing a root, exactly the way the six admin pages already did.
Global overlays and a notification container — the two Part 1 items with
nowhere to live before this milestone — are new:
`components/common/AppShellChrome.js` creates both once per document,
attached to `document.body` rather than any page's own root, so they
survive every content swap by construction instead of needing special
handling to persist. **Deliberately still not joined:** Home and About.
Same reasoning as Milestone 2.2's own scoping decision, unchanged by this
milestone — those pages have genuinely different chrome by design, and
unifying them would be a real redesign this milestone's spec explicitly
says not to do.

**Part 2 (Client-Side Navigation).** Preserving state and avoiding a
reload/flash was already true for the Admin Console (Milestone 2.2); now
also true for Vault ↔ Search. Three concrete gaps closed:
- **Refresh/deep links** — Vault and Search's `path` values (`/vault`,
  `/search`) are short lookup keys, not real servable locations (no
  rewrite rules exist — see `admin/README.md`). A new `historyPath` field
  (`config/routes.config.js`) is what actually gets written to the
  address bar for these two, so refresh/bookmark/direct-URL resolve
  correctly instead of 404ing.
- **Scroll position** — the router now remembers, in memory, where each
  route was scrolled to and restores it on Back/Forward; a fresh forward
  navigation still starts at the top, same as a real page load would.
- **A visible loading indicator during the transition itself** — see
  Part 6 below.

Back/Forward/Refresh continued working by default for every route not
using client-side navigation, same as Milestone 2.2 found; nothing
special was needed there.

**Part 3 (Shared Application State).** New:
`services/navigationState.service.js` — session-scoped (sessionStorage,
not localStorage: this is "remember what I was doing this visit," not a
permanent preference) filter memory and a "recently opened route" record.
"Current user" already had a home (`services/auth.service.js`) and isn't
duplicated here. Relatedly, `layouts/AdminLayout.js`'s user lookup is now
cached per document (a plain module variable, naturally cleared by any
real page load) so a future real-auth build won't re-fetch the session on
every in-console navigation — currently inert, since the dev bypass below
never calls it and Supabase is unconfigured either way, but ready for the
day both of those change.

**Part 4 (Intelligent Routing).** Unchanged — every route's purpose and
its guard (`services/permissions.service.js#canAccessRoute()`) are the
same as Milestone 2.2. One real fix here: building end-to-end tests for
this milestone surfaced that the router's own auth guard had no knowledge
of `AdminLayout.js`'s temporary dev-only auth bypass — meaning, with
Supabase left unconfigured exactly as this project ships, the very first
Sidebar click to a *different* admin section would silently fail that
guard and go nowhere, even though the page already on screen only
rendered because `AdminLayout.js`'s own copy of that bypass let it. Fixed
by extracting the flag to one shared module,
`services/core/devAuthBypass.js`, that both files import — a single
source of truth instead of two independently-maintained copies that
briefly disagreed. Never unexpectedly redirects to the dashboard; this
fix makes that guarantee actually hold for cross-section admin navigation
in the environment this project ships in.

**Part 5 (Dynamic Content Loading).** The content region is what
`_render()` has always swapped (Milestone 2.2); this milestone adds a
short, subtle fade-in on the freshly-mounted container
(`.route-content-enter`, `styles/base.css`) so a swap settles into place
rather than popping in abruptly — automatically disabled under
`prefers-reduced-motion` by the site-wide rule already in that file.

**Part 6 (Loading Experience).** A slim progress bar
(`components/common/AppShellChrome.js`) sweeps across the top of the
viewport for the duration of a client-side transition — covering exactly
the window where a slow dynamic import or an old page's unmount could
otherwise leave a blank gap before the next page's own content (including
Vault/Search's existing skeleton cards) appears. Checked whether any
admin page's own internal data fetch needed a *second*, per-page loading
placeholder: `resourceManager.service.js` (the Admin Resources hub) has
no simulated latency at all (unlike `resourceLibrary.service.js`'s 450ms,
already covered by Vault/Search's existing skeleton cards), and the other
five admin pages build their content from already-in-memory placeholder
arrays — no page has an observable gap the shared progress bar doesn't
already cover, so no per-page skeleton work was added.

**Part 7 (Navigation Memory).** Current filters/search/sort and current
semester restore from `services/navigationState.service.js` when a user
returns to Vault or Search with no explicit deep-link query param — a
deep link (e.g. a homepage semester card's `?semester=3`) always wins
outright rather than blending with leftover session filters, per Part 4's
"respect user intent." Scroll position is covered under Part 2 above.

**Part 8 (Browser Behavior).** Refresh, bookmark, direct URL, Back,
Forward — verified for both the pre-existing Admin Console pair and the
new Vault/Search pair; see `historyPath` under Part 2. Nested navigation
was already correct (Milestone 2.1/2.2).

**Part 9 (Performance).** A same-route link click (or a stray re-render
via `navigate()`) is now a no-op instead of an unmount/remount — checked
by route id, correct for every `data-router-link` in the app today (none
carry a query string). No duplicate listeners or API calls were
introduced: `router.init()` continues to be called once per page exactly
as in Milestone 2.2, and the new per-document user-fetch cache (Part 3)
is additive, not a new call site.

**Part 10 (Code Quality).** The dev-auth-bypass consolidation (Part 4) is
this milestone's own example of avoiding duplicated logic — one flag, two
importers, instead of two independently-edited copies. No new page,
layout, or routing mechanism was duplicated elsewhere.

**Part 11 (Prepare for Authentication).** `services/router.service.js`'s
guard already delegated to `canAccessRoute()` (Milestone 2.2); unchanged.
`services/core/devAuthBypass.js` isolates every dev-only shortcut behind
one flag and one `TODO(auth)` — deleting that single file (and its two
`if (DEV_BYPASS_AUTH)` branches) is the entire migration to real
Guest/Student/Admin auth once a login screen exists.

**Part 12 (Preserve Existing Features).** Verified directly rather than
re-narrated here — see the sweeps below.

**Part 13 (User Experience).** Addressed by Parts 1–7 together: a
persistent shell, no full-reload flash, a visible progress indicator
instead of a blank gap, and state that survives a round trip. Deliberately
not chasing Notion/Discord/GitHub/Linear's specific visual design, per the
spec's own "without copying their design" — only the smoothness.

**Routes changed:** none added or removed. `VAULT`/`SEARCH` gained
`rootId: 'library-app'` (previously two separate ids) and a new
`historyPath` field — see Part 2.

**New files:** `services/navigationState.service.js`,
`services/core/devAuthBypass.js`, `components/common/AppShellChrome.js`.

**Verification performed:** a real (jsdom-based) test harness exercising
actual client-side navigation, scroll restoration, the already-there
guard, cross-section admin navigation post-fix, and filter-state
persistence end-to-end through real page mounts — not just read by eye.
Separately: every `.js` file in the project passes a syntax check, every
`.css` file parses cleanly, and all 56 internal `href`/`src` references
across all 10 HTML files resolve to a real file on disk.

## Milestone 3.2 — Supabase Auth Integration

Despite the "3.2" label (this milestone's own brief numbered it that
way), this landed after everything above and in `database/README.md`
up through 3.5.1 — the codebase already had a real Supabase Auth
foundation, a full role/permission system, and an Admin Console; what
it didn't have was a way for anyone to actually sign in. This
milestone closed that gap without redesigning anything already built.

**What was genuinely missing, and got added:**
- `signUp()` and `resendConfirmationEmail()` — the two auth operations
  that didn't exist yet in `services/auth.service.js`.
- Four real pages: `/login`, `/signup`, `/forgot-password`,
  `/reset-password` — see `pages/auth/README.md` for the full
  breakdown, including why their HTML shells live at the project root
  rather than nested under `pages/`.
- The `profiles` database table, and the trigger system that keeps
  `profiles.role` (admin-editable) and `auth.users.raw_app_meta_data`
  (the trusted, JWT-embedded value every RLS policy and
  `permissions.service.js#getUserRole()` actually reads) in sync — see
  `database/README.md`'s "Profiles & Role Synchronization" section.
  `services/user.service.js`'s header comment had documented this need
  since it was written; this milestone is what implements it.
- `services/core/devAuthBypass.js` — deleted, per its own header's
  `TODO(auth)`. `layouts/AdminLayout.js` and `services/router.service.js`
  now run their real guards unconditionally; a signed-out visit to
  `/admin/*` redirects to `/login?redirect=<path>` (a signed-in visit
  with the wrong role redirects home instead — a login form would be
  confusing for someone already authenticated).
- A real environment-variable path for Supabase credentials
  (`npm run generate:env`, see "Run locally" above) that respects this
  project's no-build-step architecture — a dynamic-import fallback in
  `config/supabase.config.js`, not a bundler.

**Two small pre-existing gaps, unrelated to this milestone's own
scope, found and fixed while verifying it against a real local
Postgres:** `is_admin()` — depended on by every RLS policy in this
project, including this milestone's new ones — had only ever been
written as a comment in `003_academic_structure.sql`, never actually
executed by any committed migration; and that file's `CREATE POLICY`
statements were missing the `DROP POLICY IF EXISTS` guards `006`
already used, so re-running it (which this README has always claimed
is safe) actually errored. Both fixed at the source; see
`database/README.md` for the full explanation.

**Explicit product decisions this milestone preserved, not
oversights:** Vault and Search remain publicly browsable — that was
already a deliberate, multi-milestone design choice (see 2.1/2.2
above), and this milestone's own brief confirmed it should stay that
way. No route's `requiresAuth` changed except the four new ones
(all `false` — anyone can reach the sign-in/sign-up forms themselves).

**Testing performed:** every `.js` file in the project — not just the
ones touched — passes `node --check`; every new/modified file's full
import graph was resolved in real Node.js (catches bad relative
paths a syntax check alone would miss); migrations 003–005 and the
new 007 were run, in strict numeric order, against a real local
PostgreSQL 16 from an empty database, twice each, with zero errors
both times; an 8-case functional test suite
(`scripts/test/01_functional_tests.sql`) exercised signup
provisioning, a blocked self-promotion attempt, RLS row-visibility for
both a student and an admin, a legitimate admin-made role change
(confirmed synced to the JWT claim), the role `CHECK` constraint, and
a rejected anonymous insert — all passed. What could **not** be
tested without a real Supabase project and a browser: an actual
email round-trip, a live click-through of the rendered forms, or
migration 006 (needs Supabase's own built-in `storage` schema, which
a local stub can't faithfully replicate — unrelated to this
milestone's changes).

```
che-vault/
├── index.html                       ← Sign in link wired (3.2); session-aware nav script added
├── login/                           ← NEW (3.2): /login static shell
├── signup/                          ← NEW (3.2): /signup static shell
├── forgot-password/                 ← NEW (3.2): /forgot-password static shell
├── reset-password/                  ← NEW (3.2): /reset-password static shell
├── scripts/                         ← NEW (3.2): generate-supabase-local-config.mjs + dev-only DB test scripts
├── config/
│   ├── app.config.js
│   ├── routes.config.js             ← LOGIN/SIGNUP/FORGOT_PASSWORD/RESET_PASSWORD added (3.2)
│   ├── roles.config.js
│   ├── supabase.config.js          ← AUTH_REDIRECT_URLS added; resolveSupabaseCredentials() added (3.2)
│   ├── supabase.config.local.js    ← gitignored, generated by `npm run generate:env` (3.2) — not committed
│   ├── storage.config.js           ← NEW (3.4B): academic resources bucket, allow-list, limits
│   └── index.js
├── services/
│   ├── core/
│   │   ├── apiClient.js
│   │   ├── supabaseClient.js       ← flowType: 'pkce' added; now resolves credentials async (3.2)
│   │   ├── authErrors.js           ← NEW: error code map & getAuthErrorMessage
│   │   ├── fileValidation.js       ← NEW (3.4B): centralised file validation
│   │   └── storagePaths.js         ← NEW (3.4B): pure storage path builder/parser
│   │   (devAuthBypass.js REMOVED (3.2) — real auth now backs every guard it used to short-circuit)
│   ├── auth.service.js             ← signUp(), resendConfirmationEmail() added (3.2)
│   ├── permissions.service.js
│   ├── resource.service.js
│   ├── router.service.js           ← dev-bypass branch removed; blocked nav now toasts + redirects (3.2)
│   ├── search.service.js
│   ├── stats.service.js
│   ├── storage.service.js          ← REWRITTEN (3.4B): see services/STORAGE_ARCHITECTURE.md
│   ├── user.service.js
│   ├── vault.service.js
│   ├── STORAGE_ARCHITECTURE.md     ← NEW (3.4B)
│   └── index.js                    ← updated exports
├── database/
│   ├── README.md                    ← Profiles & Role Sync section added; is_admin() fix documented (3.2)
│   └── migrations/
│       ├── 003_academic_structure.sql    ← is_admin() materialized for real; policies made idempotent (3.2)
│       ├── 004_subjects_refinement.sql
│       ├── 005_resource_architecture.sql
│       ├── 006_storage_architecture.sql  ← NEW (3.4B): storage bucket + RLS
│       └── 007_profiles_and_role_sync.sql ← NEW (3.2): profiles table + signup/role-sync triggers
├── pages/
│   ├── admin/                       ← NEW (3.5.1): /admin/* sub-page controllers
│   ├── admin-dashboard/
│   ├── auth/                        ← NEW (3.2): Login/Signup/ForgotPassword/ResetPassword controllers
│   ├── common/
│   ├── home/
│   ├── search/
│   └── vault/
├── layouts/                         ← NEW (3.5.1): AdminLayout.js (sidebar+topbar+guard)
│                                        (3.2): guard is now real — dev bypass removed
├── admin/                           ← NEW (3.5.1): routable /admin/* static shells
├── components/
│   ├── common/
│   │   └── AuthForm.js              ← NEW (3.2): shared field/banner/button pieces for the 4 auth pages
│   └── dashboard/                   ← NEW (3.5.1): Sidebar, Topbar, StatCard, PlaceholderPanel
├── styles/
│   └── pages/
│       ├── admin.css                ← NEW (3.5.1): Admin Console shared styles
│       └── auth.css                 ← NEW (3.2): shared styles for the 4 auth pages
├── assets/
└── utils/
```

## Run locally

```bash
cp .env.example .env    # once — then fill in your Supabase project values
npm run generate:env    # writes config/supabase.config.local.js (gitignored)

npm start
# serves on http://localhost:5500 via `serve` — generate:env re-runs
# automatically first (see package.json's "prestart")

npm run start:python
# serves on http://localhost:5500 via Python
```

Skipping the first two steps is fine — the app runs with Supabase features disabled until it's configured either this way or via Option A (config/supabase.config.js's own header comment).

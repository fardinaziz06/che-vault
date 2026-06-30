# ChE Vault

Student academic resource platform for Chemical Engineering, RUET.

**Milestone 3.3.0 — Supabase Authentication Foundation**

This milestone implements the complete authentication foundation using Supabase Authentication. No UI pages were built; the homepage, animations, styling, routing structure, and existing page controllers were not modified.

The project is now ready for future login screens and protected routes.

> **Note:** this file's headline above was not updated by the milestones that followed (consistent with how that earlier milestone left this file alone). Their work is documented in full where it lives:
> - Milestone 3.4A — Resource Database Architecture → `database/README.md`
> - Milestone 3.4B — Storage Architecture for Academic Resources → `services/STORAGE_ARCHITECTURE.md` and `database/README.md`
> - Phase 3.5.1 — Vault Console Layout (Admin Dashboard shell) → `admin/README.md`, `pages/admin/README.md`, `layouts/README.md`, `components/dashboard/README.md`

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
| Home | `/` | Implemented |
| Vault | `/vault` | Planned |
| Search | `/search` | Planned |
| Admin Dashboard | `/admin` | Implemented (layout only — Phase 3.5.1), auth-gated for Admin / Super Admin |
| Academic Structure | `/admin/academic` | Implemented (layout only — Phase 3.5.1), auth-gated |
| Resource Manager | `/admin/resources` | Implemented (layout only — Phase 3.5.1), auth-gated |
| Archive Manager | `/admin/archive` | Implemented (layout only — Phase 3.5.1), auth-gated |
| User Management | `/admin/users` | Implemented (layout only — Phase 3.5.1), auth-gated |
| Settings | `/admin/settings` | Implemented (layout only — Phase 3.5.1), auth-gated |

"Layout only" = sidebar, topbar, route guard, and a "Coming Soon" placeholder.
No CRUD, uploads, or database queries yet — see `admin/README.md`.

## Architecture

```
che-vault/
├── index.html
├── config/
│   ├── app.config.js
│   ├── routes.config.js
│   ├── roles.config.js
│   ├── supabase.config.js          ← AUTH_REDIRECT_URLS added
│   ├── storage.config.js           ← NEW (3.4B): academic resources bucket, allow-list, limits
│   └── index.js
├── services/
│   ├── core/
│   │   ├── apiClient.js
│   │   ├── supabaseClient.js       ← flowType: 'pkce' added
│   │   ├── authErrors.js           ← NEW: error code map & getAuthErrorMessage
│   │   ├── fileValidation.js       ← NEW (3.4B): centralised file validation
│   │   └── storagePaths.js         ← NEW (3.4B): pure storage path builder/parser
│   ├── auth.service.js             ← getSession(), initAuth(), signIn() improved
│   ├── permissions.service.js
│   ├── resource.service.js
│   ├── router.service.js
│   ├── search.service.js
│   ├── stats.service.js
│   ├── storage.service.js          ← REWRITTEN (3.4B): see services/STORAGE_ARCHITECTURE.md
│   ├── user.service.js
│   ├── vault.service.js
│   ├── STORAGE_ARCHITECTURE.md     ← NEW (3.4B)
│   └── index.js                    ← updated exports
├── database/
│   └── migrations/
│       ├── 003_academic_structure.sql
│       ├── 004_subjects_refinement.sql
│       ├── 005_resource_architecture.sql
│       └── 006_storage_architecture.sql  ← NEW (3.4B): storage bucket + RLS
├── pages/
│   ├── admin/                       ← NEW (3.5.1): /admin/* sub-page controllers
│   ├── admin-dashboard/
│   ├── common/
│   ├── home/
│   ├── search/
│   └── vault/
├── layouts/                         ← NEW (3.5.1): AdminLayout.js (sidebar+topbar+guard)
├── admin/                           ← NEW (3.5.1): routable /admin/* static shells
├── components/
│   └── dashboard/                   ← NEW (3.5.1): Sidebar, Topbar, StatCard, PlaceholderPanel
├── styles/
│   └── pages/
│       └── admin.css                ← NEW (3.5.1): Admin Console shared styles
├── assets/
└── utils/
```

## Run locally

```bash
npm start
# serves on http://localhost:5500 via `serve`

npm run start:python
# serves on http://localhost:5500 via Python
```

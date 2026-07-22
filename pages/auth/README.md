# pages/auth/

Controllers for the four Supabase Auth pages added in Milestone 3.2
(Supabase Auth Integration): **Sign In**, **Sign Up**, **Forgot
Password**, and **Reset Password**. This file explains how they're
structured and why; `database/README.md`'s "Profiles & Role
Synchronization" section covers the database half.

## The four pages

| Route | Controller | HTML shell | Purpose |
|---|---|---|---|
| `/login` | `LoginPage.js` | `/login/index.html` | Sign in. Handles `?redirect=` (where to go after success — set by `layouts/AdminLayout.js` / `services/router.service.js` when an unauthenticated visit gets bounced here) and `?confirmed=true` (shows a success banner after a signup email confirmation). |
| `/signup` | `SignupPage.js` | `/signup/index.html` | Create an account. Shows a "check your email" state instead of erroring when the project has email confirmations on (the default/recommended setting) and `signUp()` comes back with no session yet. |
| `/forgot-password` | `ForgotPasswordPage.js` | `/forgot-password/index.html` | Request a reset link. Always shows the same "if an account exists…" message regardless of whether it does, matching `resetPasswordForEmail()`'s own privacy-conscious design — this form can't be used to enumerate registered emails. |
| `/reset-password` | `ResetPasswordPage.js` | `/reset-password/index.html` | Where the emailed link actually lands. Waits for Supabase's `PASSWORD_RECOVERY` auth event (with a 5s fallback to an "invalid or expired" state) before showing the new-password form — see the file's own header comment for why an immediate `getSession()` check isn't safe here. |

## Why the HTML shells live at the project root, not under `pages/auth/`

Every other multi-file page pairs a `pages/<name>/` folder holding
**both** the HTML shell and the controller (`pages/vault/index.html` +
`pages/vault/VaultPage.js`). The four auth pages split that pairing —
shells at the project root (`login/index.html`, `signup/index.html`,
…), controllers flat inside `pages/auth/` — deliberately mirroring how
the Admin Console already does exactly this (`admin/settings/index.html`
vs. `pages/admin/AdminSettingsPage.js`), for the same reason: this
project has no server-side rewrites (see the project README's "no
build step" note), so a URL only resolves if a real file sits at that
exact path. `/login` needs to serve `login/index.html` directly, the
same way `/admin/settings` needs `admin/settings/index.html`.

`/reset-password` specifically **cannot** use the shorter
`historyPath`-indirection trick `VAULT`/`SEARCH` use (a short `path`
that's actually served from a nested `pages/…` folder) — the password
reset email links to it directly, with no prior page in the app for a
client-side router to have been running on. It has to be a real,
directly-servable path from the very first request, so this
milestone applied the Admin Console's "path is real" pattern to all
four pages for consistency, not just the one that strictly requires
it.

## Shared pieces

All four pages are built from `components/common/AuthForm.js` — a
centered card, labeled fields with an error line each, a persistent
inline banner (for errors/success that need to stay on screen, as
opposed to `components/common/AppShellChrome.js`'s toasts, which are
still used for transient confirmations elsewhere in the app), and a
loading-aware submit button. Styled in `styles/pages/auth.css`. Both
follow the same conventions as every other `components/` and
`styles/pages/` file — see `components/README.md` and
`styles/README.md`.

They share `rootId: 'auth-app'` in `config/routes.config.js`, so
`services/router.service.js` can swap between them client-side (e.g.
Login's "Don't have an account?" link) the same way `VAULT`/`SEARCH`
already do for their pair — no page reload, same fade transition.

## Where authentication is actually required

Per this milestone's brief: **browsing stays public.** The Homepage,
Vault, and Search were an intentional product decision to keep open,
and this milestone does not change any existing route's
`requiresAuth` flag — `config/routes.config.js`'s history log has the
full note. Authentication is required only for what these four pages
exist to gate:

- User accounts and personal profiles
- Uploading resources (once that feature exists — not part of this
  milestone)
- The Admin Console (`/admin/*` — already `requiresAuth: true`,
  `minRole: ROLES.ADMIN`; this milestone only replaced the guard's
  backing logic, not its routes — see `layouts/AdminLayout.js` and
  `services/router.service.js`)
- Future member-only features

## What was and wasn't tested

No live Supabase project was available while building this — see the
Milestone 3.2 completion report for the full breakdown. What *was*
verified: every file's syntax (`node --check`); the database layer
against a real local PostgreSQL with a full functional test suite
(`scripts/test/`); the route manifest resolving all four paths
correctly, including with query strings attached. What could **not**
be verified without real credentials and a browser: an actual email
round-trip (confirmation / reset links), the live `PASSWORD_RECOVERY`
event firing from a real link click, and manual click-through of the
rendered forms.

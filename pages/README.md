# pages/

Route-level page controllers and page-owned HTML shells. Static entry points remain in the project locations required by the no-build-step server; controller modules live here. `config/routes.config.js` is the source of truth for route metadata.

## Current structure

```text
pages/
├── common/                  Shared page infrastructure and profile-request flow
├── home/                    Documentation for the root homepage
├── about/                   Static About page
├── account/                 Signed-in My Account page
├── vault/                   Student-facing Resource Vault
├── search/                  Resource search page
├── students/                Public Student Directory
├── teachers/                Public Teacher Directory
├── alumni/                  Public Alumni Directory
├── gallery/                 Public Department Gallery
├── auth/                    Login/Signup/Forgot/Reset controllers
├── admin-dashboard/         Management Center dashboard controller
└── admin/                   Admin section controllers
```

The top-level static shells served directly by the no-rewrite development server are:

```text
/index.html
/login/index.html
/signup/index.html
/forgot-password/index.html
/reset-password/index.html
/admin/.../index.html
```

The nested `pages/*/index.html` pages are reached through their corresponding `historyPath` entries where required.

## Current public pages

| Route | Controller | Status |
|---|---|---|
| `/` | static `index.html` | Implemented |
| `/about` | static page | Implemented |
| `/vault` | `pages/vault/VaultPage.js` | Implemented |
| `/search` | `pages/search/SearchPage.js` | Implemented |
| `/students` | `pages/students/StudentsPage.js` | Implemented |
| `/teachers` | `pages/teachers/TeachersPage.js` | Implemented |
| `/alumni` | `pages/alumni/AlumniPage.js` | Implemented |
| `/gallery` | `pages/gallery/GalleryPage.js` | Implemented |
| `/account` | `pages/account/AccountPage.js` | Implemented; auth required |
```

## Admin page controllers

The Admin Console uses `layouts/AdminLayout.js` for the shared shell and route protection. Current controllers are documented in `pages/admin/README.md`.

## Development convention

1. Keep each route's static entry point at a server-resolvable location.
2. Keep data access in `services/*.service.js`; page controllers orchestrate fetching and rendering.
3. Reuse `BasePage`, common components, design tokens, and existing navigation patterns.
4. Add/update the matching route entry in `config/routes.config.js`.
5. Add a page stylesheet under `styles/pages/` only when the page needs styles beyond the shared layer.

## Current navigation notes — 2026-10-05

Vault and Admin Resource Manager browsing use **Back to Resources** plus hierarchy-aware **Previous Page**. The Admin Resource Manager explicitly renders Academic Year → Semester before folders/resources. The Management Center provides Home and Back to Vault through the sidebar utility area; no floating Home overlay is used.

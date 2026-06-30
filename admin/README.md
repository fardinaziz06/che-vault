# admin/

Routable static entry points for the Admin Console, added in
**Phase 3.5.1 — Vault Console Layout**.

```text
admin/
|-- index.html              /admin            (Dashboard home)
|-- academic/index.html     /admin/academic    (Academic Structure)
|-- resources/index.html    /admin/resources   (Resource Manager)
|-- archive/index.html      /admin/archive     (Archive Manager)
|-- users/index.html        /admin/users       (User Management)
`-- settings/index.html     /admin/settings    (Settings)
```

## Why these live here and not under pages/

This project's two dev-server scripts (`npm start` → `npx serve .`,
`npm run start:python` → `python3 -m http.server`) serve plain static
files with no rewrite rules. Requesting `/admin/academic` resolves by
matching the URL path to a file system path one-for-one — exactly the
same way `/` already resolves to the real, root-level `index.html`
(see `pages/home/README.md`, which documents that same pattern for
Home). So each route's real, servable file lives at the path that
matches its URL exactly, which means typing a URL, refreshing, or
bookmarking any `/admin/*` page works immediately with either dev
script — no SPA fallback / `serve.json` rewrites / framework router
required.

Each shell here is intentionally thin: it links the shared
stylesheets (`styles/tokens.css`, `reset.css`, `base.css`,
`styles/pages/admin.css`) and a single `<script type="module">` that
imports the real controller and calls `mount()` — the controller is
where the actual logic lives:

- `admin/index.html` → `pages/admin-dashboard/AdminDashboardPage.js`
- everything else → the matching file in `pages/admin/`

Every page mounts `layouts/AdminLayout.js` (sidebar + topbar + route
guard) and is gated by the existing role/permission system — see
`services/permissions.service.js#canAccessRoute`. Signed-out visitors
and students are redirected to `/` before any admin markup renders.

No CRUD, uploads, database queries, charts, search, filters, forms,
or management functionality is built here yet — only the console
layout, navigation, and "Coming Soon" placeholders. That work belongs
to later milestones.

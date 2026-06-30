# pages/admin/

Controllers for the five Admin Console sections added in **Phase 3.5.1
— Vault Console Layout**. The Dashboard home itself stays at
`pages/admin-dashboard/AdminDashboardPage.js` (its existing, pre-built
location from the authentication milestone — not moved here).

```text
pages/admin/
|-- AdminPlaceholderPage.js   Shared "Page Title" + "Coming Soon" controller
|-- AdminAcademicPage.js      /admin/academic
|-- AdminResourcesPage.js     /admin/resources
|-- AdminArchivePage.js       /admin/archive
|-- AdminUsersPage.js         /admin/users
`-- AdminSettingsPage.js      /admin/settings
```

Each of the five route files is a thin subclass of
`AdminPlaceholderPage` (title + route + sidebar id only) so every
route still gets its own clearly-named module for
`config/routes.config.js#module` to point at, without repeating the
same render/guard logic five times.

## Why the routable `index.html` shells aren't in here

Following `pages/README.md`'s "one folder per route" convention to
the letter would put `index.html` next to each controller above
(`pages/admin/academic/index.html`, etc). They're not, because this
project's dev servers (`npx serve .`, `python3 -m http.server`) have
no rewrite rules — a request for `/admin/academic` is resolved by
matching the URL path to a file system path one-for-one, the same way
`/` already resolves to the real, root-level `index.html` (see
`pages/home/README.md`). So the actual `index.html` for each of these
routes lives at the matching top-level path instead — `admin/academic/
index.html`, etc. — and imports its controller from here. See
`admin/README.md` for the full explanation.

No CRUD, uploads, database queries, charts, search, filters, forms,
or management functionality is built in any of these pages yet —
that's intentionally left to later milestones.

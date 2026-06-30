# pages/

One folder per route, named to match `config/routes.config.js`.

```text
pages/
|-- common/                  Shared page infrastructure (BasePage.js)
|-- home/                    Implemented homepage notes
|-- vault/
|   `-- VaultPage.js         Controller stub; no UI yet
|-- search/
|   `-- SearchPage.js        Controller stub; no UI yet
`-- admin-dashboard/
    `-- AdminDashboardPage.js  Auth-gated controller stub; no UI yet
```

## Convention for future pages

1. Add `pages/<name>/index.html`, a thin shell that links the shared stylesheets.
2. Flesh out `pages/<name>/<Name>Page.js`, extending `pages/common/BasePage.js`.
3. Fetch data through the relevant `services/*.service.js` module, never directly from Supabase.
4. Flip that route's `status` from `'planned'` to `'implemented'` in `config/routes.config.js`.
5. Add `styles/pages/<name>.css` only if page-specific styles are needed.

## Current scope

This milestone keeps the project focused on the student academic resource platform. Official department-website placeholders such as Faculty, About, and Announcements are intentionally not part of the route tree.

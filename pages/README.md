# pages/

One folder per route, named to match `config/routes.config.js`.

```text
pages/
|-- common/                  Shared page infrastructure (BasePage.js)
|-- home/                    Implemented homepage notes
|-- about/                   Static "About ChE Vault" page (Milestone 2.2) — module: null, no controller
|-- vault/
|   `-- VaultPage.js         Controller stub; no UI yet
|-- search/
|   |-- index.html           Bootstrap shell (Phase 4.3 Integration Fix)
|   `-- SearchPage.js        Controller stub; no UI yet
`-- admin-dashboard/
    `-- AdminDashboardPage.js  Auth-gated controller stub; no UI yet
```

Note: the "Controller stub; no UI yet" lines above predate the milestones that built Vault, Search, and the Admin Console out — see `config/routes.config.js`'s own `status` field per route for what's actually implemented today rather than hand-updating this diagram in parallel.

## Convention for future pages

1. Add `pages/<name>/index.html`, a thin shell that links the shared stylesheets.
2. Flesh out `pages/<name>/<Name>Page.js`, extending `pages/common/BasePage.js`.
3. Fetch data through the relevant `services/*.service.js` module, never directly from Supabase.
4. Flip that route's `status` from `'planned'` to `'implemented'` in `config/routes.config.js`.
5. Add `styles/pages/<name>.css` only if page-specific styles are needed.

## Current scope

This milestone keeps the project focused on the student academic resource platform. Official department-website placeholders such as Faculty and Announcements are intentionally not part of the route tree.

**Update — Milestone 2.2:** About is no longer in that excluded list. The Milestone 2.2 spec explicitly calls for a real "About ChE Vault" destination (the homepage's top-nav About link was scrolling to the #stats section by mistake), so `pages/about/` now exists — a small, fully static page (`module: null` in config/routes.config.js, same as Home), no controller needed. Faculty and Announcements remain out of scope; nothing about that changed.

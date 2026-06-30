# components/dashboard/

UI building blocks for the Admin Console, added in **Phase 3.5.1 —
Vault Console Layout**. These follow the convention already documented
in `components/README.md` (factory functions returning an
`HTMLElement`, content-agnostic, no `services/*.service.js` imports).

| File | Renders | Used by |
|---|---|---|
| `Sidebar.js` | Left navigation (`<aside>`), highlights the active section | `layouts/AdminLayout.js` |
| `Topbar.js` | Top bar: brand, sidebar toggle, user name, role badge, profile dropdown, logout button | `layouts/AdminLayout.js` |
| `StatCard.js` | A single placeholder statistic card + `createStatGrid()` helper | `pages/admin-dashboard/AdminDashboardPage.js` |
| `PlaceholderPanel.js` | The "Page Title" + "Coming Soon" panel | `pages/admin/AdminPlaceholderPage.js` |

None of these fetch data. `Topbar.js` and `Sidebar.js` accept already-known
values (display name, role, active route id) via props; `layouts/AdminLayout.js`
is the only new module in this phase allowed to call into the service layer
(`getCurrentUser`, `permissions.canAccessRoute`, `signOut`), exactly like a
page controller would.

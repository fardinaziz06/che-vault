# layouts/

Reusable page-chrome wrappers shared across many pages — distinct from
`components/`, which holds smaller, single-purpose presentational
pieces. Added in **Phase 3.5.1 — Vault Console Layout**.

| File | Purpose |
|---|---|
| `AdminLayout.js` | Sidebar + Topbar + content-area shell for every `/admin/*` page. Also owns the route guard (`getCurrentUser()` + `permissions.canAccessRoute()`) so each admin page doesn't repeat it. See the file's own header comment for details. |

## Convention

A layout default-exports a `create<Name>Layout(props)` async factory
that returns `{ el, contentEl, destroy }` (or `null` if it redirected
away, as `AdminLayout` does for an unauthorized visitor):

```js
const layout = await createAdminLayout({ route, activeRouteId });
if (!layout) return; // already redirected
container.appendChild(layout.el);
layout.contentEl.appendChild(/* page-specific content */);
// later, in the page controller's unmount():
layout.destroy();
```


### Sidebar utility navigation — 2026-10-05

`AdminLayout` composes the shared sidebar, whose utility area contains **Home** and **Back to Vault**. These links are part of the existing Admin shell rather than a page-specific overlay, so all `/admin/*` routes share the same behavior.

# styles/

Shared and page-specific styles for routed pages. The homepage keeps its own embedded styles in `index.html`; routed pages use the shared stylesheet stack below.

```text
styles/
├── tokens.css     Design tokens / CSS variables
├── reset.css      Generic reset
├── base.css       Body, typography, shared app chrome and accessibility defaults
└── pages/         Page-specific stylesheets
```

## Current page styles

`styles/pages/` currently contains styles for About, Account, Auth, Admin, Alumni, Gallery, Students, Teachers, and Vault.

Use the common order:

```html
<link rel="stylesheet" href="/styles/tokens.css">
<link rel="stylesheet" href="/styles/reset.css">
<link rel="stylesheet" href="/styles/base.css">
<link rel="stylesheet" href="/styles/pages/vault.css">
```

`base.css` deliberately does not `@import` the other global files; link them directly in the page head.

## Current navigation styling — 2026-10-05

Vault/Admin resource pages use the shared `.resources-back-link` family for button-style navigation and a compact icon-only Previous Page control. `styles/pages/admin.css` owns the shared `.admin-sidebar-back` styling used by the Management Center Home and Back to Vault utilities.

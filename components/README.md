# components/

Reusable, content-agnostic UI building blocks shared across pages.

No components are built yet in the current foundation milestone. This README
documents the intended structure so future phases can drop files in
without inventing a new convention each time.

## Planned structure

```
components/
├── common/      Generic atoms: Button, Modal, Loader, EmptyState, Pagination
└── layout/      Page scaffolding: Navbar, Footer, PageHeader
```

## Convention (for when components are built)

- One ES6 module per component, default-exporting either a factory
  function that returns a `HTMLElement`, or a small class with a
  `render()` method — pick one pattern and stay consistent.
- Components must stay content-agnostic: they accept data via
  arguments/props and never import a `services/*.service.js` module
  directly. Pages own the data-fetching; components own presentation.
- Component-specific styles can live alongside the component file
  (e.g. `Loader.js` + `Loader.css`) or in `styles/components.css` —
  decide when the first real component is added.

A future `Navbar`, for example, should be built by mapping over
`getNavRoutes()` from `config/routes.config.js` rather than
hardcoding `<a>` links — the same way the homepage's own nav is
currently hand-written, but consistent across every other page.

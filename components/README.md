# components/

Reusable UI building blocks shared across ChE Vault pages. Page controllers/services own data access; components focus on presentation and user interaction.

## Current structure

```text
components/
├── common/       Shared app-shell, auth, avatar, empty-state, and access-gate pieces
├── dashboard/    Management Center panels, dialogs, navigation, resource/folder controls
├── vault/        Student-facing resource cards/toolbar/access controls
├── students/     Student cards, profile modals, onboarding/request flow UI
├── teachers/     Teacher cards and profile modal UI
├── alumni/       Alumni cards, profile modal, filtering toolbar
└── gallery/      Gallery cards, media grid, lightbox, memory overlay
```

## Dashboard component highlights

`components/dashboard/` contains the shared Admin shell (`Sidebar.js`, `Topbar.js`), statistics/cards, academic panels, student/teacher/alumni/gallery dialogs, resource-folder controls, and resource upload/edit UI. See `components/dashboard/README.md` for the current Admin Resource Manager details.

## Conventions

- Prefer one ES6 module per reusable component.
- Components should accept data/callbacks rather than importing service modules directly.
- Reuse shared tokens and styles instead of introducing a second visual system.
- Keep accessibility states (`aria-*`, keyboard focus, labels) alongside interaction code.
- Use shared route/navigation metadata from `config/routes.config.js` rather than duplicating route definitions.

## Navigation state — 2026-10-05

Resource browsing uses **Back to Resources** as the hub reset and **Previous Page** as one-level hierarchy navigation. The Management Center's Home and Back to Vault links are owned by the shared sidebar; no floating Home overlay is part of the current UI.

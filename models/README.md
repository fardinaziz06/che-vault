# models/

Reusable data shapes shared across services, pages, and components —
new in **Phase 4.1 (Resource Manager Foundation)**. Distinct from
`config/`, which holds static, code-owned programme metadata
(`academic.config.js`), and from `services/`, which holds the
functions that fetch/mutate data.

```text
models/
`-- resource.model.js   Resource typedef, RESOURCE_CATEGORIES, createResource()
```

## Convention

- One `*.model.js` file per domain concept.
- Export any fixed vocabulary as a frozen constants object (see
  `RESOURCE_CATEGORIES`), the same pattern `config/academic.config.js`
  already uses for `SEMESTER_TYPES`.
- Export a `create<Name>(overrides)` factory that fills in defaults,
  so services and pages build objects the same way instead of each
  hand-rolling a slightly different object literal.
- No side effects, no fetching, no `services/*.service.js` imports —
  a model only describes shape, never behaviour.

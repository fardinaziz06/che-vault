# styles/

Shared, global styles for every page **other than** the homepage,
which keeps its own embedded `<style>` block untouched.

```
styles/
├── tokens.css     CSS variables: colors, fonts (mirrors homepage palette)
├── reset.css      Generic reset
├── base.css       Body/typography defaults, built on tokens.css
└── pages/         Page-specific stylesheets go here (none yet)
```

## Usage in a future page

Link them in this order so cascade/variables resolve correctly:

```html
<link rel="stylesheet" href="/styles/tokens.css">
<link rel="stylesheet" href="/styles/reset.css">
<link rel="stylesheet" href="/styles/base.css">
<link rel="stylesheet" href="/styles/pages/vault.css"> <!-- once it exists -->
```

## Why not `@import`?

`base.css` doesn't `@import` `tokens.css`/`reset.css` itself, to
avoid extra blocking network round-trips. Link all three directly in
`<head>` instead.

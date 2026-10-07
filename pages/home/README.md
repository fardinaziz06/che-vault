# pages/home

Home is implemented already — it's the existing, complete homepage
at the project root: **`/index.html`**.

It is intentionally:
- **untouched** in this milestone
- **not** refactored into a `HomePage.js` controller, since it's a
  fully static page with its own embedded `<style>`/`<script>`

If a future phase wants Home to participate in client-side routing
alongside the other pages, add a thin `HomePage.js` controller here
that simply defers to the existing markup — without altering the
content, styles, or scripts already inside `index.html`.

See `config/routes.config.js` → `ROUTES.HOME` for its route entry
(`module: null`, `status: 'implemented'`).

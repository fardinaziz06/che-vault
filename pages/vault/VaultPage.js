/**
 * pages/vault/VaultPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the Vault page (semesters → courses → resources).
 *
 * Out of scope for this phase: no UI is built here yet. This stub
 * exists purely so the route in config/routes.config.js has a real
 * module to point at once a future phase implements it.
 *
 * Future implementation sketch:
 *   - mount(): fetch data via services/vault.service.js
 *     (getSemesters / getCoursesBySemester / getResourcesByCourse)
 *     and render it into `container` using components from
 *     the components/ folder.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';

export class VaultPage extends BasePage {
  constructor() {
    super({ title: 'Vault' });
  }

  async mount(container) {
    // TODO: implement in a future phase.
    // 1. const semesters = await getSemesters();
    // 2. Render a semester grid/list into `container`.
    // 3. Wire up drill-down into courses → resources.
  }
}

export default VaultPage;

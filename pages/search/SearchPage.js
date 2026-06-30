/**
 * pages/search/SearchPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the Search page. No UI yet — see pages/vault/VaultPage.js
 * header comment for the pattern this follows.
 *
 * Future implementation sketch:
 *   - mount(): render a search input + results area, debounce input
 *     (utils/dom.js -> debounce) and call services/search.service.js#search().
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';

export class SearchPage extends BasePage {
  constructor() {
    super({ title: 'Search' });
  }

  async mount(container) {
    // TODO: implement in a future phase.
  }
}

export default SearchPage;

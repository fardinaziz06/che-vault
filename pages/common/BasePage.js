/**
 * pages/common/BasePage.js
 * ─────────────────────────────────────────────────────────────────
 * Shared lifecycle contract for every page controller. Keeping this
 * here means the router (services/router.service.js) and every
 * future page module agree on the same shape:
 *
 *   const page = new SomePage();
 *   await page.mount(containerEl);   // build & insert UI
 *   page.unmount(containerEl);       // tear down listeners/state
 *
 * This is structure only — it renders nothing. Each concrete page
 * (VaultPage, SearchPage, ...) fills in `mount()` when its UI is
 * actually built in a future phase.
 * ─────────────────────────────────────────────────────────────────
 */

export class BasePage {
  constructor({ title = '' } = {}) {
    this.title = title;
  }

  /** @param {HTMLElement} container */
  // eslint-disable-next-line no-unused-vars
  async mount(container) {
    throw new Error(`${this.constructor.name}.mount() is not implemented yet.`);
  }

  /** @param {HTMLElement} container */
  // eslint-disable-next-line no-unused-vars
  unmount(container) {
    // Default no-op. Override to remove listeners/timers a page set up.
  }
}

export default BasePage;

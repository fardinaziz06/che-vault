/**
 * pages/admin/AdminSettingsPage.js
 * Controller for /admin/settings. Layout-only — see
 * AdminPlaceholderPage.js for what this renders and why.
 */

import { AdminPlaceholderPage } from './AdminPlaceholderPage.js';
import { ROUTES } from '../../config/routes.config.js';

export class AdminSettingsPage extends AdminPlaceholderPage {
  constructor() {
    super({
      title: 'Settings',
      route: ROUTES.ADMIN_SETTINGS,
      activeRouteId: 'admin-settings',
      icon: '⚙️',
    });
  }
}

export default AdminSettingsPage;

/**
 * pages/admin/AdminResourcesPage.js
 * Controller for /admin/resources. Layout-only — see
 * AdminPlaceholderPage.js for what this renders and why.
 */

import { AdminPlaceholderPage } from './AdminPlaceholderPage.js';
import { ROUTES } from '../../config/routes.config.js';

export class AdminResourcesPage extends AdminPlaceholderPage {
  constructor() {
    super({
      title: 'Resource Manager',
      route: ROUTES.ADMIN_RESOURCES,
      activeRouteId: 'admin-resources',
      icon: '📚',
    });
  }
}

export default AdminResourcesPage;

/**
 * pages/admin/AdminArchivePage.js
 * Controller for /admin/archive. Layout-only — see
 * AdminPlaceholderPage.js for what this renders and why.
 */

import { AdminPlaceholderPage } from './AdminPlaceholderPage.js';
import { ROUTES } from '../../config/routes.config.js';

export class AdminArchivePage extends AdminPlaceholderPage {
  constructor() {
    super({
      title: 'Archive Manager',
      route: ROUTES.ADMIN_ARCHIVE,
      activeRouteId: 'admin-archive',
      icon: '🗄️',
    });
  }
}

export default AdminArchivePage;

/**
 * pages/admin/AdminUsersPage.js
 * Controller for /admin/users. Layout-only — see
 * AdminPlaceholderPage.js for what this renders and why.
 */

import { AdminPlaceholderPage } from './AdminPlaceholderPage.js';
import { ROUTES } from '../../config/routes.config.js';

export class AdminUsersPage extends AdminPlaceholderPage {
  constructor() {
    super({
      title: 'User Management',
      route: ROUTES.ADMIN_USERS,
      activeRouteId: 'admin-users',
      icon: '👥',
    });
  }
}

export default AdminUsersPage;

/**
 * config/app.config.js
 *
 * App-wide identity and generic behaviour settings only. Academic data
 * such as semesters, courses, books, and resources comes from Supabase
 * through the service layer.
 */

export const APP_CONFIG = Object.freeze({
  appName: 'ChE Vault',
  department: 'Chemical Engineering',
  institution: 'RUET',

  defaultPageSize: 20,
  maxUploadSizeMB: 25,
  allowedUploadExtensions: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'],

  featureFlags: Object.freeze({
    vault: false,
    search: false,
    adminDashboard: false,
  }),
});

export default APP_CONFIG;

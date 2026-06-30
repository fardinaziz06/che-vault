/**
 * config/index.js
 * Barrel export — lets callers write:
 *   import { APP_CONFIG, ROUTES, ROLES, ACADEMIC_STRUCTURE } from '../config/index.js';
 * instead of importing each config file individually.
 */
export * from './app.config.js';
export * from './routes.config.js';
export * from './supabase.config.js';
export * from './roles.config.js';
export * from './academic.config.js';

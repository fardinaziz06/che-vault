/**
 * utils/index.js
 * Barrel export for convenient imports:
 *   import { qs, debounce, formatRelativeTime, logger, storage } from '../utils/index.js';
 */
export * from './dom.js';
export * from './validators.js';
export * from './formatters.js';
export { logger } from './logger.js';
import * as storage from './storage.js';
export { storage };

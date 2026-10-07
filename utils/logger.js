/**
 * utils/logger.js
 * A tiny console wrapper so log call-sites don't need to know about
 * environment/prefix conventions. Swap `isProd` for a real flag from
 * config/app.config.js once an environment distinction exists.
 */

const PREFIX = '[ChE Vault]';
const isProd = false; // TODO: derive from build/environment in a future phase

function shouldLog(level) {
  if (!isProd) return true;
  return level === 'warn' || level === 'error';
}

export const logger = {
  debug: (...args) => shouldLog('debug') && console.debug(PREFIX, ...args),
  info: (...args) => shouldLog('info') && console.info(PREFIX, ...args),
  warn: (...args) => shouldLog('warn') && console.warn(PREFIX, ...args),
  error: (...args) => shouldLog('error') && console.error(PREFIX, ...args),
};

export default logger;

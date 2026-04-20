/**
 * Development utilities
 * Functions to check if the app is running in development mode
 */

/**
 * Check if the application is running in development mode.
 * Controlled by the VITE_DEBUG environment variable in .env.
 * @returns true if VITE_DEBUG=true, false otherwise
 */
export const isDevMode = (): boolean => {
  return import.meta.env.VITE_DEBUG === 'true';
};

const DEBUG_ENABLED = isDevMode();
const noop = () => {};

/**
 * Development-only console logger
 * Only logs when in development mode
 */
export const devLog = {
  log: DEBUG_ENABLED ? (...args: any[]) => console.log(...args) : noop,
  warn: DEBUG_ENABLED ? (...args: any[]) => console.warn(...args) : noop,
  error: DEBUG_ENABLED ? (...args: any[]) => console.error(...args) : noop,
  info: DEBUG_ENABLED ? (...args: any[]) => console.info(...args) : noop,
};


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

/**
 * Development-only console logger
 * Only logs when in development mode
 */
export const devLog = {
  log: (...args: any[]) => {
    if (isDevMode()) {
      console.log(...args);
    }
  },
  warn: (...args: any[]) => {
    if (isDevMode()) {
      console.warn(...args);
    }
  },
  error: (...args: any[]) => {
    if (isDevMode()) {
      console.error(...args);
    }
  },
  info: (...args: any[]) => {
    if (isDevMode()) {
      console.info(...args);
    }
  },
};


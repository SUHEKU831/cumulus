'use strict';

/**
 * Minimal stand-in for @cumulus/logger.
 */
module.exports = class Logger {
  constructor() {}

  error(...args) {
    console.log('[s3credentials:error]', ...args);
  }
};

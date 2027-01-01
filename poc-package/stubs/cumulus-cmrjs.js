'use strict';

/**
 * Minimal stand-in for @cumulus/cmrjs.
 * Only reached when OAUTH_PROVIDER === 'earthdata', which this PoC does not
 * set, so it should never actually be called. Present only so require()
 * resolves.
 */
module.exports = {
  getUserAccessibleBuckets: async () => {
    throw new Error('getUserAccessibleBuckets should not be reachable in this PoC');
  },
};

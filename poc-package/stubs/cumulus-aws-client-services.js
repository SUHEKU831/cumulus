'use strict';

/**
 * Minimal stand-in for @cumulus/aws-client/services.
 *
 * This does NOT simplify the vulnerable logic -- it only replaces the one
 * function (lambda()) that would otherwise make a real network call to
 * AWS. The vulnerable file itself (source/s3credentials.js) is required
 * completely unmodified by proof-disable-bypass.js.
 *
 * It records every invoke() call so the PoC can prove, after the fact,
 * whether the real Lambda-invoking code path was reached even though
 * DISABLE_S3_CREDENTIALS was set to "true".
 */

const invokeCalls = [];

function lambda() {
  return {
    invoke(params) {
      invokeCalls.push(params);
      const fakeSts = {
        AccessKeyId: 'ASIAEXAMPLE',
        SecretAccessKey: 'exampleSecretKey',
        SessionToken: 'exampleSessionToken',
        Expiration: new Date(Date.now() + 3600 * 1000).toISOString(),
      };
      return Promise.resolve({
        Payload: new TextEncoder().encode(JSON.stringify(fakeSts)),
      });
    },
  };
}

function _getInvokeCalls() {
  return invokeCalls;
}

module.exports = { lambda, _getInvokeCalls };

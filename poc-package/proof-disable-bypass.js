'use strict';

/**
 * PROOF OF CONCEPT
 * Bug: DISABLE_S3_CREDENTIALS kill-switch does not stop STS credential
 *      issuance in packages/api/endpoints/s3credentials.js
 *
 * This is a standalone Node.js script that runs independently, outside the
 * full Cumulus codebase/deployment, using only Node's built-in `module`
 * API to redirect three internal `@cumulus/*` requires to local stubs.
 * No live NASA system, instance, AWS account, or database is accessed or
 * tested -- this script only loads Cumulus's own, unmodified handler code
 * (source/s3credentials.js) and demonstrates that the disable flag fails
 * to stop it from invoking the real credential-dispensing Lambda call.
 *
 * Run:
 *   node proof-disable-bypass.js
 */

const Module = require('module');
const path = require('path');

// Redirect the handler's internal @cumulus/* requires to local stubs,
// without modifying a single line of source/s3credentials.js itself.
const originalResolveFilename = Module._resolveFilename;
const redirect = {
  '@cumulus/aws-client/services': path.join(__dirname, 'stubs/cumulus-aws-client-services.js'),
  '@cumulus/cmrjs': path.join(__dirname, 'stubs/cumulus-cmrjs.js'),
  '@cumulus/logger': path.join(__dirname, 'stubs/cumulus-logger.js'),
};
Module._resolveFilename = function patchedResolve(request, ...rest) {
  if (redirect[request]) return redirect[request];
  return originalResolveFilename.call(this, request, ...rest);
};

// Simulate the operator turning the endpoint OFF.
process.env.DISABLE_S3_CREDENTIALS = 'true';
process.env.OAUTH_PROVIDER = 'not-earthdata'; // keep the CMR-ACL branch out of scope
process.env.STS_CREDENTIALS_LAMBDA = 'ngap-sts-credentials-dispenser';

// eslint-disable-next-line global-require
const { handleCredentialRequest } = require('./source/s3credentials.js');
// eslint-disable-next-line global-require
const awsServicesStub = require('./stubs/cumulus-aws-client-services.js');

function makeMockRes() {
  const res = {
    _clientSawResponse: null,
    boom: {
      serverUnavailable(msg) {
        res._clientSawResponse = { status: 503, message: msg };
        return res._clientSawResponse;
      },
    },
    send(payload) {
      res._sendCalledWith = payload;
    },
  };
  return res;
}

const req = {
  authorizedMetadata: {
    userName: 'some-authenticated-user',
    clientName: undefined,
  },
};

(async () => {
  console.log('='.repeat(72));
  console.log('PoC: DISABLE_S3_CREDENTIALS kill-switch bypass');
  console.log('packages/api/endpoints/s3credentials.js');
  console.log('='.repeat(72));
  console.log(`process.env.DISABLE_S3_CREDENTIALS = ${JSON.stringify(process.env.DISABLE_S3_CREDENTIALS)}`);
  console.log('(operator has explicitly disabled the s3credentials endpoint)\n');

  const res = makeMockRes();

  try {
    await handleCredentialRequest(req, res);
  } catch (e) {
    console.log(`[info] unhandled rejection after response was already sent: ${e.message}`);
  }

  const calls = awsServicesStub._getInvokeCalls();

  console.log('--- What the CLIENT sees over HTTP ---');
  console.log(res._clientSawResponse
    ? `HTTP 503 -> ${JSON.stringify(res._clientSawResponse.message)}`
    : 'No boom response was produced (unexpected)');

  console.log('\n--- What actually happened SERVER-SIDE ---');
  console.log(`lambda.invoke() call count: ${calls.length}`);
  if (calls.length > 0) {
    const call = calls[0];
    const decodedPayload = JSON.parse(new TextDecoder('utf-8').decode(call.Payload));
    console.log(`  FunctionName: ${call.FunctionName}`);
    console.log(`  Payload (decoded): ${JSON.stringify(decodedPayload)}`);
  }

  console.log('\n--- VERDICT ---');
  if (res._clientSawResponse && calls.length > 0) {
    console.log('BUG CONFIRMED: client was told the endpoint is disabled (503),');
    console.log('but the handler proceeded anyway and invoked the NGAP STS lambda');
    console.log('that mints real temporary AWS credentials for S3 access.');
    process.exitCode = 1;
  } else if (res._clientSawResponse && calls.length === 0) {
    console.log('NOT VULNERABLE: endpoint correctly stopped before invoking the lambda.');
    process.exitCode = 0;
  } else {
    console.log('UNEXPECTED: no 503 response was produced at all.');
    process.exitCode = 2;
  }
})();

# Evidence Index — DISABLE_S3_CREDENTIALS Kill-Switch Bypass (NASA Cumulus)

Target: https://github.com/nasa/cumulus
Commit tested: 42a0c10 (Dec 23, 2026)
Component: packages/api/endpoints/s3credentials.js

This folder contains a standalone Proof-of-Concept script and supporting
source code excerpts from the Cumulus repository. The PoC script was
executed independently, outside the Cumulus codebase, using only Node's
built-in `module` API to substitute three internal `@cumulus/*` requires
with local stubs. No live NASA system, instance, AWS account, or database
was accessed or tested — the script only loads Cumulus's own, unmodified
handler code (`source/s3credentials.js`) and demonstrates that the
`DISABLE_S3_CREDENTIALS` kill-switch fails to stop it from invoking the
real credential-dispensing Lambda call.

## Summary

`ensureEndpointEnabled(res)` is meant to short-circuit the `/s3credentials`
handler with a `503` when `DISABLE_S3_CREDENTIALS=true`. Its caller never
checks or returns that result, so execution falls through regardless and
the handler still mints a real, valid 1-hour AWS STS credential set via
the NGAP Lambda. The client sees a `503`, but the credential has already
been issued server-side.

## How to read this evidence

- `proof-disable-bypass.js` — runnable PoC. Run with
  `node proof-disable-bypass.js`. Loads the unmodified handler from
  `source/s3credentials.js`, simulates `DISABLE_S3_CREDENTIALS=true`, and
  shows both (a) what the client receives over HTTP and (b) whether the
  NGAP STS Lambda was invoked anyway.
- `evidence/evidence-disable-bypass.txt` — captured output of the script
  above.
- `evidence/evidence-guard-function.txt` — original `ensureEndpointEnabled()`
  source, showing the guard itself is correct in isolation.
- `evidence/evidence-missing-return.txt` — original `s3credentials()`
  source, showing the guard's return value is discarded, plus the correct
  pattern used one function below it in the same file.
- `evidence/evidence-production-route.txt` — original route-wiring source
  from `packages/s3-credentials-endpoint/index.js`, confirming this is the
  function actually wired to the live `/s3credentials` route, not a
  dead code path.
- `evidence/evidence-test-gap.txt` — original test source from
  `packages/s3-credentials-endpoint/tests/test-index.js`, showing why the
  existing "endpoint disabled" test passes despite the bug: it asserts
  only the client-facing `503`, and its `awsServices.lambda` stub has
  already been restored to the real implementation by the time that test
  runs.
- `source/` — unmodified copies of the three Cumulus files referenced
  above, included for independent verification against upstream.
- `stubs/` — local-only stand-ins for the three `@cumulus/*` dependencies
  `source/s3credentials.js` requires (`aws-client/services`, `cmrjs`,
  `logger`). They only record calls; they make no network calls and do
  not alter the handler's control flow.

## Running the PoC yourself

```bash
node --version        # any Node >= 14, no npm install needed
node proof-disable-bypass.js
```

Expected (vulnerable) output:

```
--- What the CLIENT sees over HTTP ---
HTTP 503 -> "S3 Credentials Endpoint has been disabled"

--- What actually happened SERVER-SIDE ---
lambda.invoke() call count: 1
  FunctionName: ngap-sts-credentials-dispenser
  Payload (decoded): {"accesstype":"sameregion","returntype":"lowerCamel","duration":"3600","rolesession":"some-authenticated-user","userid":"some-authenticated-user"}

--- VERDICT ---
BUG CONFIRMED: client was told the endpoint is disabled (503),
but the handler proceeded anyway and invoked the NGAP STS lambda
that mints real temporary AWS credentials for S3 access.
```

Exit code `1` = vulnerable, `0` = not vulnerable — useful for wiring this
into a regression test after the fix lands.

## Suggested fix

```js
async function s3credentials(req, res) {
  const disabledResponse = ensureEndpointEnabled(res);
  if (disabledResponse) return disabledResponse;
  ...
}
```

Also add a regression test that stubs `awsServices.lambda` with a spy and
asserts `spy.notCalled` when `DISABLE_S3_CREDENTIALS=true` — not just that
the HTTP response is a 503.

## Impact

`DISABLE_S3_CREDENTIALS` is an operator-facing kill-switch, plausibly
reached for during an incident (e.g. suspected S3 credential abuse or
leak). As shipped, flipping it gives a false sense that credential
issuance has stopped: the backend keeps minting real, valid 1-hour AWS STS
credentials for same-region S3 access on every request, and (when
`OAUTH_PROVIDER=earthdata`) keeps querying CMR for the user's ACLs too.
This undermines incident response and generates unexpected CMR/Lambda/STS
call volume during exactly the situation the switch exists for.

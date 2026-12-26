# Connected-app permission verification

Every connected-provider operation must verify the exact owner, provider, account, data category, approval status, permission version, and expiry immediately before accessing provider data or making a provider request.

## Fail-closed rules

1. Missing permission storage denies access.
2. Database read/write failures deny access or task registration; they must not be treated as approval.
3. The grant must belong to the authenticated owner and exact account/provider pair.
4. Only the `approved` state is active. Pending, denied, revoked, and expired grants are not usable.
5. Expiry must be a parseable timestamp strictly later than the current time. Missing, malformed, or boundary-equal timestamps are expired.
6. Permission versions must be positive safe integers. A task must retain the same version that was approved.
7. Stored categories must be valid JSON containing unique, non-empty strings and must include the requested category.
8. Task registration is conditional on the same grant still being approved, unexpired, and at the captured version.
9. Recheck the grant immediately before every provider request. A revoke/regrant changes the version and invalidates old work.
10. Task status checks must verify owner, task state, grant state, version equality, and expiry. A failed check means stop work.

These helpers do not themselves connect providers or execute account actions. Providers must call the checks at the data-access boundary and still obtain separate user approval for consequential actions such as sending, publishing, spending, deleting, or trading.

## Additional read-scope allowlist regression suite

The permission verifier now applies the same provider/category allowlist at both grant-request time and access time. This prevents a malformed or legacy database row from turning a read grant into a send, publish, trade, transfer, or withdrawal authorization.

The regression matrix covers 30 named provider/category combinations, plus two stored-row corruption checks. The matrix includes supported email, messaging, social, and financial read categories; unknown providers/categories; whitespace and duplicates; and action categories that must remain outside read-only permissions.

Validation command: `npm run test:run`. The repository CI pipeline additionally runs TypeScript/Worker validation, migration checks, browser JavaScript syntax checks, dependency audit reporting, and the Android debug APK build.

These are code-level and automated checks only. They do not certify live provider integrations or physical-device behavior.

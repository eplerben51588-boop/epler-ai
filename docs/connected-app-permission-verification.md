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

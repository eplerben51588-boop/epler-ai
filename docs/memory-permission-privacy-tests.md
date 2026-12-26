# Memory Vault and Permission Center regression coverage

The development branch now exercises these privacy boundaries automatically:

- Memory Vault search matches title, category, and content case-insensitively and handles empty or malformed inputs safely.
- Memory Vault creation enforces the 100-item per-owner limit inside the insert statement, avoiding a count-then-insert race.
- Saved memory reads, edits, and deletes remain owner-scoped.
- Permission grants are bound to the exact owner, provider, account, approved data categories, expiry, and permission version.
- Financial integrations accept read-only categories only; transfers, withdrawals, payments, trading, sending, and publishing are not permission categories.
- Permission tasks must register against the current approved version and become inactive when the grant is revoked, expires, or changes version.
- Approval, denial, and revocation transitions use conditional updates and audit writes in a D1 batch; stale transitions return a conflict rather than reporting success.

Run the complete project checks with `npm run check`, `npm run check:migrations`, `npm run check:preview-config`, and `npm run test:run`. The GitHub Actions workflow additionally builds the Android APK and runs the Preview smoke checks.

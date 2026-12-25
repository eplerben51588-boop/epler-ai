# User-controlled memory

The private memory API is an opt-in, owner-scoped D1 store. It does not ingest chat history automatically.

- Apply migration `0009_user_memory.sql` after migrations 0001–0008.
- Configure the existing Cloudflare Access identity variables and D1 binding before use.
- `GET /api/memory` lists up to 100 records for the signed-in owner.
- `POST /api/memory` stores one explicit record in profile, preference, project, or note categories.
- `GET /api/memory/export` returns a JSON export (up to 500 records).
- `DELETE /api/memory/:uuid` deletes one owner's record only.
- Each item is limited to 120 title characters and 4,000 content characters. No cross-owner lookup is possible.
- The browser Memory Vault requires an authenticated Cloudflare Access session. It never places memory in localStorage or the service-worker cache.

This is a user-managed memory foundation, not automatic long-term chat recall. Encryption-at-rest, backup/version history, retention controls, and full account export remain separate hardening tasks.

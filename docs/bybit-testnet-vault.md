# Bybit testnet key vault

This feature is a separate credential vault for Bybit **testnet** keys only.

- Verification calls only `https://api-testnet.bybit.com/v5/user/query-api`.
- The key must be writable and have exactly `SpotTrade` in the Spot permission category.
- Wallet, transfers, withdrawals, derivatives, and every other permission category must be present and empty; missing categories fail closed.
- API key and secret are encrypted with the existing AES-256-GCM Worker secret and are never returned by the status API.
- Owner confirmation changes only the vault record from pending to confirmed.
- Revocation erases the encrypted credential.
- There is no public order-submission route, no production endpoint, and no automatic trade execution in this feature.
- The separate testnet limit-order adapter remains an isolated module until a later, separately reviewed order-confirmation workflow is implemented.

## Setup requirements

Apply migration `0017_bybit_testnet_vault.sql` to the development database and configure `OAUTH_TOKEN_ENCRYPTION_KEY` as a Worker secret before using the page. Neither step is performed against production by this code change. Sign in, open `/testnet.html`, and use a key created in Bybit Testnet, never a production key.

Confirmation is not authorization for any particular order. Every future testnet order must display its exact symbol, side, quantity, limit price, estimated cost, and expiry and require an explicit separate confirmation.

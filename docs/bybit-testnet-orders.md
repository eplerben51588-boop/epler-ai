# Bybit TESTNET Spot order review

The testnet credential vault and order flow are separate from production financial connections.

## Flow
1. Add a Bybit Testnet API key in `/testnet.html`. The key is verified against the fixed `api-testnet.bybit.com` origin and must be SpotTrade-only.
2. Confirm the saved testnet credential. This does not place an order.
3. Prepare an order intent. The API stores the exact symbol, side, quantity, limit price, quote notional, and unique client order link ID. The order is pending and has a ten-minute review window.
4. The UI displays the exact order. Only a separate confirmation action claims the pending intent and submits it to the fixed testnet Spot limit-order endpoint.
5. The database status transition from pending to submitting is conditional, so repeated confirmations cannot submit the same intent twice. If the network/provider outcome cannot be verified, the intent becomes `outcome_unknown` and is not retried automatically.

## Hard boundaries
- Fixed testnet API hostname; redirects are rejected.
- Spot limit orders only, GTC, max estimated quote notional 1,000 units.
- No market orders, leverage, derivatives, transfers, withdrawals, or production endpoints.
- Testnet credential is encrypted at rest and owner-scoped. The browser never receives the API secret.
- Order intents are owner-scoped and immutable after creation; confirmation submits the stored order, not altered client fields.
- Duplicate submission attempts are blocked by a conditional database state transition and unique `order_link_id`.
- An uncertain provider outcome is not retried automatically; inspect testnet order history first.

## Not production-ready
This is simulated testnet plumbing only. It does not read balances, check available inventory, verify exchange symbol tick/step sizes, poll order status, cancel an exchange-accepted order, or guarantee a fill. It is not a live trading integration and must not be used with production credentials. The migration must be applied to a development database before use. No migration, secret configuration, or deployment is performed by the code changes.

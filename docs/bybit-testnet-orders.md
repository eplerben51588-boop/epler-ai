# Bybit TESTNET Spot order review

The testnet credential vault and order flow are separate from production financial connections.

## Flow
1. Add a dedicated Bybit Testnet API key in `/testnet.html`. The key is verified against the fixed `api-testnet.bybit.com` origin and must be SpotTrade-only.
2. Confirm the saved testnet credential. This does not place an order.
3. Read the account's Unified wallet balances and available balance estimates.
4. Prepare an order intent. The API stores the exact symbol, side, quantity, limit price, quote notional, and unique client order link ID. The order is pending and has a ten-minute review window.
5. The UI displays the exact order. Only a separate confirmation action claims the pending intent and submits it to the fixed testnet Spot limit-order endpoint.
6. Before submission, the server checks the current instrument status, min/max quantity, quantity step, price tick, minimum notional when provided, and available balance estimate.
7. Order status lookup checks open orders first, then order history, using the unique order link ID. An uncertain submission can therefore be reconciled without blindly resubmitting it.
8. A separate explicit cancellation confirmation can request cancellation of an open or partially filled testnet order. Any already-filled quantity cannot be reversed; refresh status to verify cancellation.

## Hard boundaries
- Fixed testnet API hostname; redirects are rejected.
- Spot limit orders only, GTC, max estimated quote notional 1,000 units.
- No market orders, leverage, derivatives, transfers, withdrawals, or production endpoints.
- Testnet credential is encrypted at rest and owner-scoped. The browser never receives the API secret.
- Order intents are owner-scoped and immutable after creation; confirmation submits the stored order, not altered client fields.
- Duplicate submission attempts are blocked by a conditional database state transition and unique `order_link_id`.
- Preflight failures are recorded as rejected before any order-create request is sent.
- An uncertain provider submission is not retried automatically; reconcile testnet order history first.
- A cancellation request is not treated as a completed cancellation until the exchange status confirms it.

## Test and deployment status
Automated tests mock Bybit responses and validate fixed-host requests, balance parsing, instrument rules, order-history lookup, and cancellation identity. These tests do not prove connectivity to a real Bybit Testnet account.

This is simulated testnet plumbing only. It is not a live trading integration and must never be used with production credentials. Migration `0017_bybit_testnet_order_intents.sql` and the earlier testnet vault migration must be applied to a development database before the routes can operate. No migration, secret configuration, or deployment is performed by the code changes.

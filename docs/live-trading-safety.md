## Separate live-trading authorization vault

- Read-only account keys and trade-capable keys are separate credentials and separate records.
- Live trading authorization is account-specific, expiring, revocable, and bounded by maximum per-order spend, daily spend, and slippage.
- The permission record is not a provider order adapter and does not itself enable execution.
- A real order adapter must verify the provider's key permission response, account identity, authorization version/status/expiry, schedule approval, current available balance or sellable holdings, daily spend, idempotency, current market price and slippage immediately before submission.
- Binance and Bybit are the only candidates for the first order adapters; Coins.ph remains read-only until a separately reviewed trade API contract is implemented.
- Withdrawals, transfers, universal transfers, and address management remain forbidden. Reject any key with those permissions.
- Execution remains disabled until provider API behavior is integration-tested in sandbox/testnet, duplicate/retry semantics and uncertain outcomes are handled, and production deployment is separately approved.

## Bybit Spot-only key onboarding (development branch)

The first trade-capable credential adapter is deliberately limited to Bybit Spot:
- The owner must first connect the same Bybit UID with a separate read-only key.
- A new trade-capable key is verified through Bybit `GET /v5/user/query-api`.
- The permission map must report `readOnly=0`, `Spot=["SpotTrade"]`, and empty arrays for wallet, contract, options, derivatives, earn, exchange, fiat, and other returned permission categories. Any missing or additional permission fails closed.
- The trade secret is encrypted separately from read-only credentials and stored as `pending_confirmation`.
- A separate owner confirmation activates only the configured per-order, per-day, slippage, and expiry limits. Pause and revoke endpoints are owner-scoped; revoke erases the locally stored encrypted key and increments the permission version.
- Confirmation still returns `liveExecutionEnabled=false`. There is no provider order-submission adapter.

Binance is intentionally not enabled for this first trade-key flow: its current API restriction flag is named `enableSpotAndMarginTrading`, which combines Spot and Margin trading permissions. EPLER AI will not accept that combined permission for a spot-only authorization.

API routes:
- `POST /api/trading-authorizations/bybit` — verify and store a pending, bounded Spot-only authorization.
- `POST /api/trading-authorizations/:id/confirm` — explicitly confirm the displayed limits.
- `POST /api/trading-authorizations/:id/pause` — pause an active or pending authorization.
- `POST /api/trading-authorizations/:id/revoke` — revoke and erase the locally stored credential.

These routes require the owner session, same-origin HTTPS, D1 migrations through 0017, and the AES-256-GCM encryption secret. The owner should create a dedicated API key with SpotTrade only; never enable Wallet, transfer, withdrawal, derivatives, or other permissions. Credentials must be submitted only through EPLER AI's authenticated HTTPS app flow, never through chat or support messages.

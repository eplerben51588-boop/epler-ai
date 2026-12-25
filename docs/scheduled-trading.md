## Portfolio-aware scheduled trading (development foundation)

- [x] Owner-scoped schedule records with exact provider/account, symbol, side, maximum quote spend, optional maximum quantity, limit price, slippage ceiling, schedule time, and expiry.
- [x] Explicit owner approval endpoint; pending schedules cannot enter the approved queue automatically.
- [x] Pause/cancel endpoints and append-only schedule audit events.
- [x] Cloud cron dispatcher runs independently of the phone and expires stale schedules.
- [ ] Live order submission remains disabled. Due schedules are paused with an audit reason until provider-specific order adapters, live balance/holdings revalidation, idempotent client order IDs, fill reconciliation, price-bound enforcement, rate limits, and integration/security tests are implemented and separately approved.
- [ ] No withdrawal, transfer, or address-management scopes. Do not store keys with these permissions.
- [ ] Scheduled trade must recheck connected-account status, account permission version, verified available balance/holdings, market-data freshness, limit/slippage, liquidity, daily loss and exposure caps immediately before submission. Any failed check means skip/no order.

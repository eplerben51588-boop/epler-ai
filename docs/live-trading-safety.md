## Separate live-trading authorization vault

- Read-only account keys and trade-capable keys are separate credentials and separate records.
- Live trading authorization is account-specific, expiring, revocable, and bounded by maximum per-order spend, daily spend, and slippage.
- The permission record is not a provider order adapter and does not itself enable execution.
- A real order adapter must verify the provider's key permission response, account identity, authorization version/status/expiry, schedule approval, current available balance or sellable holdings, daily spend, idempotency, current market price and slippage immediately before submission.
- Binance and Bybit are the only candidates for the first order adapters; Coins.ph remains read-only until a separately reviewed trade API contract is implemented.
- Withdrawals, transfers, universal transfers, and address management remain forbidden. Reject any key with those permissions.
- Execution remains disabled until provider API behavior is integration-tested in sandbox/testnet, duplicate/retry semantics and uncertain outcomes are handled, and production deployment is separately approved.

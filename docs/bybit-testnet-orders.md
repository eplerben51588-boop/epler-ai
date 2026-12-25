# Bybit testnet order adapter

The module `src/bybit-testnet-orders.ts` is an isolated testnet-only Spot limit-order adapter.

## Safety boundary

- Fixed request origin: `https://api-testnet.bybit.com`.
- Fixed request path: `/v5/order/create`.
- Callers cannot provide a URL, hostname, environment, category, order type, or time-in-force.
- Only Spot limit orders with GTC are constructed.
- Redirects are rejected.
- Request and response bodies are bounded; response order identity must match the submitted idempotency key (`orderLinkId`).
- No production API hostname, withdrawal route, transfer route, market-order route, or production fallback exists in this module.

## Not connected to user credentials

This adapter is deliberately not wired to an HTTP endpoint or the existing production Bybit trading authorization. That existing authorization flow verifies credentials against Bybit production and must never be reused for testnet credentials. A separate testnet-only credential vault, distinct encryption context, owner-facing testnet-key enrollment and confirmation UI, testnet account identity check, order-status reconciliation, and audit lifecycle are required before any app route may call this adapter.

Unit tests use mocked fetch and do not contact Bybit or place even a testnet order. No real-money execution is enabled.

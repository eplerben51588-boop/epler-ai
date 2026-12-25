# EPLER AI — Connected services plan

## Account connection experience

The in-app Connect Accounts page is the single place to add and disconnect services. Every provider must use its official authorization flow (OAuth or the provider's documented partner authorization). EPLER AI must never collect a service password, one-time code, recovery code, or raw access token in chat.

Connection state is not the same as permission to use account data. After connecting, each sensitive operation must request a scoped grant for the selected account, data category, purpose, and duration. Reading does not authorize sending, posting, purchasing, changing listings, or spending money. Those actions need a separate confirmation showing the exact recipient, destination, content, product/order, and financial effect.

## Initial provider directory

| Service | Planned integration surface | Important limitation |
|---|---|---|
| Facebook | Meta official APIs for eligible Pages, content, and insights | Personal profile/private inbox access is not assumed; Meta app review and scopes apply. |
| Instagram | Instagram professional account APIs | Account type, linked Page, permissions, and publishing eligibility apply. |
| Threads | Threads API | Separate scopes and app configuration may be required. |
| Messenger | Messenger Platform | Primarily eligible business/Page messaging; not general personal Messenger inbox access. |
| TikTok | TikTok developer APIs | Login, display, and content publishing scopes are distinct; review/eligibility applies. |
| TikTok Shop | Shop partner/seller APIs | Market, seller/affiliate role, and partner access vary. |
| Gmail | Google OAuth and Gmail API | Mail read, compose, send, and attachment scopes must be separate and least-privilege. |
| Outlook | Microsoft identity platform and Graph | Mail read/send scopes are separate. |
| WhatsApp | WhatsApp Business Platform | Business messaging is not equivalent to reading a personal WhatsApp account. |
| Telegram | Telegram Bot API | Bot messaging is supported by the official Bot API; personal account automation is a separate capability. |
| Shopee | Official seller/affiliate partner APIs | Availability and approval vary by market and partner program. |
| Lazada | Official seller/affiliate APIs | Access depends on seller/affiliate eligibility and regional programs. |
| Shopify | Shopify app authorization and Admin API | Merchant installation and narrowly selected scopes required. |
| Amazon Seller | Selling Partner API | Developer role, marketplace, and restricted role approval apply. |
| eBay | eBay developer OAuth APIs | User consent and API policy limits apply. |
| Etsy | Etsy API | App approval and shop-owner authorization apply. |
| YouTube | Google OAuth and YouTube Data API | Upload and channel-management scopes require separate consent. |
| Pinterest | Pinterest API | Business access and approved scopes apply. |
| X | X developer OAuth/API | Current API plan, endpoint access, and cost limits apply. |
| LinkedIn | LinkedIn OAuth APIs | Many organization publishing permissions require approval. |
| Coins.ph | Official exchange API or documented partner authorization, if available for the requested account features | No password/OTP collection; only provider-supported scopes can be enabled. |
| Maya | Official Maya developer/partner APIs where the product and account type are eligible | Consumer wallet access is not assumed; transfers and payments require separate exact-action approval. |
| GCash | Official GCash partner APIs where available and eligible | No unofficial personal-wallet login automation or credential scraping. |
| Binance | Official API key/authorization flow with least-privilege permissions | Read/trade scopes are separate; withdrawal permission must never be requested. |
| Bybit | Official API authorization | Read/trade scopes are separate; withdrawal permission must never be requested. |
| OKX | Official API authorization | Read/trade scopes are separate; withdrawal permission must never be requested. |
| Kraken | Official API authorization | Read/trade scopes are separate; withdrawal permission must never be requested. |
| Coinbase | Official API authorization for eligible products and regions | Supported account products and permissions vary; transfers need separate approval. |
| Interactive Brokers | Official Client Portal / approved brokerage integration | Availability depends on account type and supported authorization flow. |
| eToro | Official API/partner integration only if made available to the application | Do not automate consumer login or scrape authenticated pages. |

## OAuth security requirements

- Use authorization code flow with PKCE when supported, strict redirect URI allowlists, single-use random state, short state expiry, issuer/audience validation where applicable, and exact callback matching.
- Store access/refresh tokens and PKCE verifier material only in a dedicated encrypted token vault. D1 stores opaque vault references, never plaintext credentials.
- Bind every connection and OAuth transaction to the authenticated owner. Prevent cross-owner connection lookup and callback substitution.
- Request the minimum scopes needed. Explain what each scope permits before redirecting to the provider.
- Store provider account IDs and human-readable labels only after the provider confirms them.
- Support refresh-token rotation, token expiry, provider revocation, user disconnect, and local invalidation. Remove or invalidate vault references on disconnect according to the provider's requirements.
- Re-check the user's scoped permission immediately before every private-data read or external action. A connected account alone does not bypass the permission ledger.
- Do not send or publish based solely on an account connection or read grant. Require exact-action approval each time or a separately approved campaign plan.
- Redact authorization codes, state values, PKCE verifiers, tokens, email bodies, messages, and attachments from logs.
- If a provider does not expose an official API for a requested personal-account feature, explain the limitation and do not imitate a supported integration.

## Current implementation boundary

The repository currently contains the searchable Connect Accounts catalog and a generalized D1 schema for account metadata and one-time OAuth state. Provider OAuth handlers, the encrypted token vault, provider app registrations/secrets, D1 provisioning/migration, and live account connections are not yet implemented. Connect controls remain disabled until a provider's complete secure flow is configured and tested.


## Multi-account model and current permission coverage

The product default is a target capacity of up to three accounts per provider, subject to each provider's actual terms and API limits. The catalog and permission API share a validated list of 30 provider identifiers, including financial and trading providers. A permission request can identify any catalog provider and a specific account label/ID, but creating a request does not prove that the account is connected or accessible. It remains pending until explicit approval, and access still fails closed without configured authentication, D1, official provider authorization, and an encrypted token vault.

Each eventual connection must be uniquely identified by provider plus provider-issued account ID and owner. Tokens, permission grants, task state, and disconnect operations must remain isolated to that one account. Never infer provider identity from a user-entered label. Disconnecting one account must not affect sibling accounts.


## Financial & trading account hub

The Connect Accounts screen includes a dedicated **Financial & trading apps** category for Coins.ph, Maya, GCash, Binance, Bybit, OKX, Kraken, Coinbase, Interactive Brokers, and eToro. These entries are a provider directory, not a claim that a live integration exists. The UI must keep Add account disabled until the corresponding provider's official authorization flow, credentials, redirect URI, token handling, scopes, and security tests are configured.

- Prefer read-only balance and transaction scopes first. Trading permission is a separate opt-in and must be scoped to the individual exchange account.
- Never request withdrawal, transfer-out, recovery phrase, seed phrase, or wallet-export permissions for a trading integration.
- Every real order requires a fresh preview containing account, instrument, side, quantity, order type, price/limits, fees estimate, and risk checks, followed by explicit confirmation for that exact order.
- Wallet transfers, bill payments, cash-outs, deposits, and withdrawals are separate high-impact workflows and are not authorized by connecting an account or approving trading.
- If a provider has no official API/partner route for a consumer account, show it as not available yet and offer no password-based workaround.
- Do not store financial credentials or API secrets in browser storage, chat history, source control, or logs. Use encrypted server-side secret storage and rotate/revoke credentials on disconnect.


## Financial read-only permission scopes

The permission ledger accepts these additional read-only categories for eligible financial providers: `balances`, `transactions`, `positions`, `order_history`, and `market_data`. These scopes only describe information that a provider may expose. They do not create a connection, prove provider access, or enable an API call. A separate provider integration must enforce the requested scope and re-check the grant before every read.

Trading/order submission, deposits, withdrawals, transfers, cash-outs, and bill payments are intentionally excluded from this read-only permission category set. Those require separate purpose-built workflows and exact-action confirmation; a read grant must never be interpreted as trading authorization.


### Financial authorization adapter boundary

Financial providers are intentionally excluded from the generic OAuth connector, even if a generic OAuth configuration entry is accidentally supplied. The generic connector assumes a standard OAuth user-info response and is not a substitute for exchange API-key signing, broker session handshakes, partner onboarding, wallet-specific authorization, or provider-specific account verification. A dedicated adapter must be implemented and tested for each provider before its Connect button can become available.


## Implemented read-only exchange connectors

The first provider-specific API-key connectors are Binance Spot account read and Bybit V5 unified wallet balance. They are not generic OAuth connectors. The in-app form sends API key material only to the same-origin HTTPS Worker; the Worker verifies key permissions before encrypting the credentials with AES-256-GCM using the server-side encryption secret. D1 stores ciphertext only. Secrets are never written to source control, browser storage, or logs.

- Binance: checks `GET /sapi/v1/account/apiRestrictions`, requires account reading, rejects any enabled trading, withdrawal, internal transfer, universal transfer, margin, futures, or options permissions, then verifies `GET /api/v3/account`.
- Bybit: checks `GET /v5/user/query-api`, requires `readOnly=1`, rejects non-empty permission categories, then verifies `GET /v5/account/wallet-balance?accountType=UNIFIED`.
- The **Read balances once** button creates a short-lived, exact-account `balances` grant for five minutes, checks it before and after the provider request, and returns only the read-only balance response. It never places orders or transfers funds.
- API keys should be dedicated to EPLER AI, restricted to read-only, and protected by exchange-side IP restrictions when the hosting egress IP can be safely pinned. A key that fails the permission check is not stored.
- No real account is connected until the user enters their own key in the app and provider verification succeeds. The Worker encryption secret and D1 binding must be configured in the deployed environment before the feature can operate.
- This first implementation supports Binance and Bybit only. Maya's documented balance endpoint is for a Maya partner funding account, not a consumer's personal wallet balance; GCash and Coins.ph consumer account support still require provider-specific verification and onboarding.


### Coins.ph read-only adapter

Coins.ph's official REST API documents HMAC-SHA256 signed USER_DATA endpoints, `GET /openapi/v1/api-keys`, and `GET /openapi/account/v3/crypto-accounts`. EPLER verifies that the submitted key is enabled and its API type is exactly `Read only` (not Spot, Convert, Crypto Wallet, Fiat, or Account). It then verifies the account identity using `GET /openapi/v1/account`. Balance reads re-check the key role and return only balance identifiers, currency, balance, and pending balance. See the [Coins.ph REST API documentation](https://docs.coins.ph/rest-api/).


## Philippines financial provider readiness (development branch)

The Connect Accounts API now returns an explicit `financialProviderStatus` capability list so the UI and future clients do not infer support from a catalog entry.

| Provider | Current implementation status | Enabled data |
|---|---|---|
| Coins.ph | Read-only API-key adapter implemented; requires the user's own eligible read-only key and server-side secret configuration | Balance read only |
| Maya | Not connectable yet; official partner API and product-specific approval required | None |
| GCash | Not connectable yet; official partner API and product-specific approval required | None |

Maya and GCash must not be connected through consumer password entry, OTP capture, screen scraping, or unofficial wallet automation. The adapter must be based on a verified official partner product, documented scopes, merchant/account eligibility, and provider-approved credentials. Payment, cash-in/cash-out, transfers, and bill-pay must remain separate exact-action workflows with explicit user confirmation and provider-side safeguards.

Coins.ph's current adapter is limited to verifying that an API key is enabled with the exact `Read only` role and reading crypto-account balances. It is not a Coins.ph trading integration and does not support withdrawals or transfers. The user must configure the required encrypted-storage secret and D1 schema before this code can operate in a deployed environment.

This readiness metadata is descriptive and fail-closed. It does not imply that a provider account is connected, that credentials exist, or that production has been deployed.


## Coins.ph Spot order adapter (development branch)

The repository now includes a dedicated Coins.ph Spot limit-order adapter and a D1 exact-order intent ledger.

- A separate connection mode accepts an enabled API key with exactly `Enable Spot` and `Enable Account` permissions. Coins.ph currently allows one API key per account, so switching from a Read only key may require deleting/replacing that key in Coins.ph first. It rejects any additional Convert, Crypto Wallet, Fiat, transfer, or withdrawal scope.
- Coins.ph credentials are encrypted server-side with the existing AES-256-GCM key. The key is never placed in browser storage, source control, chat, or logs.
- Only Spot `LIMIT` orders with `GTC` time-in-force are supported in this first adapter. Market orders are deliberately excluded to avoid unbounded execution price.
- The prepare route verifies the currently enabled API-key scopes, confirms the trading pair exists, and calls the provider's `POST /openapi/v1/order/test` preflight endpoint. It creates a five-minute pending order intent but sends no live order.
- A separate confirm route requires the exact phrase `PLACE_THIS_COINS_PH_ORDER`, atomically claims the pending intent, re-verifies the key scope, and uses a unique client order ID. Network/provider uncertainty is recorded as `outcome_unknown`; automatic resubmission is prohibited.
- Real order submission requires four independent Worker gates: `COINSPH_EGRESS_IP_VERIFIED=true`, `COINSPH_LIVE_TRADING_ENABLED=true`, `COINSPH_LIVE_TRADING_REVIEWED=true`, and `COINSPH_EXECUTION_RISK_CHECKS_VERIFIED=true`. None is configured in the current environment. Execution remains disabled until stable egress, independent security review, execution-time balance/risk checks, order reconciliation, and explicit deployment approval are complete.
- New migration `0018_coinsph_order_intents.sql` must be applied to the intended D1 environment before these routes can operate. It has not been applied to the live database.
- Coins.ph requires at least one IP address on the API-key whitelist. Cloudflare egress IP pinning must be assessed before asking the user to enable this key; do not ask the user to weaken the provider's IP restrictions.

- **Static egress blocker:** Coins.ph requires at least one API-key IP whitelist entry. The current EPLER Worker has no verified static outbound IP. Cloudflare documents dedicated egress IPs for Gateway-proxied Workers VPC traffic as a Zero Trust Enterprise add-on; this is not configured in the user's account. The Coins.ph connect and order-preparation routes therefore fail closed unless `COINSPH_EGRESS_IP_VERIFIED=true` is set after a stable IP has actually been provisioned and whitelisted. Do not ask the user to disable Coins.ph IP restrictions or buy an upgrade as a prerequisite; an approved fixed-egress host is an alternative architecture if needed.
- The adapter has not been tested against a real Coins.ph account or real API key. Unit tests cover permission-scope and order-input validation only.

Official provider references:
- [Coins.ph REST API](https://docs.coins.ph/rest-api/) — HMAC-SHA256 signed `POST /openapi/v1/order`, `POST /openapi/v1/order/test`, `GET /openapi/v1/order`, and `DELETE /openapi/v1/order`.
- [Coins.ph Spot Trade API key setup](https://support.coins.ph/hc/en-us/articles/11620395767193-How-to-set-up-API-for-Spot-Trade) — identity verification, 2FA, one API key per account, and IP whitelist requirements.

## Maya and GCash adapter contracts

Provider-specific capability contracts and tests now distinguish public partner APIs from personal crypto trading:

- Maya's public developer portal documents merchant checkout, Pay with Maya, remittance and transfer products. Those are not documented APIs for a customer's personal Maya Crypto holdings or crypto buy/sell orders.
- GCash's API access is restricted to selected partner organizations. The public information reviewed does not document a third-party GCrypto portfolio or buy/sell API.
- The code contains fail-closed adapter contracts for consumer crypto balances/trading, merchant payments and partner transfers. All Maya and GCash operations remain non-executable until the provider confirms the exact product, partner eligibility, scopes, credentials and production onboarding in writing.
- Never use consumer password/OTP capture, screen scraping, accessibility automation, or unofficial app endpoints as a substitute.
- A documented merchant payment or remittance API must not be repurposed as authority to trade crypto or move a user's personal wallet balance.

Official references:
- [Maya Developers](https://developers.maya.ph/) and [Maya API authentication/onboarding](https://developers.maya.ph/reference/basic-authentication).
- [GCash API Portal FAQ](https://gcash.com/business/api-portal-faqs).


## Market opportunity alert center (development branch)

The Trading safety center now has a cloud-backed watchlist and persistent market-alert inbox.

- Owners can watch up to five assets in the first version across crypto, Binance-listed memecoin symbols, stocks, forex, and supported commodities.
- Cloud cron runs every minute and processes at most five due watchlist entries; each entry is scanned no more than once per 15 minutes.
- A candidate must align across the selected timeframe and a higher confirmation timeframe (15m/1h/4h/1d paired with 4h or 1w) and reach a rule-based setup score of at least 75/100 before an inbox alert is stored.
- Alerts are labelled BUY WATCH or SELL WATCH. The score measures rule alignment, not a win probability, certainty, expected return, or guaranteed outcome.
- The current technical screen checks EMA trend, RSI zone, relative volume, recent range breakout, and ATR context. It does not yet verify news/social catalysts, order-book liquidity, spreads, fees, funding, portfolio exposure, or a strategy's out-of-sample profitability. It must not be used as a standalone real-money signal.
- Crypto and memecoin symbols are sourced from Binance Spot; memecoin discovery is not automatic and only Binance-listed pairs can be watched. Stocks, forex, and commodities use Twelve Data and require `TWELVEDATA_API_KEY`. Unsupported symbols and unavailable feeds do not produce alerts.
- The persistent inbox is available when the user returns, including alerts created while the phone is offline. The first implementation does not yet send Android push notifications, SMS, or email. Foreground dashboard refresh checks the inbox once per minute.
- Alerts never submit orders. Any real order continues to require a separate exact-order authorization and confirmation; no alert can bypass risk checks or trading permissions.
- Migration `0019_market_alerts.sql` must be applied to the intended D1 environment before watchlists and alert storage work. It has not been applied to the live database, and no production deployment has been made.


## Verified partner onboarding and fixed-IP prerequisites

See [financial-provider-partner-onboarding.md](./financial-provider-partner-onboarding.md) for the verified official onboarding routes and blockers for Coins.ph, Maya, GCash/GCrypto, and Cloudflare egress.

Key decisions:
- Coins.ph Spot Trade API keys require verified account status, 2FA, and at least one IP whitelist entry (up to five). The live order adapter remains disabled until a dedicated stable source IP is actually available and whitelisted.
- Cloudflare Workers VPC Network can route outbound Worker traffic through Gateway, but dedicated Gateway egress IPs are an add-on to Zero Trust Enterprise. Do not use shared Cloudflare IP ranges as a substitute, and do not incur paid infrastructure without explicit budget approval.
- Maya's public partner onboarding flow is documented, but a consumer Maya Crypto trading API has not been verified. Payment/remittance APIs must not be treated as crypto trading authorization.
- GCash API Portal is restricted to selected partner organizations. GCash's official FAQ directs prospective API access through an account manager; `api-portal-support@gcash.com` is for portal support. GCrypto/PDAX third-party trading access is not verified.
- No partner request has been submitted. Accurate applicant/business details and acceptance of provider agreements must come from the account holder/legal applicant.

## Android push notifications

The Android app now has an opt-in Firebase Cloud Messaging client, owner-scoped token registration, a D1 delivery outbox, and a scheduled Worker sender using FCM HTTP v1. See [android/README.md](../android/README.md) for the Firebase project setup and Worker secret requirements. Push remains inactive until Firebase app identifiers, service-account sender credentials, migration `0020_market_alert_push.sql`, and the matching Worker deployment are configured. A signed-in Android device must grant notification permission and register its token. Sign-out unregisters that device token. The feature sends market alert notifications only; it never places trades.

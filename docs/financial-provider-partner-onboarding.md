# EPLER AI — Official financial-provider partnership and network prerequisites

Status date: 2026-12-25. This document records verified public onboarding routes and the conditions that remain outside the repository.

## Coins.ph Spot API and fixed source IP

Verified official requirements:
- A personal Spot Trade API key requires an ID & selfie-verified (or higher) Coins.ph account and 2FA.
- Coins.ph says an API key must have at least one IP address whitelisted; up to five IP addresses may be configured.
- The API key secret is displayed once and must be stored securely.
- Coins.ph API documentation supports Spot trading endpoints and distinguishes TRADE from USER_DATA permissions.
- A separate Coins.ph Business / institutional API route is available for companies. Corporate trading/crypto services have a business-development route and may require KYB onboarding.

Business development contact for corporate crypto / exchange services: `crypto-business@coins.ph` (published on Coins.ph Corporate Crypto Services). For general business payment partnership enquiries, Coins.ph also publishes `partners@coins.ph`.

Sources:
- https://support.coins.ph/hc/en-us/articles/11620395767193-How-to-set-up-API-for-Spot-Trade
- https://docs.coins.ph/rest-api/
- https://www.coins.ph/en-ph/business
- https://www.coins.ph/en-ph/crypto-services

Cloudflare assessment:
- A Worker does not automatically have a dedicated, stable outbound IP.
- Cloudflare Workers VPC Network can route Worker egress through Cloudflare Gateway using an `EGRESS` binding and `cf1:network`; the account must have a Zero Trust organization with Gateway configured and the Gateway proxy enabled.
- Cloudflare Gateway dedicated egress IPs are an add-on to Zero Trust Enterprise. Dedicated CDN Egress IPs are a different product and do not provide static source IPs for a Worker's ordinary outbound API calls.
- The deployed `epler-ai` Worker currently has no EGRESS VPC binding. The current account's earlier Access/Gateway activation attempt was blocked by the dashboard's payment-card requirement. Do not assume Gateway or a dedicated IP is available on this account.

Sources:
- https://developers.cloudflare.com/workers-vpc/configuration/vpc-networks/
- https://developers.cloudflare.com/cloudflare-one/traffic-controls/egress-policies/dedicated-egress-ips/
- https://developers.cloudflare.com/cloudflare-one/traffic-controls/egress-policies/

Decision:
1. Keep Coins.ph live order submission disabled.
2. Do not whitelist Cloudflare's shared/global IP ranges; they are not dedicated to EPLER and are not a safe substitute.
3. Do not buy Enterprise, a VPS, NAT Gateway, or a static-IP proxy without the owner's explicit budget approval.
4. Ask Coins.ph whether a documented alternative exists for API-key IP restrictions, whether an approved partner connection can use an alternate authentication model, and whether a company-level FIX/REST integration is available.
5. If a paid static-IP relay is later approved, it must be a narrowly scoped egress proxy: fixed Coins.ph API hostname only, TLS validation, authenticated Worker-to-relay requests, rate limits, no general-purpose proxying, redacted logs, and independent security review.

## Maya official partner onboarding

Verified official route:
- Maya's Partner Journey says to contact the onboarding email linked on that page to gain access to Maya's platform and products. The site masks that email address behind a protected link, so use the contact link on the official page rather than guessing an address. Existing partners should contact their assigned Relationship Manager.
- Maya states onboarding begins with scoping, merchant-account creation and sandbox access, then build, sandbox test/sign-off, acceptance approval and production transition. Its published estimates range from weeks to months.
- Maya Payment V2 has a user-consent OAuth 2.0 authorization-code flow for its documented payment use case.
- The reviewed public docs do not establish a third-party API for trading a consumer's Maya Crypto holdings. Payment and remittance APIs are not a crypto trading API.

Sources:
- https://developers.maya.ph/docs/maya-partner-journey
- https://developers.maya.ph/reference/generate-connecttoken-for-payment-v2
- https://developers.maya.ph/reference/create-payment-v2-using-connect-token
- https://developers.maya.ph/reference/basic-authentication

Required partner questions:
- Is there a supported API/partner product for a customer to authorize EPLER to read Maya Crypto holdings and execute customer-authorized buy/sell orders?
- If not, which wallet/payment/remittance APIs can be integrated, and what merchant/partner entity, KYB, commercial and compliance requirements apply?
- What sandbox, scopes, transaction limits, consent, revocation, webhook and production approval processes apply?

Decision: keep Maya consumer-crypto trading disabled until Maya provides written confirmation and official product documentation for the exact capability. Do not scrape the Maya app, collect user credentials/OTP, or infer trading permission from payment API access.

## GCash / GCrypto official partner onboarding

Verified official route:
- GCash API Portal says it is currently available only to selected partner organizations; prospective access is routed through a GCash account manager.
- The official FAQ lists `api-portal-support@gcash.com` for API Portal support issues; it directs prospective partners to their GCash account manager for onboarding.
- The FAQ lists `api-portal-support@gcash.com` for portal/subscription support issues, with the assigned account manager copied.
- GCash for Business has a self-service merchant onboarding portal at https://business.gcash.com/; merchant registration alone does not imply access to the restricted API Portal.
- GCrypto is a consumer crypto service, but reviewed public information does not establish a generally available third-party API for trading a user's GCrypto portfolio.

Sources:
- https://gcash.com/business/api-portal-faqs
- https://business.gcash.com/
- https://help.gcash.com/hc/en-us/articles/47624429776025-What-is-GCrypto

Required partner questions:
- Can EPLER AI be sponsored/onboarded as an API consumer organization?
- Is a customer-authorized GCrypto/PDAX trading API available to third-party applications?
- If yes, request sandbox docs, product subscription, supported account types, scopes, authorization/consent, order endpoints, market coverage, limits, settlement, webhook and revocation requirements.
- If no, confirm which GCash business payment APIs are available and clearly separate those from GCrypto trading.

Decision: keep GCash/GCrypto trading disabled until GCash and/or PDAX confirms a supported API and partner access in writing. No personal-wallet login automation or credential scraping.

## Partner application materials to prepare

Before submitting applications, EPLER's operator must supply accurate information that cannot be invented:
- Legal applicant name and business/registration status.
- Registered business name, registration jurisdiction and number (if applicable).
- Business website or product landing page and privacy policy.
- Clear product description and intended user journey.
- Whether the request is personal account linking, business merchant payments, or a regulated financial service.
- Expected user count, transaction volumes, currencies, markets, risk controls and customer-support contact.
- Data protection/security contact and incident-response summary.

Do not claim EPLER is a licensed exchange, broker, payment institution, or financial adviser. Any API partnership remains subject to provider approval and applicable Philippine regulatory requirements.

## Implementation state

- Coins.ph adapter code is in the development branch but live execution remains fail-closed pending verified stable egress, provider approval, security review, execution-time balance/risk checks and deployment approval.
- Maya and GCash provider capability contracts remain non-trading until official API access is established.
- On 2026-12-25, an introductory API/partnership inquiry was emailed to the published Coins.ph corporate crypto contact (`crypto-business@coins.ph`) asking about official Spot API access, stable-IP alternatives, institutional onboarding, and sandbox requirements. No reply had been received at the time of this repository update.
- On 2026-12-25, an introductory API/partnership inquiry was emailed to Maya's partner onboarding contact (`business.signup@maya.ph`) asking about documented customer-authorized wallet and Maya Crypto API capabilities, partner eligibility, and sandbox access. No reply had been received at the time of this repository update.
- The initial GCash API Portal inquiry to `api-portal-support@gcash.com` bounced with SMTP `550 5.1.1` (address not found). Treat that address as unverified for future outbound mail; use the official GCash API Portal FAQ route to request an account-manager referral instead. No successful GCash inquiry or partner application has been submitted.
- These were introductory email inquiries, not formal partner applications. No legal/business claims were invented and no provider terms were accepted. Only the account holder/legal applicant can truthfully supply business information or accept provider agreements.

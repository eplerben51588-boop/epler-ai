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

The product default is a target capacity of up to three accounts per provider, subject to each provider's actual terms and API limits. The catalog and permission API share a validated list of 20 provider identifiers. A permission request can identify any catalog provider and a specific account label/ID, but creating a request does not prove that the account is connected or accessible. It remains pending until explicit approval, and access still fails closed without configured authentication, D1, official provider authorization, and an encrypted token vault.

Each eventual connection must be uniquely identified by provider plus provider-issued account ID and owner. Tokens, permission grants, task state, and disconnect operations must remain isolated to that one account. Never infer provider identity from a user-entered label. Disconnecting one account must not affect sibling accounts.

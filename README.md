# EPLER AI

EPLER AI is an Android-first personal AI assistant project. This repository currently contains the first web-based chat foundation: a Cloudflare Worker API, Workers AI streaming, and a responsive browser interface.

> **Deployment status:** Changes on the `epler-ai-foundation` branch are development work only. They have not been deployed to the live Worker.

## Current foundation

- Cloudflare Worker with a same-origin `POST /api/chat` endpoint.
- Workers AI streaming using the current `@cf/meta/llama-3.3-70b-instruct-fp8-fast` model.
- Input validation, request-size limits, server-owned system instructions, and safe JSON errors.
- `GET /api/health` endpoint for basic API availability checks.
- `POST /api/trading/risk-check` provides an authenticated, fail-closed preliminary risk screen; it checks supplied confidence, fees/slippage, risk/reward, data freshness, evidence count, balance/strategy/liquidity flags, daily loss and portfolio exposure, but it does not access exchange accounts or place orders.
- `POST /api/market/analyze` provides authenticated, analysis-only OHLCV chart analysis (EMA20/50, RSI14, ATR14, volume ratio, recent range, and basic candle-shape observations); it accepts caller-supplied candles, does not fetch live feeds, access exchange balances, or execute trades, and always returns `no_trade`.
- Responsive dark glass-style EPLER AI interface.
- Product Advertisement Media Studio at `/media-studio.html`: campaign briefs, creative-style and format presets, editable scene storyboards, local-only product image/video previews, and downloadable JSON/Markdown planning files.
- `GET /api/media/capabilities` reports which generation services are actually configured; the current implementation explicitly reports planning-only mode.
- Affiliate commerce planning in Media Studio: optional Shopee, TikTok Shop, or Lazada selection, owner-supplied HTTPS affiliate URL, a 3-minute video duration option, and draft captions/hashtags with affiliate-disclosure wording. This is a local planning/export feature only; it does not connect affiliate accounts, validate commissions, render videos, or publish posts.
- Social campaign planner at `/media-studio.html` supports durations in days, weeks, months, or years, calculates three videos per day, selects a general niche when omitted, and previews selected social platforms and suggested posting times.
- `POST /api/campaigns/plan` calculates calendar-aware campaign totals. `src/social.ts` defines a tested publish-state lifecycle that requires verified platform post IDs/permalinks before temporary-media cleanup can become eligible.
- `migrations/0003_social_campaigns.sql` defines D1 tables for campaign schedules, OAuth connection references, per-platform posts, and audit events; raw OAuth tokens are deliberately not stored in D1.
- Private media API routes are implemented behind Cloudflare Access JWT verification and optional D1/R2 bindings; they fail closed until account resources are provisioned. Uploads are not enabled in the browser yet.
- Safe text rendering using DOM `textContent` rather than injecting user or model text as HTML.
- Client-side conversation history for the current page session only.

## Current limitations

This is an early foundation, not the complete personal assistant. The Media Studio currently creates campaign plans and storyboards only; selected assets are previewed locally and are not uploaded. No AI image/video/audio provider, video renderer, provisioned private asset storage, or durable render-job execution pipeline is connected yet. Social campaign planning and the publishing/cleanup safety state machine are implemented in the development branch, but real OAuth connections, generation, durable scheduling, publishing adapters, and phone-file cleanup are not operational. The social D1 migration is not applied because the database and required Cloudflare resources have not been provisioned. The project has development foundations for owner accounts and opt-in memory APIs, browser/native voice bridging, and a user-initiated Android floating bubble. These foundations are not yet production-deployed or physically verified. Specialist agents, external web research tools, device automation, and offline models are not yet implemented. The health endpoint checks that the Worker route is responding; it does not prove that an inference request will succeed.

## Repository layout

```
public/
  index.html       Responsive chat interface
  chat.js          Browser chat and SSE stream handling
src/
  index.ts         Worker routes, validation, and Workers AI request
  types.ts         Worker environment and chat message types
docs/
  architecture.md  System boundaries and target architecture
  roadmap.md       Phased implementation plan
  security.md      Privacy and authorization rules
wrangler.jsonc     Cloudflare Worker configuration
```

## Local development

Requirements: Node.js 18+, npm, and a Cloudflare account with Workers AI enabled.

```bash
npm install
npm run cf-typegen
npm run check
npm run dev
```

The local development server uses your configured Cloudflare account for Workers AI requests and may incur usage charges. The Media Studio campaign planner can be used without a media-generation provider; actual image/video/audio generation remains disabled.

## Deployment

Deployment is intentionally paused while the foundation is being improved and tested. Do not run `npm run deploy` until the owner explicitly authorizes a release and the changes have passed validation.

## Project principles

1. Truth before confidence: never fabricate tool access, completed actions, sources, or test results.
2. Privacy before convenience: collect only what a feature needs and explain retention.
3. Approval before consequential actions: ask before publishing, deployment, payments, sending messages, deletion, or security changes.
4. Testing before release: validate code and behavior before deployment.
5. User control: memory, permissions, exports, and downloads must remain under user control.

## Cloudflare references

- [Workers](https://developers.cloudflare.com/workers/)
- [Workers AI model catalog](https://developers.cloudflare.com/workers-ai/models/)
- [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/)

- `GET /api/market/live-candles?market=crypto&symbol=BTCUSDT&timeframe=1h&limit=100` retrieves validated public Binance spot candles. For `stock`, `forex`, and `commodity`, it uses Twelve Data and requires the `TWELVEDATA_API_KEY` Worker secret. Provider coverage and plan entitlements vary; `memecoin` discovery is not yet supported.
- `POST /api/trading/backtest` runs an authenticated historical moving-average crossover simulation with configured fees/slippage and optional Monte Carlo resampling; results are research-only, not live trading.

### Virtual paper trading (simulation only)

- Apply migration `0014_paper_trading.sql` before using the paper portfolio endpoints.
- `GET /api/paper-portfolios` lists the signed-in owner's virtual portfolios.
- `POST /api/paper-portfolios` creates one with `{"label":"Practice","virtualCash":10000}` (virtual USDT only).
- `GET /api/paper-portfolios/:id` returns virtual cash, positions, and recent simulated orders.
- `POST /api/paper-portfolios/:id/orders` accepts `{"symbol":"BTCUSDT","side":"buy","quantity":0.01}` or `side:"sell"`.
- Simulated fills use the latest public Binance 1-minute candle close plus a fixed 5 bps slippage assumption and 10 bps fee. They are not executable quotes and do not model order-book depth.
- This system cannot access real exchange balances or place real orders. It is long-only and uses virtual cash exclusively.


Twelve Data API credentials are not included in source control. Create an API key directly with Twelve Data and configure it as the `TWELVEDATA_API_KEY` Worker secret only after the owner approves deployment/configuration. Free-plan request limits and supported instrument coverage apply; see [Twelve Data API documentation](https://twelvedata.com/docs/introduction/libraries).

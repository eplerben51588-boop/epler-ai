# D1 migration order and release gate

The development branch assigns one unique four-digit version to every SQL migration. The reviewed dependency order for the latest group is:

| Version | File | Dependency reason |
|---|---|---|
| 0015 | `0015_portfolio_trading.sql` | Uses existing owner and connected-account tables. |
| 0016 | `0016_scheduled_trading.sql` | Creates bounded scheduled instructions used by trading authorization records. |
| 0017 | `0017_bybit_testnet_vault.sql` | Creates the dedicated testnet credential vault. |
| 0018 | `0018_trading_authorizations.sql` | References scheduled trade instructions and connected accounts. |
| 0019 | `0019_bybit_testnet_order_intents.sql` | References the Bybit testnet credential vault. |
| 0020 | `0020_trading_authorization_audit.sql` | References trading authorizations. |
| 0021 | `0021_coinsph_order_intents.sql` | Adds Coins.ph order-intent and audit tables. |
| 0022 | `0022_market_alerts.sql` | Adds owner-scoped market alerts. |
| 0023 | `0023_market_alert_push.sql` | Adds push-delivery records for market alerts. |
| 0024 | `0024_mission_progress.sql` | References existing Mission Commander tasks. |

## Automated guard

Run `npm run check:migrations` to reject malformed names, duplicate version prefixes, gaps, and changes to the reviewed 0015–0024 dependency order. CI runs this check on every development-branch push.

## Release gate

- This change only renames migration files and adds a static validator. It does not run Wrangler migrations or change any database.
- Before any migration is applied, inspect the actual target database's migration history and back up data.
- Test the complete ordered sequence against a disposable development D1 database first.
- Confirm whether any prior environment has recorded the previous filenames; reconcile that migration history rather than blindly applying renamed migrations.
- Do not apply production migrations or deploy the Worker without the owner's separate explicit approval.

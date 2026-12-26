import { readdir } from "node:fs/promises";

const directory = new URL("../migrations/", import.meta.url);
const files = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
const seen = new Map();
const migrations = [];

for (const file of files) {
  const match = /^(\d{4})_[a-z0-9_]+\.sql$/i.exec(file);
  if (!match) {
    throw new Error(`Invalid migration filename: ${file}`);
  }
  const version = Number(match[1]);
  if (seen.has(version)) {
    throw new Error(`Duplicate migration version ${match[1]}: ${seen.get(version)} and ${file}`);
  }
  seen.set(version, file);
  migrations.push({ version, file });
}

for (let index = 0; index < migrations.length; index += 1) {
  const expected = index + 1;
  if (migrations[index].version !== expected) {
    throw new Error(`Migration sequence gap: expected ${String(expected).padStart(4, "0")}, found ${migrations[index].file}`);
  }
}

const requiredOrder = [
  "0015_portfolio_trading.sql",
  "0016_scheduled_trading.sql",
  "0017_bybit_testnet_vault.sql",
  "0018_trading_authorizations.sql",
  "0019_bybit_testnet_order_intents.sql",
  "0020_trading_authorization_audit.sql",
  "0021_coinsph_order_intents.sql",
  "0022_market_alerts.sql",
  "0023_market_alert_push.sql",
  "0024_mission_progress.sql",
  "0025_memory_vault_history.sql",
  "0026_mission_activity.sql"
];
const actualOrder = migrations.slice(14, 26).map(({ file }) => file);
if (JSON.stringify(actualOrder) !== JSON.stringify(requiredOrder)) {
  throw new Error("Migrations 0015–0026 do not match the reviewed dependency order.");
}

console.log(`Migration check passed: ${migrations.length} unique, sequential SQL migrations.`);

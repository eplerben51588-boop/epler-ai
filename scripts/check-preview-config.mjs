import fs from "node:fs";
import assert from "node:assert/strict";

function readJsonc(path) {
  const source = fs.readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return JSON.parse(source);
}

const production = readJsonc("wrangler.jsonc");
const migration = readJsonc("wrangler.preview-migrations.jsonc");
const productionDb = production.d1_databases?.find((item) => item.binding === "MEDIA_DB");
const previewDb = production.previews?.d1_databases?.find((item) => item.binding === "MEDIA_DB");
const migrationDb = migration.d1_databases?.find((item) => item.binding === "PREVIEW_DB");

assert.ok(productionDb?.database_id, "Production MEDIA_DB binding must exist.");
assert.ok(previewDb?.database_id, "Preview MEDIA_DB binding must exist.");
assert.ok(migrationDb?.database_id, "Preview migration PREVIEW_DB binding must exist.");
assert.notEqual(previewDb.database_id, productionDb.database_id, "Preview D1 must never point at production D1.");
assert.equal(previewDb.database_id, migrationDb.database_id, "Preview runtime and migration configs must target the same D1 database.");
assert.equal(previewDb.database_name, migrationDb.database_name, "Preview runtime and migration database names must match.");
assert.equal(previewDb.migrations_dir, migrationDb.migrations_dir, "Preview runtime and migration directories must match.");
assert.equal(production.previews.ai?.binding, "AI", "Preview AI binding must be declared.");
assert.equal(production.assets?.binding, "ASSETS", "Static assets must use the top-level binding inherited by Wrangler Previews.");
assert.ok(!production.previews.triggers, "Cron triggers must not be configured for Worker Previews.");

console.log("Preview configuration is isolated from production D1 and internally consistent.");

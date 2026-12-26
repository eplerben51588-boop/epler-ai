# EPLER AI Worker Preview environment

The development branch uses a dedicated Cloudflare D1 database for Worker Previews:

- Database: `epler-ai-preview`
- Database ID: `1ea45350-5155-46cd-919c-b4f0debf8970`
- Region hint: APAC
- Production database remains `epler-ai-db` and is not used by the Preview binding.

`wrangler.jsonc` maps the Preview `MEDIA_DB` binding to the isolated Preview database. The separate `wrangler.preview-migrations.jsonc` file maps `PREVIEW_DB` to that same database for migration operations.

## Apply migrations to the isolated Preview database

Only after reviewing the migration sequence and confirming the target ID above:

```sh
npx wrangler d1 migrations apply PREVIEW_DB --remote --config wrangler.preview-migrations.jsonc
```

Do not substitute the production database ID. Do not run this command against `epler-ai-db` without a separate, explicit production release approval.

## Preview limitations and safety

- Cloudflare Worker Previews do not run Cron Triggers or Queue consumers.
- Preview URLs are public by default unless protected with Cloudflare Access.
- The Preview database is newly created and must be migrated before testing routes that read or write D1.
- Production secrets and credentials are not copied into the Preview environment. Configure only non-production test secrets when required.
- Creating this database did not deploy a Worker or modify production data.

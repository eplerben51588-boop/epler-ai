# Ruflo development integration

Ruflo is an optional, open-source agent orchestration harness for the **development
workspace**. It is not an application dependency and must not run inside the
Cloudflare Worker request path.

## What this repository configures

- `.mcp.json` registers the official Ruflo MCP server for compatible MCP hosts
  such as Claude Code.
- For Codex CLI, register the same server in the local Codex configuration:

  ```sh
  codex mcp add ruflo -- npx -y ruflo@latest mcp start
  ```

- Ruflo's full project bootstrap is optional. From a trusted local checkout, run
  `npx ruflo@latest init` only after reviewing the current upstream setup and
  the files it will add.

## Prerequisites

- Node.js 20 or newer and npm 9 or newer.
- A compatible MCP host (for example, Codex CLI or Claude Code).
- Network access to retrieve the Ruflo npm package when the MCP server is first
  started.

## Cost and safety boundaries

- Ruflo's source project is MIT-licensed and the MCP launcher uses `npx`; this
  does **not** guarantee that every model/provider used by an agent is free.
- Configure only local models or provider free tiers. Do not add paid API keys,
  metered services, subscriptions, or billing-enabled providers without explicit
  approval.
- Keep secrets out of this repository. Supply credentials through the local
  host's secure environment or secret store, never commit them.
- Review agent-generated diffs and run the repository's checks before accepting
  changes. Do not let agents deploy to Cloudflare production, alter production
  data, or perform external publishing/actions without explicit approval.
- Ruflo is a developer-side tool. It does not add a runtime dependency to
  `package.json`, `package-lock.json`, or the Worker bundle, and it is not
  invoked by production traffic.

## Verification

After installing Node.js 20+ and opening this checkout in a compatible MCP
host, verify the host can start the configured `ruflo` server. Then run
`npx ruflo@latest doctor` in the local checkout and inspect the reported
checks. This repository-only configuration cannot verify a developer machine's
Node installation or launch the local MCP process remotely.

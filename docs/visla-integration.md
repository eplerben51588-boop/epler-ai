# Visla Video Maker integration for EPLER AI

## Product capability
Visla Video Maker in ChatGPT turns a brief, script, URL, PDF or document into a narrated, editable video project with scene visuals, stock footage and music. The user can revise the script before generation and open the finished project in Visla for editing/export. This is distinct from the HeyGen talking-avatar workflow and the browser-local WebM composer.

## Separate integration surfaces
1. Visla Video Maker for ChatGPT: a ChatGPT app connection that requires the user's Visla account. Its authorization is available to ChatGPT, not EPLER AI's Cloudflare Worker. Never copy or proxy ChatGPT connector credentials into EPLER AI.
2. Visla OpenAPI for EPLER AI: a separate API key and secret generated in the Visla workspace. Credentials must be held only as Worker secrets, never in Android code, browser JS, logs, chat, or exported project files.

## Free-only policy and conflicting official documentation
EPLER AI's standing owner policy is strict free-only: no paid plans, metered APIs, subscriptions, or charges.

Visla's official documentation is inconsistent:
- The public Visla API overview says API access requires Pro, Business or Enterprise, and that Free users do not have API access.
- The developer portal introduction currently says Open API access is available for all plans.
- Visla's Free plan advertises a monthly credit allotment, but this does not by itself establish that API access is available without upgrading or that generation is zero-cost.

Until Visla confirms in writing that this specific workspace's Free plan includes OpenAPI access and that requests cannot trigger charges or an upgrade, do not create credentials or call the API. Treat API integration as blocked by the free-only gate.

## Planned provider adapter
Once the Free-plan/API contradiction is resolved, add a server-side Visla provider behind the existing media-provider abstraction:
- Idea/script-to-video, webpage-to-video, document-to-video and visual-to-video where the plan supports them.
- Scene-level generation and regeneration, narration, subtitles, background music and aspect-ratio options.
- Asynchronous job status, webhook verification and idempotent event handling.
- Owner-scoped job records, per-job approval, request quotas, cost preflight and hard zero-spend guard.
- Return an editable Visla project link and verified output/download link.
- Add clear "Powered by Visla" attribution and do not white-label or resell the API. Visla's API terms require added independent value and attribution; they prohibit reselling, rebranding or presenting Visla's capabilities as EPLER's own.

## Credentials and safety
- No API key or secret is requested in chat or committed to the repository.
- If later approved, use secure Cloudflare Worker secret storage and a documented owner-managed setup flow.
- Do not deploy, create API keys, purchase credits, upgrade a Visla plan, upload source content, or generate a video as part of this PR.
- The user must approve each consequential generation/publishing action according to EPLER AI's permission model.

## Official references
- Visla ChatGPT app: https://www.visla.us/integration/chatgpt-app-integration
- Visla API overview: https://www.visla.us/visla-api
- Developer portal introduction: https://developer.visla.us/reference/introduction
- API authentication: https://developer.visla.us/reference/api-authentication
- API usage restrictions: https://support.visla.us/en/articles/8449559-api-access
- Free plan and credits: https://www.visla.us/pricing

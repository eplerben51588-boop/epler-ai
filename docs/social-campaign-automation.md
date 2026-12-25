# EPLER AI — Flexible-duration AI Video Campaigns and Social Publishing

## User-facing capability

When the owner requests an AI video campaign for any duration, EPLER AI should support **days, weeks, calendar months, or years**—for example, 3 days, 1 week, 6 months, or 1 year. The default is **three distinct videos every day** for the full requested date range. Calculate the exact total using the actual inclusive dates and calendar (including month lengths and leap years): 3 days = 9 videos; 7 days = 21 videos; 30 days = 90 videos. The owner may specify an exact start/end date or a duration relative to a selected start date. The campaign can target the owner's connected Facebook, TikTok, Threads, and Instagram accounts.

If the owner supplies a niche (for example, food), use it as the campaign's subject throughout. If no niche is supplied, propose a broad, suitable general niche and explain the proposed audience, content pillars, and rationale before production. It should not silently assume a sensitive personal attribute or make unsupported claims about what is trending. The owner can change the niche, audience, language, tone, or platforms before approving the plan.

## Campaign workflow

1. **Intake and planning** — resolve requested duration and exact date range, timezone, connected accounts, audience/region, niche (or propose a general niche), language, brand voice, content pillars, and any excluded topics.
2. **Calendar draft** — create one entry for each of three daily videos, with a distinct hook, concept, script, storyboard, caption, hashtags, CTA, target platform(s), and proposed posting time. Avoid repetitive near-duplicates.
3. **Preview and approval** — show the complete calendar, exact date range, calculated video total (three per day by default), representative previews, platform-specific versions, publishing schedule, estimated generation/storage/provider costs, and any API limitations. Require explicit owner approval before bulk generation, paid provider use, or scheduling/publishing.
4. **Batch production** — create the videos and platform-specific edits using configured, authorized providers. Use resumable, cancellable, idempotent jobs and preserve completed work if one video fails.
5. **Quality checks** — validate duration, aspect ratio, encoding, audio, captions, safe areas, spelling, claims, rights, and platform-specific constraints. Require review for flagged or uncertain content.
6. **Scheduling and publishing** — schedule to connected Facebook, TikTok, Threads, and Instagram accounts only where official/authorized APIs support the account type, media format, and requested publishing action. Use the owner's timezone and current platform requirements. If a platform does not permit the requested API publishing flow, provide a clear manual handoff rather than pretending it was posted.
7. **Verification and cleanup** — verify each post from the platform's returned publishing status/permalink before marking it published. Only after successful confirmation, remove the campaign's temporary local working copy from the phone if the owner enabled that cleanup option. Never delete the owner's original source footage or source photos as part of routine cleanup.
8. **Campaign record** — retain minimal metadata: campaign ID, planned/published/failed status, platform, post ID/permalink, timestamps, asset checksum, and cleanup result. Do not retain full media on the phone after verified publishing when temporary-file cleanup is enabled.

## Reliability and safeguards

- Model the campaign as 3 daily content slots per calendar day by default, with explicit start/end dates, requested duration, niche, timezone, platform, and account identifiers.
- Keep separate job states for generation, review, scheduled, publishing, published, failed, and cleanup. A failed post must not be marked published or have its only recoverable video copy deleted.
- Use idempotency keys and platform post IDs to prevent duplicate posts during retries.
- Respect API quotas, account eligibility, platform content rules, upload size/duration limits, and scheduling restrictions; re-check maintained platform specifications instead of hard-coding assumptions.
- Provide pause, cancel, reschedule, retry, and per-video approval controls. A campaign-level approval must show the exact accounts, number of videos, dates, and schedule being authorized.
- Estimate the cost for the full calculated campaign video total (which may be more or less than 90) and platform storage/transfer before paid generation. Require explicit approval for the total or a user-defined cap. Stop before exceeding the approved budget.
- Do not ask for or store social-media passwords. Use official OAuth/account connection flows and least-privilege scopes. Revoke access when the owner disconnects an account.
- Respect copyright, music licensing, likeness/voice consent, disclosure requirements, and platform policies. Never fabricate testimonials, endorsements, product claims, or engagement metrics.
- Do not promise reach, views, virality, or sales. Analytics-based optimization is advisory and must use actual connected data.
- Keep generated media in private storage during production. The phone should receive only previews or files explicitly requested by the owner, not every final video by default.

## Current implementation status

This document specifies a planned capability only. The repository does not currently generate rendered videos, connect social accounts, schedule posts, publish content, or delete phone files after posting. Those functions require a native Android file-management component, approved generation providers, official platform integrations, durable workflow infrastructure, security review, and end-to-end tests. No account connection, paid generation, publishing, or deletion has been performed.

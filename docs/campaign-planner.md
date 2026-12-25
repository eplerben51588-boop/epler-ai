# Flexible-duration social campaign planner

The planner accepts durations in days, weeks, calendar months, or calendar years. It calculates the exact number of calendar days and plans three video slots per day. Examples include 3 days (9 videos), 1 week (21 videos), 6 calendar months (the count depends on the start date), and 1 calendar year (365 or 366 days).

If a niche is supplied, it is retained. If omitted or blank, a broad general-interest niche is selected. Default target destinations are Facebook, TikTok, Threads, and Instagram; users may select a subset. The default time zone is Asia/Manila, and supplied IANA time zones are validated. Calendar month/year arithmetic clamps month-end dates.

## API

`POST /api/campaigns/plan` accepts JSON:
- `durationValue`: integer 1–120
- `durationUnit`: `days`, `weeks`, `months`, or `years`
- `niche`: optional text
- `startDate`: optional YYYY-MM-DD
- `timeZone`: optional IANA time-zone name
- `platforms`: optional non-empty subset of Facebook, TikTok, Threads, Instagram (lowercase IDs)

The response includes inclusive start/end dates, calendar day count, three videos per day, total video count, three suggested daily posting times, time zone, and target platforms.

## Safety boundary

This is a planning preview only. It does not generate media, connect accounts, schedule jobs, publish posts, spend money, or delete files. Actual execution requires authenticated account connections, provider integrations, durable jobs, per-platform policy checks, explicit campaign/account/schedule/budget approval, and verified post results. Temporary generated files may only be removed after successful publication; failed or ambiguous posts retain recoverable files.

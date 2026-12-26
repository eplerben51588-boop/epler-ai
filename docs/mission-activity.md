# Mission Commander activity history

Mission Commander keeps an owner-scoped, append-only timeline of plan lifecycle events.

Recorded events:
- `mission_created`: a plan was saved, including the number of planned steps.
- `approved` / `denied`: the owner made an explicit plan decision.
- `progress_updated`: the owner manually recorded completed, skipped, and total step counts.
- `cancelled`: the owner cancelled a draft or active plan record.

The event API requires the same authenticated owner who owns the mission. It returns at most the 100 most recent events for one mission. Event details intentionally exclude credentials, external service payloads, and the full mission goal or step text.

This timeline is an audit aid only. Approval and progress updates do not execute plans, grant service permissions, or trigger external actions.

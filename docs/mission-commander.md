# Mission Commander plan records

The Mission Commander MVP can draft a safe step list with Workers AI, then lets the owner review/edit and save the plan. It persists plans without pretending to execute them. The draft endpoint requires authenticated access but does not require D1 because it does not save the draft.

- Apply `0010_mission_tasks.sql` after prior migrations.
- Requires the existing Cloudflare Access identity configuration and D1 binding.
- `GET /api/missions` lists the signed-in owner's recent plans.
- `POST /api/missions` stores a goal and up to 20 plan steps in `draft` / `pending` state.
- `POST /api/missions/:uuid/approval` accepts one explicit `approved` or `denied` decision from the owner while the record is still a pending draft. The update is owner-scoped and conditional, so a second decision cannot overwrite the first.
- `POST /api/missions/:uuid/cancel` cancels an owner's draft or active plan record.
- Approval records the owner's decision only. It does not start execution, grant service permissions, or authorize external actions.
- No connected service is called, and no email, message, purchase, deployment, or publication is performed.
- Durable execution, step-level progress, retries, progress events, and verified results remain future work.

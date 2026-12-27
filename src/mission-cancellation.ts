/**
 * Cancels an owner-scoped mission and expires its outstanding step-action tickets
 * in one D1 batch. The second update is gated on the mission transition so a
 * stale/repeated cancellation cannot invalidate tickets for an active mission.
 */
export async function cancelMissionAndExpireActionTickets(
  database: D1Database,
  missionId: string,
  ownerId: string,
  now: string
): Promise<{ cancelled: boolean; expiredTicketCount: number }> {
  const results = await database.batch([
    database.prepare(
      "UPDATE mission_tasks SET status = 'cancelled', updated_at = ? WHERE mission_id = ? AND owner_id = ? AND status IN ('draft','queued','running')"
    ).bind(now, missionId, ownerId),
    database.prepare(
      "UPDATE mission_action_approvals SET status = 'expired' WHERE mission_id = ? AND owner_id = ? AND status IN ('pending','approved') AND EXISTS (SELECT 1 FROM mission_tasks WHERE mission_id = ? AND owner_id = ? AND status = 'cancelled' AND updated_at = ?) AND changes() = 1"
    ).bind(missionId, ownerId, missionId, ownerId, now)
  ]);
  const cancelled = (results[0]?.meta?.changes ?? 0) === 1;
  return {
    cancelled,
    expiredTicketCount: cancelled ? (results[1]?.meta?.changes ?? 0) : 0
  };
}

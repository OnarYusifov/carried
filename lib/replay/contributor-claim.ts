import { createHash } from "node:crypto";
import { transaction } from "./db";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function validContributorToken(token: string | null | undefined): token is string {
  return Boolean(token && /^[A-Za-z0-9_-]{40,}$/.test(token));
}

export async function claimAnonymousContributions(userId: string, contributorToken: string): Promise<void> {
  await transaction(async (client) => {
    const contributor = await client.query<{ id: string }>(
      "SELECT id FROM replay_contributors WHERE token_hash = $1 AND blocked_at IS NULL FOR UPDATE",
      [hashToken(contributorToken)],
    );
    const contributorId = contributor.rows[0]?.id;
    if (!contributorId) return;
    await client.query(
      "UPDATE replay_batches SET user_id = $1, contributor_id = NULL WHERE contributor_id = $2",
      [userId, contributorId],
    );
    await client.query(
      "UPDATE replay_uploads SET user_id = $1, contributor_id = NULL WHERE contributor_id = $2",
      [userId, contributorId],
    );
    await client.query(
      "UPDATE replay_jobs SET user_id = $1, contributor_id = NULL WHERE contributor_id = $2",
      [userId, contributorId],
    );
    await client.query(
      "UPDATE replay_contributors SET claimed_by = $1, claimed_at = now() WHERE id = $2",
      [userId, contributorId],
    );
  });
}

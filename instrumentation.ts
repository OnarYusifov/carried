/**
 * Background RR poller. Runs once per server process (the VPS process is
 * long-lived). Periodically refreshes every tracked player's mmr-history and
 * merges it into the permanent ledger, so RR is captured before it scrolls off
 * Henrik's ~10-game window — even for profiles nobody is actively viewing.
 *
 * Only runs in the Node runtime with Redis configured.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.REDIS_URL) return;

  const { pollAllPlayers } = await import("./lib/valorant");
  const hours = Math.max(1, Number(process.env.POLL_INTERVAL_HOURS || "3"));
  const run = () => {
    pollAllPlayers().catch(() => {});
  };
  setTimeout(run, 30_000); // first pass ~30s after boot
  setInterval(run, hours * 3_600_000);
}

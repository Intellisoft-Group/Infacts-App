/**
 * Optional defense-in-depth for CLI cron scripts.
 * When CRON_SECRET is set, require matching argv `--cron-secret=...` or env CRON_JOB_TOKEN.
 */
export function assertCronAllowed(argv = process.argv) {
  const expected = (process.env.CRON_SECRET || "").trim();
  if (!expected) return; // unset = open CLI on host (legacy)

  const fromArg = argv.find((a) => a.startsWith("--cron-secret="))?.slice("--cron-secret=".length);
  const fromEnv = (process.env.CRON_JOB_TOKEN || "").trim();
  const got = (fromArg || fromEnv).trim();
  if (!got || got !== expected) {
    throw new Error("CRON_SECRET mismatch — refuse to run job");
  }
}

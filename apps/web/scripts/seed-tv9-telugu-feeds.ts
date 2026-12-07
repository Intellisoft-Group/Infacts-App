/**
 * Thin alias: seed TV9 Telugu only.
 * Prefer: npm run db:seed-tv9
 */
import { spawnSync } from "child_process";
import { join } from "path";

const extra = process.argv.slice(2).filter((a) => !a.startsWith("--lang="));
const r = spawnSync(
  "npx",
  ["tsx", join(__dirname, "seed-tv9-network-feeds.ts"), "--lang=te", ...extra],
  { cwd: join(__dirname, ".."), stdio: "inherit", shell: true, env: process.env }
);
process.exit(r.status ?? 1);

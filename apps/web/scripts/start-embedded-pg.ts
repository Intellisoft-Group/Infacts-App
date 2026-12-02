import EmbeddedPostgres from "embedded-postgres";
import path from "path";
import fs from "fs";

const dataDir = path.join(process.cwd(), ".data", "pg");
fs.mkdirSync(dataDir, { recursive: true });

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "infacts",
  password: "infacts_dev",
  port: 54329,
  persistent: true,
  autoRehydrateSymlinks: true,
});

async function main() {
  const initialized = fs.existsSync(path.join(dataDir, "PG_VERSION"));
  if (!initialized) {
    console.log("Initialising embedded Postgres cluster…");
    await pg.initialise();
  }
  console.log("Starting embedded Postgres on :54329…");
  await pg.start();
  try {
    await pg.createDatabase("infacts");
  } catch {
    // already exists
  }
  console.log("Postgres ready: postgresql://infacts:infacts_dev@127.0.0.1:54329/infacts");
  console.log("Keep this process running. Ctrl+C to stop.");
  process.on("SIGINT", async () => {
    await pg.stop();
    process.exit(0);
  });
  process.on("SIGTERM", async () => {
    await pg.stop();
    process.exit(0);
  });
  await new Promise(() => {});
}

main().catch(async (e) => {
  console.error(e);
  try {
    await pg.stop();
  } catch {
    /* ignore */
  }
  process.exit(1);
});

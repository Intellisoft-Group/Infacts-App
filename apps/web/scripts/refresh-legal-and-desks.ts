/**
 * Upsert section desk authors + overwrite legal copy (infacts.net).
 *
 *   cd apps/web && npx tsx scripts/refresh-legal-and-desks.ts
 */
import { ensureSectionDesks, SECTION_DESKS } from "../src/lib/desk-authors";
import { writeLegalDefaults } from "../src/lib/settings";

async function main() {
  const desks = await ensureSectionDesks();
  console.log(
    `[desks] ${SECTION_DESKS.length} section desks ready (default=${desks.get("__default__")})`
  );
  await writeLegalDefaults();
  console.log("[legal] about / privacy / terms / contact written (infacts.net)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

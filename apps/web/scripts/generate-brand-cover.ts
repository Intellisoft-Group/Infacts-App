/**
 * Generate the 1200×675 Infacts brand cover into public/brand (and optionally media).
 *
 *   cd apps/web && npx tsx scripts/generate-brand-cover.ts
 */
import { mkdirSync, writeFileSync, existsSync } from "fs";
import { resolve } from "path";
import { buildInfactsPlaceholder } from "../src/lib/ingest/images";

async function main() {
  const outDir = resolve(process.cwd(), "public", "brand");
  mkdirSync(outDir, { recursive: true });
  const mark = resolve(outDir, "infacts-mark.png");
  const word = resolve(outDir, "infacts-wordmark-light.png");
  if (!existsSync(mark) || !existsSync(word)) {
    console.error("[brand-cover] missing inputs:", { mark: existsSync(mark), word: existsSync(word) });
    process.exit(1);
  }
  const buf = await buildInfactsPlaceholder(true);
  const out = resolve(outDir, "infacts-brand-cover.webp");
  writeFileSync(out, buf);
  // Keep Flutter package asset in sync for news-card / notification fallbacks.
  const flutterOut = resolve(process.cwd(), "..", "..", "packages", "flutter_core", "assets", "infacts-brand-cover.webp");
  try {
    writeFileSync(flutterOut, buf);
    console.log(`[brand-cover] synced ${flutterOut}`);
  } catch (e) {
    console.warn("[brand-cover] could not sync flutter_core asset", e);
  }
  console.log(`[brand-cover] wrote ${out} (${buf.length} bytes)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

import { json } from "@/lib/api";
import { ApiError, readBody, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { setSetting } from "@/lib/settings";
import { tokens } from "@/lib/tokens";

export const dynamic = "force-dynamic";

/** PUT { every?, maxPerDay?, formats? } — feed frequency + format switches (area: ads). */
export const PUT = wrap(async (req) => {
  const ctx = await requireStaff(req, "ads", "edit");
  const b = await readBody(req);
  const changed: string[] = [];

  if (b.every !== undefined) {
    const n = Math.round(Number(b.every));
    const [lo, hi] = tokens.ads.adminRange;
    if (!Number.isFinite(n) || n < lo || n > hi) throw new ApiError(`Must be between ${lo} and ${hi}`, 422);
    await setSetting("ads.oneAdEveryNCards", n);
    changed.push("ads.oneAdEveryNCards");
  }
  if (b.maxPerDay !== undefined) {
    const n = Math.round(Number(b.maxPerDay));
    if (!Number.isFinite(n) || n < 1 || n > 200) throw new ApiError("Max ads per feed page must be 1–200", 422);
    await setSetting("ads.maxPerReaderPerDay", n);
    changed.push("ads.maxPerReaderPerDay");
  }
  if (b.formats !== undefined) {
    const f = b.formats as Record<string, unknown>;
    if (!f || typeof f !== "object" || Array.isArray(f)) throw new ApiError("formats must be an object", 422);
    const clean: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(f)) {
      if (!/^[a-z0-9_]{2,40}$/i.test(k)) throw new ApiError("Invalid format key", 422);
      clean[k] = !!v;
    }
    await setSetting("ads.formats", clean);
    changed.push("ads.formats");
  }
  if (changed.length === 0) throw new ApiError("Nothing to update", 422);
  await audit(ctx, "ads:config", "ads", changed.join(","));
  return json({ ok: true, changed });
});

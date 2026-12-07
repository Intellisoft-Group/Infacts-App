import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { DEFAULT_PAY_RULES, setSetting } from "@/lib/settings";
import { tokens } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "settings", "view");
  const rows = await prisma.appSetting.findMany({ orderBy: { key: "asc" } });
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return json({
    settings: {
      "ads.oneAdEveryNCards": tokens.ads.oneAdEveryNCards,
      "pay.rules": DEFAULT_PAY_RULES,
      ...settings,
    },
  });
});

/** PUT {key, value} — validated for well-known keys. */
export const PUT = wrap(async (req) => {
  const ctx = await requireStaff(req, "settings", "edit");
  const b = await readBody(req);
  const key = typeof b.key === "string" ? b.key.trim() : "";
  if (!/^[a-z0-9_.-]{2,80}$/i.test(key)) throw new ApiError("Invalid key", 422);
  let value = b.value as Prisma.InputJsonValue;
  if (value === undefined) throw new ApiError("value required", 422);

  if (key === "ads.oneAdEveryNCards") {
    const n = Math.round(Number(value));
    const [lo, hi] = tokens.ads.adminRange;
    if (!Number.isFinite(n) || n < lo || n > hi) throw new ApiError(`Must be between ${lo} and ${hi}`, 422);
    value = n;
  }
  if (key === "pay.rules") {
    const v = value as Record<string, unknown>;
    const num = (k: string) => {
      const n = Number(v[k]);
      if (!Number.isFinite(n) || n < 0) throw new ApiError(`${k} must be a non-negative number`, 422);
      return n;
    };
    value = {
      perThousandViewsINR: num("perThousandViewsINR"),
      viewMinSeconds: num("viewMinSeconds"),
      countWindowDays: num("countWindowDays"),
      minPayoutINR: num("minPayoutINR"),
      payoutDay: String(v.payoutDay ?? "Monday"),
    };
  }
  if (
    key === "legal.about" ||
    key === "legal.privacy" ||
    key === "legal.terms" ||
    key === "legal.contact"
  ) {
    const v = value as Record<string, unknown>;
    const title = String(v.title ?? "").trim();
    const body = String(v.body ?? "").trim();
    if (title.length < 2 || body.length < 2) throw new ApiError("title and body required", 422);
    value = { title: title.slice(0, 120), body: body.slice(0, 50000) };
  }
  await setSetting(key, value);
  await audit(ctx, "settings:update", "settings", key);
  return json({ ok: true, key, value });
});

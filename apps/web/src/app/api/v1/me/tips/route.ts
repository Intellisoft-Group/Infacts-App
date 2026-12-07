import { json } from "@/lib/api";
import { wrap } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Tips feature removed from Reader — API kept as gone. */
export const GET = wrap(async () => {
  return json({ ok: false, error: "Tips are no longer available", items: [] }, 410);
});

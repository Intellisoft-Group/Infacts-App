import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { getLegalDocs } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Public legal + contact copy for the Reader app (admin-editable). */
export const GET = wrap(async () => {
  const docs = await getLegalDocs();
  return json({ docs });
});

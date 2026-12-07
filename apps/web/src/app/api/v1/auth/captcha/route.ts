import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { issueMathCaptcha } from "@/lib/math-captcha";

export const dynamic = "force-dynamic";

/** GET — { question, captchaToken } self-hosted math challenge. */
export const GET = wrap(async () => {
  return json(issueMathCaptcha());
});

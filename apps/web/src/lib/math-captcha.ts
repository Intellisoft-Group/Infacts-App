import { createHmac, randomBytes, randomInt } from "crypto";
import { safeEqual } from "./auth";
import { requireSecret } from "./secrets";

const TTL_MS = 5 * 60_000;

function secret() {
  return requireSecret("CAPTCHA_SECRET", process.env.CAPTCHA_SECRET || process.env.JWT_SECRET, {
    allowDevFallback: "dev-captcha-secret",
  });
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/**
 * Issue a short-lived math challenge.
 * Answer is NOT embedded in the token (only HMAC of nonce+exp+answer).
 */
export function issueMathCaptcha() {
  const a = randomInt(6, 19);
  const b = randomInt(2, 12);
  const op = randomInt(0, 2) === 0 ? "+" : "−";
  const answer = op === "+" ? a + b : a - b;
  const nonce = randomBytes(16).toString("base64url");
  const exp = Date.now() + TTL_MS;
  const body = `${nonce}.${exp}.${answer}`;
  const token = `${nonce}.${exp}.${sign(body)}`;
  return {
    question: `${a} ${op} ${b}`,
    captchaToken: token,
  };
}

/** Verify user answer against signed captcha token (answer never appears in the token). */
export function verifyMathCaptcha(token: string | undefined, answerRaw: string | number | undefined) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [nonce, expStr, sig] = parts;
  if (!nonce || !expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const given = typeof answerRaw === "number" ? answerRaw : Number(String(answerRaw ?? "").trim());
  if (!Number.isFinite(given)) return false;
  const expectedSig = sign(`${nonce}.${expStr}.${given}`);
  return safeEqual(sig, expectedSig);
}

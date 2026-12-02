import { authenticator } from "otplib";

authenticator.options = { window: 1 };

export function generateTotpSecret() {
  return authenticator.generateSecret();
}

export function totpUri(secret: string, email: string) {
  return authenticator.keyuri(email || "staff", "Infacts", secret);
}

export function verifyTotp(secret: string, code: string) {
  const clean = code.replace(/\D/g, "").slice(0, 8);
  if (clean.length < 6) return false;
  try {
    return authenticator.verify({ token: clean, secret });
  } catch {
    return false;
  }
}

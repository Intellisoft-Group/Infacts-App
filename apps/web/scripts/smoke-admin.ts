/** Run: npx tsx scripts/smoke-admin.ts  (dev server on :3055) — UTF-8 story create + publish + share page */
const BASE = process.env.BASE || "http://localhost:3055";

/** Solve desk math captcha from the question string (answer is no longer in the token). */
function answerFromCaptchaQuestion(question: string) {
  const m = String(question).match(/(\d+)\s*([+\-−])\s*(\d+)/);
  if (!m) throw new Error(`Could not parse captcha question: ${question}`);
  const a = Number(m[1]);
  const b = Number(m[3]);
  const op = m[2];
  return op === "+" ? a + b : a - b;
}

async function main() {
  const capRes = await fetch(`${BASE}/api/v1/auth/captcha`, { cache: "no-store" });
  const cap = await capRes.json();
  if (!capRes.ok || !cap.captchaToken || !cap.question) {
    throw new Error(`captcha failed: ${capRes.status} ${JSON.stringify(cap)}`);
  }

  const login = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      identifier: "admin@infacts.in",
      password: "Infacts@Admin1",
      captchaToken: cap.captchaToken,
      captchaAnswer: answerFromCaptchaQuestion(cap.question),
    }),
  });
  const session = await login.json();
  if (!login.ok) throw new Error(`login failed: ${login.status} ${JSON.stringify(session)}`);
  const H = { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` };
  const create = await fetch(`${BASE}/api/v1/admin/stories`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      kind: "NEWS",
      reach: "NATIONAL",
      editions: [
        { language: "en", headline: "Test post", body: "One two three four" },
        { language: "te", headline: "పరీక్ష", body: "ఇది ఒక పరీక్ష" },
        { language: "hi", headline: "परीक्षण", body: "यह एक परीक्षण है" },
      ],
      action: "publish",
    }),
  });
  const c = await create.json();
  console.log("create", create.status, c.id);
  const tooLong = await fetch(`${BASE}/api/v1/admin/stories`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({ editions: [{ language: "en", headline: "x", body: Array(61).fill("w").join(" ") }] }),
  });
  console.log("61 words ->", tooLong.status, (await tooLong.json()).error);
  const feed = await (await fetch(`${BASE}/api/v1/feed`)).json();
  const story = feed.items.find((i: { type: string; story?: { id: string } }) => i.type === "story" && i.story?.id === c.id);
  console.log("in feed", !!story, story?.story.editions.map((e: { language: string; headline: string }) => e.language + ":" + e.headline).join(" | "));
  const share = await (await fetch(`${BASE}/s/${c.id}?lang=te`)).text();
  console.log("share te title", /<title>([^<]*)<\/title>/.exec(share)?.[1]);
  const sched = await fetch(`${BASE}/api/v1/admin/stories`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      reach: "NATIONAL",
      editions: [{ language: "en", headline: "Later", body: "Soon" }],
      action: "schedule",
      scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
    }),
  });
  console.log("schedule", sched.status);
  const localNoPlace = await fetch(`${BASE}/api/v1/admin/stories`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      reach: "LOCAL",
      editions: [{ language: "en", headline: "Local", body: "Needs a place" }],
      action: "publish",
    }),
  });
  console.log("LOCAL without place ->", localNoPlace.status, (await localNoPlace.json()).error);
  const rep = await fetch(`${BASE}/api/v1/admin/r/reports`, { headers: H });
  const r = await rep.json();
  console.log("reports", rep.status, r.total);
  if (r.items?.[0]) {
    const tk = await fetch(`${BASE}/api/v1/admin/r/reports/${r.items[0].id}`, { method: "PATCH", headers: H, body: JSON.stringify({ action: "dismiss" }) });
    console.log("dismiss report", tk.status);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

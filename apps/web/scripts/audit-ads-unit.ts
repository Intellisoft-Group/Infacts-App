/**
 * DB-free unit audit for creative fold/prune/gates/serialize.
 * Usage: npx tsx scripts/audit-ads-unit.ts
 */
import {
  creativeLiveBlockReason,
  foldCreativeFromBody,
} from "../src/lib/ad-creative";
import { serializeAd } from "../src/lib/serializers";

let fails = 0;
function ok(name: string, cond: unknown) {
  if (!cond) {
    console.error("FAIL", name);
    fails += 1;
  } else {
    console.log("OK", name);
  }
}

const video = foldCreativeFromBody(
  "VIDEO",
  { videoUrl: "https://v.mp4", durationSec: 15, imageUrl: "https://p.jpg" },
  { tiles: [{ title: "x" }], phone: "1" },
);
ok("video keeps videoUrl", video?.videoUrl === "https://v.mp4");
ok("video keeps duration", video?.durationSec === 15);
ok("video keeps poster", video?.posterUrl === "https://p.jpg");
ok("video drops tiles", video?.tiles === undefined);
ok("video drops phone", video?.phone === undefined);

const card = foldCreativeFromBody(
  "SPONSORED_CARD",
  { format: "SPONSORED_CARD" },
  { videoUrl: "https://v.mp4", durationSec: 9, tiles: [1] },
);
ok("card drops videoUrl", card?.videoUrl === undefined);
ok("card drops tiles", card?.tiles === undefined);

const lead = foldCreativeFromBody(
  "LEAD_FORM",
  { leadFields: [{ key: "name", label: "Name", required: true }], thankYou: "Thx" },
  {},
);
ok("lead fields", Array.isArray(lead?.fields) && (lead!.fields as unknown[]).length >= 1);
ok("lead thankYou", lead?.thankYou === "Thx");

const statusFold = foldCreativeFromBody(
  "VIDEO",
  {},
  { videoUrl: "https://v.mp4", durationSec: 15, posterUrl: "https://p.jpg" },
);
ok("status fold keeps video", statusFold?.videoUrl === "https://v.mp4");

ok(
  "card needs image or cta",
  !!creativeLiveBlockReason("SPONSORED_CARD", null, { headline: "Hi" }),
);
ok(
  "card ok with cta",
  !creativeLiveBlockReason("SPONSORED_CARD", null, { headline: "Hi", ctaUrl: "https://x" }),
);
ok("video needs url", !!creativeLiveBlockReason("VIDEO", {}, { headline: "Hi" }));
ok(
  "video ok",
  !creativeLiveBlockReason("VIDEO", { videoUrl: "https://v" }, { headline: "Hi" }),
);
ok(
  "carousel needs 2",
  !!creativeLiveBlockReason("CAROUSEL", { tiles: [{ title: "a" }] }, { headline: "Hi" }),
);
ok(
  "carousel ok",
  !creativeLiveBlockReason("CAROUSEL", { tiles: [{ title: "a" }, { title: "b" }] }, { headline: "Hi" }),
);
ok("local needs contact", !!creativeLiveBlockReason("LOCAL_BUSINESS", {}, { headline: "Hi" }));
ok(
  "local ok phone",
  !creativeLiveBlockReason("LOCAL_BUSINESS", { phone: "9" }, { headline: "Hi" }),
);
ok("lead needs fields", !!creativeLiveBlockReason("LEAD_FORM", { fields: [] }, { headline: "Hi" }));
ok(
  "lead ok",
  !creativeLiveBlockReason(
    "LEAD_FORM",
    { fields: [{ key: "name", label: "N", required: true }] },
    { headline: "Hi" },
  ),
);

const ser = serializeAd({
  id: "1",
  headline: "H",
  body: "",
  imageUrl: null,
  ctaUrl: null,
  ctaLabel: null,
  format: "VIDEO",
  sponsor: "S",
  creative: { videoUrl: "https://v", durationSec: 15 },
});
ok("serialize duration plain", ser.duration === "15");

if (fails) {
  console.error(`RESULT FAIL ${fails}`);
  process.exit(1);
}
console.log("RESULT PASS");

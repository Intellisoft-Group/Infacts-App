/**
 * Quick sanity check: per-user KYC keys + public URL rewriting.
 *   npx tsx scripts/check-kyc-flow.ts
 */
import { bunnyKycAssetKey } from "../src/lib/ingest/asset-key";
import { publicMediaUrl } from "../src/lib/media-url";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const aFront = bunnyKycAssetKey({ userId: "userA", purpose: "kyc-front", ext: "jpg" });
const aBack = bunnyKycAssetKey({ userId: "userA", purpose: "kyc-back", ext: "jpg" });
const bFront = bunnyKycAssetKey({ userId: "userB", purpose: "kyc-selfie", ext: "jpg" });

assert(aFront.startsWith("kyc/userA/"), `expected userA folder, got ${aFront}`);
assert(aBack.startsWith("kyc/userA/"), `expected userA folder, got ${aBack}`);
assert(bFront.startsWith("kyc/userB/"), `expected userB folder, got ${bFront}`);
assert(aFront !== aBack, "same user different purposes must differ");
assert(!aFront.startsWith("kyc/userB/"), "userA must not land in userB");

const pub = publicMediaUrl(aFront);
assert(pub && pub.includes("/kyc/userA/"), `CDN URL must keep kyc/userA, got ${pub}`);
assert(!pub!.includes("/media/kyc/"), `must not double-prefix media/ on kyc keys, got ${pub}`);

const local = publicMediaUrl("/media/kyc/userA/x.jpg");
assert(local && local.includes("/media/kyc/userA/"), `local path rewrite failed: ${local}`);

console.log("kyc-flow ok");
console.log("  sample:", aFront);
console.log("  public:", pub);

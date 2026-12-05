/**
 * DB-free unit audit for Sarvam packExcerpt / thin-card / source cap.
 * Usage: npx tsx scripts/audit-summary-unit.ts
 */
import { isThinCard, packExcerpt, SARVAM_SOURCE_CHAR_DEFAULT, sourceCharCap } from "../src/lib/ingest/summary-ai";
import { summarizeTextCap } from "../src/lib/ingest/article-text";

let fails = 0;
function ok(name: string, cond: unknown) {
  if (!cond) {
    console.error("FAIL", name);
    fails += 1;
  } else {
    console.log("OK", name);
  }
}

ok("default source cap 1000", SARVAM_SOURCE_CHAR_DEFAULT === 1000);
ok("sourceCharCap default", sourceCharCap() === 1000 || process.env.SARVAM_SOURCE_CHAR_CAP);
ok("summarizeTextCap aligned", summarizeTextCap() === sourceCharCap());

const teBody =
  "విజయవాడలో పోలీసులు ఒక వ్యక్తిని విచారించారు. " +
  "తర్వాత అతన్ని అరెస్ట్ చేశారు మరియు కోర్టుకు తీసుకెళ్లారు. " +
  "నగరంలో వాతావరణం సాధారణంగా ఉంది. " +
  "మరొక వార్త ప్రకారం మార్కెట్ ధరలు పెరిగాయి.";
const tePacked = packExcerpt(teBody, 180, ["విజయవాడ"], "విజయవాడ అరెస్ట్");
ok("te pack keeps అరెస్ట్ outcome", tePacked.includes("అరెస్ట్"));
ok("te pack under cap", tePacked.length <= 180);

const hiBody =
  "दिल्ली पुलिस ने मामले की जांच शुरू की। " +
  "बाद में आरोपी को गिरफ्तार कर लिया गया। " +
  "शहर में यातायात सामान्य रहा। " +
  "बाजार में सब्जियों के भाव बढ़े।";
const hiPacked = packExcerpt(hiBody, 160, ["दिल्ली"], "दिल्ली गिरफ्तार");
ok("hi pack keeps गिरफ्तार outcome", hiPacked.includes("गिरफ्तार"));
ok("hi pack under cap", hiPacked.length <= 160);

const enBody =
  "Officials opened an inquiry in the city. " +
  "Police later arrested two suspects after a raid. " +
  "Weather remained mild. " +
  "Markets closed higher.";
const enPacked = packExcerpt(enBody, 140, ["city"], "Police arrest");
ok("en pack keeps arrest outcome", /arrest/i.test(enPacked));
ok("en pack under cap", enPacked.length <= 140);

ok("thin stub rejected", isThinCard("Hi", "Ok there."));
ok(
  "full card not thin",
  !isThinCard(
    "Vijayawada police arrest suspect after night raid",
    "Police arrested a man in Vijayawada after a late-night raid and produced him in court the next morning.",
  ),
);

if (fails) {
  console.error(`RESULT FAIL ${fails}`);
  process.exit(1);
}
console.log("RESULT PASS");

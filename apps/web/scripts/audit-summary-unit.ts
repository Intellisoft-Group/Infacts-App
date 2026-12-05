/**
 * DB-free unit audit for Sarvam packExcerpt / thin-card / source cap / body endings / fill.
 * Usage: npx tsx scripts/audit-summary-unit.ts
 */
import {
  isThinCard,
  packExcerpt,
  SARVAM_SOURCE_CHAR_DEFAULT,
  sourceCharCap,
  tryLocalCardFit,
} from "../src/lib/ingest/summary-ai";
import { summarizeTextCap } from "../src/lib/ingest/article-text";
import {
  CARD_MAX_BODY_LINES,
  CARD_MAX_HEADLINE_LINES,
  CARD_TARGET_GRAPHEMES_MIN,
  combinedGraphemeLength,
  ensureBodyMark,
  fitCardEdition,
  graphemeLength,
  MAX_CARD_GRAPHEMES,
  MAX_HEAD_GRAPHEMES,
  stripDanglingHeadlineTail,
  tidyTruncatedBody,
} from "../src/lib/card-budget";

let fails = 0;
function ok(name: string, cond: unknown) {
  if (!cond) {
    console.error("FAIL", name);
    fails += 1;
  } else {
    console.log("OK", name);
  }
}

function endsClean(body: string, lang: string) {
  const b = body.trim();
  if (!b) return false;
  if (lang === "hi") return /।["'”’»)\]\}]*$/u.test(b);
  return /[.!]["'”’»)\]\}]*$/u.test(b);
}

function noMidWordStub(body: string) {
  return !/\s[A-Za-zА-Яа-я]\s*[.।!?]["'”’»)\]\}]*$/u.test(body.trim());
}

ok("default source cap 1400", SARVAM_SOURCE_CHAR_DEFAULT === 1400);
ok("sourceCharCap default", sourceCharCap() === 1400 || !!process.env.SARVAM_SOURCE_CHAR_CAP);
ok("summarizeTextCap aligned", summarizeTextCap() === sourceCharCap());
ok("line model 3 head", CARD_MAX_HEADLINE_LINES === 3);
ok("line model 7 body", CARD_MAX_BODY_LINES === 7);
ok("head grapheme ≈ 3 lines", MAX_HEAD_GRAPHEMES === 85);
ok("fill min 300", CARD_TARGET_GRAPHEMES_MIN === 300);
ok("card max 360", MAX_CARD_GRAPHEMES === 360);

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

ok(
  "tidy drops incomplete tail",
  tidyTruncatedBody(
    "Police arrested two men after a raid. Officers also recovered weapons and cash from the",
  ) === "Police arrested two men after a raid.",
);

const longEnHead = "Vijayawada police arrest two suspects after late-night raid near market";
const longEnBody =
  "Police arrested two suspects after a late-night raid near the city market and recovered weapons from a rented room. " +
  "Officials said the pair had been planning a series of robberies across the district over several weeks and would be produced in court. " +
  "Local residents reported hearing sounds late in the night before officers arrived at the scene with additional units.";
const enFit = fitCardEdition(longEnHead, longEnBody, { language: "en", maxGraphemes: MAX_CARD_GRAPHEMES });
ok("en fit under cap", combinedGraphemeLength(enFit.headline, enFit.body) <= MAX_CARD_GRAPHEMES);
ok("en head within 3-line budget", graphemeLength(enFit.headline) <= MAX_HEAD_GRAPHEMES);
ok("en body ends clean", endsClean(enFit.body, "en"));
ok("en body no mid-word stub", noMidWordStub(enFit.body));

const longHiHead = "दिल्ली पुलिस ने देर रात छापे में दो आरोपियों को गिरफ्तार किया";
const longHiBody =
  "दिल्ली पुलिस ने देर रात छापे में दो आरोपियों को गिरफ्तार कर लिया और कमरे से हथियार बरामद किए। " +
  "अधिकारियों ने कहा कि दोनों पर जिले में कई लूट की योजना बनाने का आरोप है और उन्हें अदालत में पेश किया जाएगा। " +
  "आसपास के लोगों ने पुलिस आने से पहले रात में आवाजें सुनाई देने की बात कही।";
const hiFit = fitCardEdition(longHiHead, longHiBody, { language: "hi", maxGraphemes: MAX_CARD_GRAPHEMES });
ok("hi fit under cap", combinedGraphemeLength(hiFit.headline, hiFit.body) <= MAX_CARD_GRAPHEMES);
ok("hi head within 3-line budget", graphemeLength(hiFit.headline) <= MAX_HEAD_GRAPHEMES);
ok("hi body ends clean", endsClean(hiFit.body, "hi"));

const longTeHead = "విజయవాడ పోలీసులు రాత్రి దాడిలో ఇద్దరు నిందితులను అరెస్ట్ చేశారు";
const longTeBody =
  "విజయవాడ పోలీసులు రాత్రి దాడిలో ఇద్దరు నిందితులను అరెస్ట్ చేసి గది నుంచి ఆయుధాలు స్వాధీనం చేసుకున్నారు. " +
  "అధికారులు చెప్పిన ప్రకారం వారు జిల్లాలో దోపిడీలకు ప్లాన్ చేస్తున్నారని, వారిని కోర్టుకు తీసుకెళతామని తెలిపారు. " +
  "స్థానికులు పోలీసులు రాకముందు రాత్రి శబ్దాలు వినిపించాయని చెప్పారు.";
const teFit = fitCardEdition(longTeHead, longTeBody, { language: "te", maxGraphemes: MAX_CARD_GRAPHEMES });
ok("te fit under cap", combinedGraphemeLength(teFit.headline, teFit.body) <= MAX_CARD_GRAPHEMES);
ok("te head within 3-line budget", graphemeLength(teFit.headline) <= MAX_HEAD_GRAPHEMES);
ok("te body ends clean", endsClean(teFit.body, "te"));

const overflowTwo = fitCardEdition(
  "City police crack down on illegal gambling dens across downtown districts this week",
  "Officers raided three illegal gambling dens across downtown and seized cash and equipment. " +
    "They said the network had operated for months and more arrests were expected after reviewing CCTV and phone records from nearby shops.",
  { language: "en", maxGraphemes: 220 },
);
ok("overflow keeps sealed sentence", endsClean(overflowTwo.body, "en"));
ok("overflow under tight cap", combinedGraphemeLength(overflowTwo.headline, overflowTwo.body) <= 220);

const twoSentFit = fitCardEdition(
  "Police arrest two after market raid",
  "Police arrested two suspects after a late-night raid near the city market and recovered weapons from a rented room. " +
    "Officials said the pair would be produced in court on Monday morning.",
  { language: "en", maxGraphemes: MAX_CARD_GRAPHEMES },
);
ok(
  "two sentences stay filled",
  combinedGraphemeLength(twoSentFit.headline, twoSentFit.body) >= 200,
);
ok("two sentences end clean", endsClean(twoSentFit.body, "en"));

const thinLocal = tryLocalCardFit({
  language: "en",
  title: "Short city note",
  body: "Officials met today in the city hall about routine matters and left after an hour of talks.",
});
ok("local_fit rejects under-filled card", thinLocal === null);

ok(
  "tidy drops no-stop stub",
  tidyTruncatedBody(
    "Police questioned neighbors who reported unusual activity late into the",
  ) === "",
);
ok(
  "ensureBodyMark refuses unpunctuated stub",
  ensureBodyMark("Police questioned neighbors late into the", "en") === "",
);

const noStopFit = fitCardEdition(
  "City officials open inquiry after complaints",
  "Police questioned neighbors who reported unusual activity late into the night near the old market without filing charges yet and kept asking about visitors",
  { language: "en", maxGraphemes: 200 },
);
ok(
  "no-stop body never sealed mid-clause",
  !/into the\.$/i.test(noStopFit.body) && !/\sthe\.$/i.test(noStopFit.body),
);
ok(
  "no-stop fit body empty or clean",
  !noStopFit.body || endsClean(noStopFit.body, "en"),
);

const oneSentFit = fitCardEdition(
  "Police arrest two after raid",
  "Police arrested two suspects after a late-night raid near the city market and recovered weapons from a rented room.",
  { language: "en", maxGraphemes: MAX_CARD_GRAPHEMES },
);
ok("one sentence ends clean", endsClean(oneSentFit.body, "en"));

ok(
  "dangling headline the stripped",
  stripDanglingHeadlineTail(
    "City officials announce major infrastructure overhaul spanning multiple downtown the",
  ) === "City officials announce major infrastructure overhaul spanning multiple downtown",
);

const longHeadFit = fitCardEdition(
  "City officials announce major infrastructure overhaul spanning multiple downtown districts of the metro region this week",
  "Officials said work would begin next month after council approval.",
  { language: "en", maxGraphemes: MAX_CARD_GRAPHEMES },
);
ok(
  "long headline no dangling of/the",
  !/\b(the|a|an|of|to|in|for)\s*$/i.test(longHeadFit.headline),
);

const meaningFit = fitCardEdition(
  "City officials announce major infrastructure overhaul spanning downtown corridors",
  "City officials announced a major infrastructure overhaul spanning several downtown corridors after months of public consultation with resident groups and traders. " +
    "Contractors will begin work next month once the tender is finalized and officials said damaged stretches will be prioritized for repairs.",
  { language: "en", maxGraphemes: MAX_CARD_GRAPHEMES },
);
ok(
  "meaning keeps outcome or scored sentence",
  /contractors|begin work|tender|priorit/i.test(meaningFit.body) ||
    /overhaul|consultation/i.test(meaningFit.body),
);
ok("meaning body ends clean", endsClean(meaningFit.body, "en"));
ok(
  "meaning under cap",
  combinedGraphemeLength(meaningFit.headline, meaningFit.body) <= MAX_CARD_GRAPHEMES,
);

if (fails) {
  console.error(`RESULT FAIL ${fails}`);
  process.exit(1);
}
console.log("RESULT PASS");

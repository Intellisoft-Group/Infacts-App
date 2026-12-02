import { AccessLevel, LocationLevel, PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ADMIN_AREAS } from "../src/lib/tokens";
import { ensureSectionDesks } from "../src/lib/desk-authors";
import { writeLegalDefaults } from "../src/lib/settings";

const prisma = new PrismaClient();

const BASE_ROLES: { name: string; description: string; defaultLevel: AccessLevel }[] = [
  { name: "Super Admin", description: "Full access to all areas", defaultLevel: "FULL" },
  { name: "Editor-in-Chief", description: "Newsroom lead", defaultLevel: "FULL" },
  { name: "Managing Editor", description: "Day-to-day newsroom ops", defaultLevel: "FULL" },
  { name: "Desk Editor", description: "Edit and publish stories", defaultLevel: "EDIT" },
  { name: "Night Desk", description: "Overnight desk", defaultLevel: "EDIT" },
  { name: "Copy Editor", description: "Edit copy, limited publish", defaultLevel: "EDIT" },
  { name: "Headline Editor", description: "Headline and card copy", defaultLevel: "EDIT" },
  { name: "Reporter Staff", description: "Create posts, view queues", defaultLevel: "EDIT" },
  { name: "Field Producer", description: "Assignments and tasks", defaultLevel: "EDIT" },
  { name: "Fact Checker", description: "Standards and fact-check desk", defaultLevel: "EDIT" },
  { name: "Corrections Desk", description: "Corrections and legal holds", defaultLevel: "EDIT" },
  { name: "Community Manager", description: "Reports and grievance", defaultLevel: "EDIT" },
  { name: "Audience Editor", description: "Push and curation", defaultLevel: "EDIT" },
  { name: "Ads Manager", description: "Campaigns and advertisers", defaultLevel: "EDIT" },
  { name: "Ad Ops", description: "Campaign delivery ops", defaultLevel: "EDIT" },
  { name: "Finance", description: "Invoices and payouts", defaultLevel: "EDIT" },
  { name: "HR Admin", description: "Staff and shifts", defaultLevel: "EDIT" },
  { name: "Analyst", description: "Analytics and exports view", defaultLevel: "VIEW" },
  { name: "Data Export", description: "Exports only", defaultLevel: "VIEW" },
  { name: "Viewer", description: "Read-only newsroom access", defaultLevel: "VIEW" },
];

const DISTRICTS = [
  "Markapuram",
  "Guntur",
  "Krishna",
  "Nellore",
  "Chittoor",
  "Anantapur",
  "Kurnool",
  "Vizag",
  "East Godavari",
];

/** Expand to ~65 roles (base + district desk/reporter variants) matching design RBAC scale. */
function buildRolePresets() {
  const roles = [...BASE_ROLES];
  for (const d of DISTRICTS) {
    roles.push(
      {
        name: `District Desk — ${d}`,
        description: `Desk editor scoped to ${d}`,
        defaultLevel: "EDIT" as AccessLevel,
      },
      {
        name: `District Reporter — ${d}`,
        description: `Staff reporter for ${d}`,
        defaultLevel: "EDIT" as AccessLevel,
      },
      {
        name: `District Viewer — ${d}`,
        description: `Read-only for ${d}`,
        defaultLevel: "VIEW" as AccessLevel,
      },
      {
        name: `Stringer Coordinator — ${d}`,
        description: `Contributor tasks for ${d}`,
        defaultLevel: "EDIT" as AccessLevel,
      },
      {
        name: `Local Ads — ${d}`,
        description: `Local business ads for ${d}`,
        defaultLevel: "EDIT" as AccessLevel,
      }
    );
  }
  return roles;
}

const ROLE_PRESETS = buildRolePresets();

async function main() {
  for (const preset of ROLE_PRESETS) {
    const role = await prisma.role.upsert({
      where: { name: preset.name },
      update: { description: preset.description },
      create: { name: preset.name, description: preset.description },
    });
    for (const area of ADMIN_AREAS) {
      let level: AccessLevel = preset.defaultLevel;
      if (preset.name === "Viewer" || preset.name.startsWith("District Viewer")) level = "VIEW";
      if (preset.name === "Analyst" || preset.name === "Data Export") {
        level = ["analytics", "exports", "dashboard", "users"].includes(area) ? "VIEW" : "NONE";
      }
      if (preset.name === "Ads Manager" || preset.name === "Ad Ops" || preset.name.startsWith("Local Ads")) {
        level = ["ads", "advertisers", "analytics", "dashboard"].includes(area) ? "FULL" : "NONE";
      }
      if (preset.name === "Finance") {
        level = ["payouts", "advertisers", "analytics", "dashboard", "exports"].includes(area)
          ? "EDIT"
          : "NONE";
      }
      if (preset.name === "HR Admin") {
        if (area === "roles") level = "VIEW";
        else if (["staff", "settings", "dashboard"].includes(area)) level = "EDIT";
        else level = "NONE";
      }
      if (preset.name === "Fact Checker" || preset.name === "Corrections Desk") {
        level = ["factcheck", "forwards", "reports", "legal", "dashboard", "posts"].includes(area)
          ? "EDIT"
          : "NONE";
      }
      if (preset.name === "Community Manager") {
        level = ["grievance", "reports", "users", "dashboard"].includes(area) ? "EDIT" : "NONE";
      }
      if (preset.name === "Audience Editor") {
        level = ["push", "curation", "breaking", "dashboard", "posts"].includes(area) ? "EDIT" : "NONE";
      }
      if (preset.name.startsWith("Stringer Coordinator")) {
        level = ["reporters", "tasks", "payouts", "review", "dashboard"].includes(area) ? "EDIT" : "NONE";
      }
      if (
        preset.name === "Super Admin" ||
        preset.name === "Editor-in-Chief" ||
        preset.name === "Managing Editor"
      ) {
        level = "FULL";
      }
      // Automation is separate from settings: newsroom desk ops only (not HR/ads/finance).
      if (area === "automation") {
        if (
          preset.name === "Super Admin" ||
          preset.name === "Editor-in-Chief" ||
          preset.name === "Managing Editor"
        ) {
          level = "FULL";
        } else if (
          preset.name === "Desk Editor" ||
          preset.name === "Night Desk" ||
          preset.name.startsWith("District Desk")
        ) {
          level = "EDIT";
        } else {
          level = "NONE";
        }
      }
      await prisma.rolePermission.upsert({
        where: { roleId_area: { roleId: role.id, area } },
        update: { level },
        create: { roleId: role.id, area, level },
      });
    }
  }

  const superRole = await prisma.role.findUniqueOrThrow({ where: { name: "Super Admin" } });
  const rawPassword = (process.env.DEFAULT_ADMIN_PASSWORD || "").trim();
  const production = process.env.NODE_ENV === "production";
  if (!rawPassword || rawPassword.length < 12 || /infacts@admin1/i.test(rawPassword) || /change-me/i.test(rawPassword)) {
    if (production) {
      throw new Error(
        "DEFAULT_ADMIN_PASSWORD must be set to a strong password (12+ chars, not the old Infacts@Admin1 default)"
      );
    }
    console.warn(
      "[seed] DEFAULT_ADMIN_PASSWORD missing/weak — using local-only Infacts@Admin1. Set a strong password before any shared deploy."
    );
  }
  const passwordHash = await bcrypt.hash(rawPassword || "Infacts@Admin1", 10);
  const adminEmail = process.env.DEFAULT_ADMIN_EMAIL || "admin@infacts.in";
  const adminPhone = process.env.DEFAULT_ADMIN_PHONE || "+919999999999";

  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { kind: "STAFF", verifiedStaff: true, name: "Infacts Admin" },
    create: {
      email: adminEmail,
      phone: adminPhone,
      name: "Infacts Admin",
      kind: "STAFF",
      verifiedStaff: true,
      language: "en",
    },
  });

  await prisma.staff.upsert({
    where: { userId: adminUser.id },
    update: { roleId: superRole.id, passwordHash, active: true },
    create: {
      userId: adminUser.id,
      roleId: superRole.id,
      passwordHash,
      active: true,
    },
  });

  const categories = [
    { slug: "local", nameEn: "Local", nameTe: "స్థానికం", nameHi: "स्थानीय", nameTa: "உள்ளூர்", nameKn: "ಸ್ಥಳೀಯ" },
    { slug: "politics", nameEn: "Politics", nameTe: "రాజకీయాలు", nameHi: "राजनीति", nameTa: "அரசியல்", nameKn: "ರಾಜಕೀಯ" },
    { slug: "sports", nameEn: "Sports", nameTe: "క్రీడలు", nameHi: "खेल", nameTa: "விளையாட்டு", nameKn: "ಕ್ರೀಡೆ" },
    { slug: "jobs", nameEn: "Jobs", nameTe: "ఉద్యోగాలు", nameHi: "नौकरियां", nameTa: "வேலைவாய்ப்பு", nameKn: "ಉದ್ಯೋಗ" },
    { slug: "crime", nameEn: "Crime", nameTe: "నేరం", nameHi: "अपराध", nameTa: "குற்றம்", nameKn: "ಅಪರಾಧ" },
    { slug: "education", nameEn: "Education", nameTe: "విద్య", nameHi: "शिक्षा", nameTa: "கல்வி", nameKn: "ಶಿಕ್ಷಣ" },
    { slug: "health", nameEn: "Health", nameTe: "ఆరోగ్యం", nameHi: "स्वास्थ्य", nameTa: "சுகாதாரம்", nameKn: "ಆರೋಗ್ಯ" },
    { slug: "business", nameEn: "Business", nameTe: "వ్యాపారం", nameHi: "व्यवसाय", nameTa: "வணிகம்", nameKn: "ವ್ಯಾಪಾರ" },
    { slug: "entertainment", nameEn: "Entertainment", nameTe: "వినోదం", nameHi: "मनोरंजन", nameTa: "பொழுதுபோக்கு", nameKn: "ಮನರಂಜನೆ" },
    { slug: "science", nameEn: "Science", nameTe: "సైన్స్", nameHi: "विज्ञान", nameTa: "அறிவியல்", nameKn: "ವಿಜ್ಞಾನ" },
    { slug: "astrology", nameEn: "Astrology", nameTe: "జ్యోతిష్యం", nameHi: "ज्योतिष", nameTa: "ஜோதிடம்", nameKn: "ಜ್ಯೋತಿಷ್ಯ" },
    { slug: "lifestyle", nameEn: "Lifestyle", nameTe: "లైఫ్‌స్టైల్", nameHi: "लाइफस्टाइल", nameTa: "லைஃப்ஸ்டைல்", nameKn: "ಜೀವನಶೈಲಿ" },
    { slug: "religion", nameEn: "Religion", nameTe: "మతం", nameHi: "धर्म", nameTa: "மதம்", nameKn: "ಧರ್ಮ" },
    { slug: "travel", nameEn: "Travel", nameTe: "ప్రయాణం", nameHi: "यात्रा", nameTa: "பயணம்", nameKn: "ಪ್ರಯಾಣ" },
  ];

  for (const [i, c] of categories.entries()) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: { ...c, sortOrder: i },
      create: { ...c, sortOrder: i },
    });
  }

  const ap = await prisma.location.upsert({
    where: { id: "loc-ap" },
    update: { lat: 15.91, lng: 79.74 },
    create: {
      id: "loc-ap",
      name: "Andhra Pradesh",
      nameTe: "ఆంధ్ర ప్రదేశ్",
      nameHi: "आंध्र प्रदेश",
      level: LocationLevel.STATE,
      lat: 15.91,
      lng: 79.74,
    },
  });

  const markapuram = await prisma.location.upsert({
    where: { id: "loc-prakasam" },
    update: {
      name: "Markapuram (formerly Prakasam)",
      nameTe: "మార్కాపురం",
      nameHi: "मार्कापुरम",
      parentId: ap.id,
      lat: 15.735,
      lng: 79.27,
    },
    create: {
      id: "loc-prakasam",
      name: "Markapuram (formerly Prakasam)",
      nameTe: "మార్కాపురం",
      nameHi: "मार्कापुरम",
      level: LocationLevel.DISTRICT,
      parentId: ap.id,
      lat: 15.735,
      lng: 79.27,
    },
  });

  const bestavaripetaMandal = await prisma.location.upsert({
    where: { id: "loc-bestavaripeta" },
    update: {
      name: "Bestavaripeta Mandal",
      nameTe: "బెస్తవారిపేట మండలం",
      nameHi: "बेस्तवारिपेटा मंडल",
      parentId: markapuram.id,
      lat: 15.64,
      lng: 79.12,
    },
    create: {
      id: "loc-bestavaripeta",
      name: "Bestavaripeta Mandal",
      nameTe: "బెస్తవారిపేట మండలం",
      nameHi: "बेस्तवारिपेटा मंडल",
      level: LocationLevel.MANDAL,
      parentId: markapuram.id,
      lat: 15.64,
      lng: 79.12,
    },
  });

  const bestavaripetaTown = await prisma.location.upsert({
    where: { id: "loc-bestavaripeta-town" },
    update: {
      name: "Bestavaripeta",
      nameTe: "బెస్తవారిపేట",
      nameHi: "बेस्तवारिपेटा",
      lat: 15.63,
      lng: 79.1,
      postalCode: "523334",
      parentId: bestavaripetaMandal.id,
    },
    create: {
      id: "loc-bestavaripeta-town",
      lat: 15.63,
      lng: 79.1,
      name: "Bestavaripeta",
      nameTe: "బెస్తవారిపేట",
      nameHi: "बेस्तवारिपेटा",
      level: LocationLevel.LOCALITY,
      postalCode: "523334",
      parentId: bestavaripetaMandal.id,
    },
  });

  await prisma.location.upsert({
    where: { id: "loc-bestavaripeta-pin" },
    update: {
      name: "523334",
      postalCode: "523334",
      lat: 15.63,
      lng: 79.1,
      parentId: bestavaripetaTown.id,
    },
    create: {
      id: "loc-bestavaripeta-pin",
      name: "523334",
      postalCode: "523334",
      level: LocationLevel.PINCODE,
      lat: 15.63,
      lng: 79.1,
      parentId: bestavaripetaTown.id,
    },
  });

  await prisma.appSetting.upsert({
    where: { key: "ads.oneAdEveryNCards" },
    update: { value: 4 },
    create: { key: "ads.oneAdEveryNCards", value: 4 },
  });

  await prisma.appSetting.upsert({
    where: { key: "pay.rules" },
    update: {
      value: {
        perThousandViewsINR: 10,
        viewMinSeconds: 3,
        countWindowDays: 30,
        minPayoutINR: 100,
        payoutDay: "Monday",
      },
    },
    create: {
      key: "pay.rules",
      value: {
        perThousandViewsINR: 10,
        viewMinSeconds: 3,
        countWindowDays: 30,
        minPayoutINR: 100,
        payoutDay: "Monday",
      },
    },
  });

  const { DEFAULT_LEGAL } = await import("../src/lib/settings");
  for (const [key, doc] of Object.entries({
    "legal.about": DEFAULT_LEGAL.about,
    "legal.privacy": DEFAULT_LEGAL.privacy,
    "legal.terms": DEFAULT_LEGAL.terms,
    "legal.contact": DEFAULT_LEGAL.contact,
  })) {
    await prisma.appSetting.upsert({
      where: { key },
      update: { value: doc },
      create: { key, value: doc },
    });
  }

  await ensureSectionDesks();
  await writeLegalDefaults();

  console.log("Seed complete: admin", adminEmail, "location Bestavaripeta (no demo stories)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

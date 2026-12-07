import { prisma } from "./prisma";

/** Verified staff section desks (byline names, not personal accounts). */
export const SECTION_DESKS: Array<{ key: string; name: string; categorySlugs: string[] }> = [
  { key: "national", name: "National Desk", categorySlugs: ["politics"] },
  { key: "business", name: "Business Desk", categorySlugs: ["business"] },
  { key: "sports", name: "Sports Desk", categorySlugs: ["sports"] },
  { key: "city", name: "City Desk", categorySlugs: ["local", "crime"] },
  { key: "science", name: "Science Desk", categorySlugs: ["science"] },
  { key: "entertainment", name: "Entertainment Desk", categorySlugs: ["entertainment"] },
  { key: "health", name: "Health Desk", categorySlugs: ["health"] },
  { key: "education", name: "Education Desk", categorySlugs: ["education"] },
];

const emailFor = (key: string) => `desk.${key}@infacts.net`;

let cache: Map<string, string> | null = null;

/** Ensure section desks exist; returns categorySlug → userId (with national fallback). */
export async function ensureSectionDesks(): Promise<Map<string, string>> {
  if (cache) return cache;

  const bySlug = new Map<string, string>();
  let nationalId: string | null = null;

  for (const desk of SECTION_DESKS) {
    const email = emailFor(desk.key);
    const user = await prisma.user.upsert({
      where: { email },
      update: {
        name: desk.name,
        kind: "STAFF",
        verifiedStaff: true,
        guest: false,
      },
      create: {
        email,
        name: desk.name,
        kind: "STAFF",
        verifiedStaff: true,
        guest: false,
        language: "en",
      },
    });
    if (desk.key === "national") nationalId = user.id;
    for (const slug of desk.categorySlugs) {
      bySlug.set(slug, user.id);
    }
  }

  // Fallback desk for unmapped / null categories.
  if (!nationalId) {
    const n = await prisma.user.findUnique({ where: { email: emailFor("national") } });
    nationalId = n?.id ?? null;
  }
  if (nationalId) bySlug.set("__default__", nationalId);

  cache = bySlug;
  return bySlug;
}

export async function authorIdForCategory(categoryId: string | null | undefined): Promise<string | null> {
  const desks = await ensureSectionDesks();
  if (!categoryId) return desks.get("__default__") ?? null;
  const cat = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { slug: true },
  });
  if (!cat) return desks.get("__default__") ?? null;
  return desks.get(cat.slug) ?? desks.get("__default__") ?? null;
}

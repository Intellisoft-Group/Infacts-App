import type { Prisma } from "@prisma/client";

/** Soft categories kept in DB / desk but hidden from the public reader. */
export const READER_HIDDEN_CATEGORY_SLUGS = [
  "astrology",
  "religion",
  "lifestyle",
  "jobs",
  "travel",
] as const;

/** Stories in these categories (or with no category) stay visible; listed slugs are excluded. */
export function excludeHiddenCategories(): Prisma.StoryWhereInput {
  return {
    OR: [
      { categoryId: null },
      { category: { slug: { notIn: [...READER_HIDDEN_CATEGORY_SLUGS] } } },
    ],
  };
}

export function readerCategoryWhere(): Prisma.CategoryWhereInput {
  return {
    active: true,
    slug: { notIn: [...READER_HIDDEN_CATEGORY_SLUGS] },
  };
}

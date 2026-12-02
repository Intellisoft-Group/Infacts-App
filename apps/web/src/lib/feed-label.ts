/** Admin/app label: "Eenadu · Politics" or just section name when ungrouped. */
export function feedDisplayName(
  feed: { name: string; publisher?: { name: string } | null } | null | undefined
): string | null {
  if (!feed) return null;
  const pub = feed.publisher?.name?.trim();
  if (pub) return `${pub} · ${feed.name}`;
  return feed.name;
}

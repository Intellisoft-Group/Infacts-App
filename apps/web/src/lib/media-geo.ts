import { ancestorsOf } from "./locations";
import type { MediaGeo } from "./ingest/asset-key";

/** Resolve storage geo folders from story location + reach. */
export async function mediaGeoFromLocation(
  locationId: string | null | undefined,
  reach?: string | null
): Promise<MediaGeo> {
  if (reach === "NATIONAL" || !locationId) {
    return { country: "india", bucket: "national" };
  }

  const chain = await ancestorsOf(locationId);
  if (!chain.length) return { country: "india", bucket: "unassigned" };

  const state = chain.find((c) => c.level === "STATE");
  const district = chain.find((c) => c.level === "DISTRICT");

  if (!state && !district) {
    return { country: "india", bucket: "unassigned" };
  }

  return {
    country: "india",
    state: state?.name ?? null,
    district: district?.name ?? null,
    bucket: null,
  };
}

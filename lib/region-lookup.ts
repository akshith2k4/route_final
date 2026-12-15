import { latLngToCell } from "h3-js";
import { getCity, getCityDataset, getRegionMeta } from "./cities";
import {
  nearestRegionId,
  type HexMap,
} from "./coverage";

export type RegionLookupMethod = "zone" | "nearest";

export type RegionLookup = {
  regionId: number;
  /** Short region name, matching `hotels.region_name` and the dashboard select. */
  regionName: string;
  regionLabel: string;
  regionCode: string;
  method: RegionLookupMethod;
  insideZone: boolean;
};

/**
 * Resolves which operating region a coordinate falls into.
 *
 * The city's hex map defines the region zones (the same polygons drawn on the
 * Plan Canvas), so the check is a direct point-in-zone lookup: lat/lng → H3
 * cell → region. If the point lies outside the mapped zones, the nearest
 * region centre is used as a fallback.
 */
export async function lookupRegionForPoint(
  cityId: string,
  lat: number,
  lon: number,
): Promise<RegionLookup | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const [city, regions] = await Promise.all([
    getCity(cityId),
    getRegionMeta(cityId),
  ]);
  if (!city || regions.length === 0) return null;

  const hexMap =
    (await getCityDataset<HexMap>(cityId, "hex_map")) ?? {};

  let zoneRegionId: number | null = null;
  try {
    const cell = latLngToCell(lat, lon, city.h3Resolution);
    const mapped = hexMap[cell];
    if (
      mapped !== undefined &&
      regions.some((region) => region.id === mapped)
    ) {
      zoneRegionId = mapped;
    }
  } catch {
    zoneRegionId = null;
  }

  const region =
    zoneRegionId !== null
      ? regions.find((candidate) => candidate.id === zoneRegionId)!
      : regions.find(
          (candidate) => candidate.id === nearestRegionId(lat, lon, regions),
        ) ?? regions[0];

  return {
    regionId: region.id,
    regionName: region.short_name,
    regionLabel: region.name,
    regionCode: region.code,
    method: zoneRegionId !== null ? "zone" : "nearest",
    insideZone: zoneRegionId !== null,
  };
}

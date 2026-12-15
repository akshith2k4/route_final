import { and, asc, desc, eq } from "drizzle-orm";
import type { Hotel, RegionMeta } from "./coverage";
import { db } from "./db";
import { hotels, plans, type HotelRow } from "../db/schema";
import { clearCityCache } from "./cities";
import type { Plan } from "./plan";

export const HOTEL_DAY_PLANS = ["daily", "day1", "day2"] as const;
export type HotelDayPlan = (typeof HOTEL_DAY_PLANS)[number];

export type HotelRouteAssignment = {
  planId: string;
  planName: string;
  routeId: string;
  routeName: string;
  isManualPlan: boolean;
};

export type HotelAdminItem = {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  regionName: string;
  stopMins: number;
  /** Bags per service when this hotel runs every day. */
  loadBags: number;
  /** Bags per service when this hotel runs on Day 1 or Day 2 only. */
  alternateLoadBags: number;
  rooms: number;
  dayPlan: HotelDayPlan;
  isActive: boolean;
  /** Routes (across city plans) that currently include this hotel as a stop. */
  routeAssignments: HotelRouteAssignment[];
};

export type HotelInput = {
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  regionName: string;
  stopMins: number;
  loadBags: number;
  alternateLoadBags: number;
  rooms: number;
  dayPlan: HotelDayPlan;
};

export class HotelInputError extends Error {
  field?: keyof HotelInput;

  constructor(message: string, field?: keyof HotelInput) {
    super(message);
    this.name = "HotelInputError";
    this.field = field;
  }
}

export function isHotelDayPlan(value: unknown): value is HotelDayPlan {
  return (
    typeof value === "string" &&
    (HOTEL_DAY_PLANS as readonly string[]).includes(value)
  );
}

function toHotelAdminItem(
  row: HotelRow,
  routeAssignments: HotelRouteAssignment[] = [],
): HotelAdminItem {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    regionName: row.regionName,
    stopMins: row.stopMins,
    loadBags: row.loadBags,
    alternateLoadBags: row.alternateLoadBags,
    rooms: row.rooms,
    dayPlan: isHotelDayPlan(row.dayPlan) ? row.dayPlan : "daily",
    isActive: row.isActive,
    routeAssignments,
  };
}

async function getRouteAssignmentsByHotel(
  cityId: string,
): Promise<Map<string, HotelRouteAssignment[]>> {
  const planRows = await db
    .select({ id: plans.id, name: plans.name, data: plans.data })
    .from(plans)
    .where(eq(plans.cityId, cityId))
    .orderBy(desc(plans.updatedAt));

  const byHotel = new Map<string, HotelRouteAssignment[]>();
  for (const row of planRows) {
    const plan = row.data as Plan | null;
    if (!plan || !Array.isArray(plan.routes)) continue;
    for (const route of plan.routes) {
      if (!Array.isArray(route.stops)) continue;
      for (const stop of route.stops) {
        if (!stop?.hotel_id) continue;
        const list = byHotel.get(stop.hotel_id) ?? [];
        if (
          list.some(
            (entry) =>
              entry.planId === row.id && entry.routeId === route.route_id,
          )
        ) {
          continue;
        }
        list.push({
          planId: row.id,
          planName: row.name,
          routeId: route.route_id,
          routeName: route.name,
          isManualPlan: row.id === "manual-current",
        });
        byHotel.set(stop.hotel_id, list);
      }
    }
  }
  return byHotel;
}

export async function getHotelRows(cityId: string): Promise<HotelRow[]> {
  return db
    .select()
    .from(hotels)
    .where(and(eq(hotels.isActive, true), eq(hotels.cityId, cityId)))
    .orderBy(asc(hotels.name));
}

export async function getHotelAdminItems(
  cityId: string,
): Promise<HotelAdminItem[]> {
  const [rows, assignments] = await Promise.all([
    db
      .select()
      .from(hotels)
      .where(eq(hotels.cityId, cityId))
      .orderBy(asc(hotels.name)),
    getRouteAssignmentsByHotel(cityId),
  ]);
  return rows.map((row) =>
    toHotelAdminItem(row, assignments.get(row.id) ?? []),
  );
}

/**
 * Maps DB hotels into the numeric-region shape used by the coverage map.
 * region_name is stored as the region's short display name.
 */
export async function getCoverageHotels(
  cityId: string,
  regions: RegionMeta[],
): Promise<Hotel[]> {
  const rows = await getHotelRows(cityId);
  const regionIdByName = new Map<string, number>();

  for (const region of regions) {
    regionIdByName.set(region.short_name, region.id);
    regionIdByName.set(region.name, region.id);
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    lat: row.latitude,
    lon: row.longitude,
    region: regionIdByName.get(row.regionName) ?? 0,
    stop_mins: row.stopMins,
    load: row.dayPlan === "daily" ? row.loadBags : row.alternateLoadBags,
  }));
}

function requiredString(value: unknown, label: string, maxLength: number) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new HotelInputError(`${label} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new HotelInputError(`${label} must be ${maxLength} characters or less.`);
  }
  return trimmed;
}

function requiredNumber(value: unknown, label: string) {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(number)) {
    throw new HotelInputError(`${label} must be a number.`);
  }
  return number;
}

function requiredInteger(value: unknown, label: string) {
  const number = requiredNumber(value, label);
  if (!Number.isInteger(number) || number < 0) {
    throw new HotelInputError(`${label} must be a whole number of 0 or more.`);
  }
  return number;
}

export function parseHotelInput(value: unknown): HotelInput {
  if (!value || typeof value !== "object") {
    throw new HotelInputError("Invalid hotel data.");
  }

  const candidate = value as Record<string, unknown>;
  const name = requiredString(candidate.name, "Hotel name", 120);
  const latitude = requiredNumber(candidate.latitude, "Latitude");
  const longitude = requiredNumber(candidate.longitude, "Longitude");
  const regionName = requiredString(candidate.regionName, "Region", 120);
  const stopMins = requiredInteger(candidate.stopMins, "Stop minutes");
  const loadBags = requiredInteger(
    candidate.loadBags ?? candidate.dailyLoadBags,
    "Daily bags",
  );
  const alternateLoadBags = requiredInteger(
    candidate.alternateLoadBags ?? candidate.loadBags ?? candidate.dailyLoadBags,
    "Alternate-day bags",
  );
  const rooms = requiredInteger(candidate.rooms, "Rooms");
  const dayPlan = candidate.dayPlan;

  if (latitude < -90 || latitude > 90) {
    throw new HotelInputError("Latitude must be between -90 and 90.");
  }
  if (longitude < -180 || longitude > 180) {
    throw new HotelInputError("Longitude must be between -180 and 180.");
  }
  if (!isHotelDayPlan(dayPlan)) {
    throw new HotelInputError("Choose Daily, Day 1 or Day 2.");
  }

  let address: string | null = null;
  if (candidate.address !== undefined && candidate.address !== null) {
    if (typeof candidate.address !== "string") {
      throw new HotelInputError("Address must be text.");
    }
    const trimmed = candidate.address.trim();
    if (trimmed.length > 300) {
      throw new HotelInputError("Address must be 300 characters or less.");
    }
    address = trimmed.length > 0 ? trimmed : null;
  }

  return {
    name,
    address,
    latitude,
    longitude,
    regionName,
    stopMins,
    loadBags,
    alternateLoadBags,
    rooms,
    dayPlan,
  };
}

function slugifyHotelName(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "hotel"
  );
}

async function nextHotelId(cityId: string, name: string): Promise<string> {
  const base = slugifyHotelName(name);
  let candidate = base;
  let suffix = 2;

  while (true) {
    const [existing] = await db
      .select({ id: hotels.id })
      .from(hotels)
      .where(and(eq(hotels.cityId, cityId), eq(hotels.id, candidate)))
      .limit(1);
    if (!existing) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

export async function createHotel(
  cityId: string,
  input: HotelInput,
): Promise<HotelAdminItem> {
  const id = await nextHotelId(cityId, input.name);
  const [row] = await db
    .insert(hotels)
    .values({
      cityId,
      id,
      ...input,
    })
    .returning();

  clearCityCache(cityId);
  return toHotelAdminItem(row, []);
}

export async function updateHotel(
  cityId: string,
  id: string,
  input: HotelInput,
): Promise<HotelAdminItem | null> {
  const [row] = await db
    .update(hotels)
    .set({
      ...input,
      updatedAt: new Date(),
    })
    .where(and(eq(hotels.cityId, cityId), eq(hotels.id, id)))
    .returning();

  if (!row) return null;
  clearCityCache(cityId);
  const assignments = await getRouteAssignmentsByHotel(cityId);
  return toHotelAdminItem(row, assignments.get(id) ?? []);
}

export async function deleteHotel(
  cityId: string,
  id: string,
): Promise<boolean> {
  const [row] = await db
    .delete(hotels)
    .where(and(eq(hotels.cityId, cityId), eq(hotels.id, id)))
    .returning({ id: hotels.id });

  if (row) {
    clearCityCache(cityId);
  }
  return Boolean(row);
}

import {
  routeDayBags,
  type CapacityBlockDay,
  type Plan,
  type PlanDay,
  type PlanRoute,
  type PlanView,
} from "../../lib/plan";


export type SaveState = "saved" | "saving" | "error";

export type DropTarget = {
  routeId: string;
  index: number | null;
};

export type DragState = {
  hotelId: string;
  /** Route the stop is dragged from, or null when dragged from the unassigned tray. */
  sourceRouteId: string | null;
};

/** A hotel shown in the collapsible "Not on any route" tray on the route board. */
export type UnassignedHotel = {
  hotelId: string;
  name: string;
  regionName: string | null;
  days: PlanDay[];
  /** Effective bags per visit for the assigned day(s). */
  loadBags: number;
  rooms: number;
  lat: number;
  lon: number;
  serviceMins: number;
  source: "plan" | "master";
};

export type Toast = {
  message: string;
  tone: "info" | "error";
};

export function shortRouteName(name: string): string {
  return name.replace(/\s*\(ID:[^)]*\)\s*$/, "").trim();
}

export function routeSignature(route: PlanRoute): string {
  return [
    route.depot_id ?? "",
    route.laundry_id ?? "",
    ...route.stops.map(
      (stop) =>
        `${stop.hotel_id}@${stop.lat.toFixed(5)},${stop.lon.toFixed(5)}`,
    ),
  ].join("|");
}

export function changedRouteIds(previous: Plan, next: Plan): string[] {
  const ids = new Set([
    ...previous.routes.map((route) => route.route_id),
    ...next.routes.map((route) => route.route_id),
  ]);

  return [...ids].filter((id) => {
    const before = previous.routes.find((route) => route.route_id === id);
    const after = next.routes.find((route) => route.route_id === id);
    if (!before || !after) return true;
    return routeSignature(before) !== routeSignature(after);
  });
}

export function capacityTone(bags: number, route: PlanRoute): "ok" | "warn" | "over" {
  if (bags > route.nominal_cap) return "over";
  if (bags > route.max_load) return "warn";
  return "ok";
}

/** Human-readable capacity warning, e.g. "Day 1 46/40 bags (+6 over)". */
export function capacityBlockLabel(blocks: CapacityBlockDay[]): string {
  return blocks
    .map(
      (block) =>
        `${block.day === "day1" ? "Day 1" : "Day 2"} ${block.projected}/${block.limit} bags (+${block.over} over)`,
    )
    .join(" · ");
}

/** Warning when a route's current day loads already exceed its vehicle limit. */
export function routeCapacityWarning(
  route: PlanRoute,
  hasVehicle: boolean,
): string | null {
  if (!hasVehicle) return null;
  const dayBags = routeDayBags(route);
  const over = (["day1", "day2"] as const)
    .filter((day) => dayBags[day] > route.nominal_cap)
    .map(
      (day) =>
        `${day === "day1" ? "Day 1" : "Day 2"} ${dayBags[day]}/${route.nominal_cap} (+${
          dayBags[day] - route.nominal_cap
        } over)`,
    );
  return over.length > 0 ? over.join(" · ") : null;
}

export const ROUTE_WARNING_CODES = new Set([
  "over_nominal_capacity",
  "over_safe_capacity",
  "shift_overrun",
]);

export const DAY_VIEW_OPTIONS: { key: PlanView; label: string }[] = [
  { key: "all", label: "All" },
  { key: "daily", label: "Daily" },
  { key: "day1", label: "Day 1" },
  { key: "day2", label: "Day 2" },
];

export function formatKm(value: number): string {
  return `${value.toFixed(1)} km`;
}

export function formatBags(value: number): string {
  return `${value} bag${value === 1 ? "" : "s"}`;
}

export function formatRooms(value: number): string {
  return `${value} room${value === 1 ? "" : "s"}`;
}

export function formatDays(days: PlanDay[]): string {
  if (days.length === 2) return "Both days";
  return days[0] === "day1" ? "Day 1" : "Day 2";
}


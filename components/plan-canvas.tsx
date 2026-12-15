"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import PlanAddHotelsDialog, {
  type AddHotelSelection,
} from "./plan-add-hotels-dialog";
import PlanCreateRouteDialog from "./plan-create-route-dialog";
import PlanNewFacilityDialog from "./plan-new-facility-dialog";
import { type PlanCanvasMapHandle } from "./plan-canvas-map";
import { PlanHeader } from "./plan/plan-header";
import { PlanSidebar } from "./plan/plan-sidebar";
import { PlanMapStage } from "./plan/plan-map-stage";
import { PlanInspector } from "./plan/plan-inspector";
import { PlanSaveAsDialog } from "./plan/plan-save-as-dialog";
import { PlanToast } from "./plan/plan-toast";
import { workspace } from "./ui/plan-styles";
import {
  changedRouteIds,
  formatBags,
  formatDays,
  formatKm,
  formatRooms,
  routeCapacityWarning,
  routeSignature,
  shortRouteName,
  type DragState,
  type DropTarget,
  type SaveState,
  type Toast,
  type UnassignedHotel,
} from "./plan/plan-types";
import type { HexMap, RegionMeta } from "../lib/coverage";
import type { FacilityAdminItem, FacilityInput } from "../lib/facilities";
import type { HotelAdminItem } from "../lib/hotels";
import type { PlanSummary } from "../lib/plan-store";
import {
  addNewHotelToRoute,
  addStopsToRoute,
  assignUnassignedStop,
  assignVehicleToRoute,
  assignVehicleToRouteFromMaster,
  type PlanVehicle,
  computePlan,
  createRoute,
  deleteRoute,
  depotLabel,
  filterPlanForView,
  findRoute,
  findStop,
  getPlanDepots,
  getPlanLaundries,
  getPlanVehicles,
  moveStop,
  normalizeStopDays,
  optimizeRouteOrder,
  reassignRouteDepot,
  reorderStops,
  resolveLaundry,
  resolveVehicle,
  routeDepot,
  routeDepotId,
  routesUsingVehicle,
  setRouteLaundry,
  setStopDays,
  sortVehicles,
  unassignStop,
  stopIsDaily,
  stopRunsOnDay,
  type Plan,
  type PlanDay,
  type PlanDepot,
  type PlanIssue,
  type PlanLaundry,
  type PlanRoute,
  type PlanStop,
  type PlanView,
  type NewHotelInput,
  type TravelMatrix,
} from "../lib/plan";

const OSRM_BASE_URL = "https://router.project-osrm.org";

function masterHotelToInput(
  hotel: HotelAdminItem,
  regions: RegionMeta[],
): NewHotelInput {
  const days: PlanDay[] =
    hotel.dayPlan === "daily"
      ? ["day1", "day2"]
      : hotel.dayPlan === "day1"
        ? ["day1"]
        : ["day2"];
  const effectiveBags =
    days.length === 2 ? hotel.loadBags : hotel.alternateLoadBags;
  const region =
    regions.find(
      (candidate) =>
        candidate.short_name === hotel.regionName ||
        candidate.name === hotel.regionName,
    )?.id ?? 0;
  return {
    id: hotel.id,
    name: hotel.name,
    address: hotel.address,
    lat: hotel.latitude,
    lon: hotel.longitude,
    region,
    service_mins: hotel.stopMins,
    load_bags: effectiveBags,
    daily_load_bags: hotel.loadBags,
    alternate_load_bags: hotel.alternateLoadBags,
    rooms: hotel.rooms,
    days,
  };
}

function pointToSegmentKm(
  lat: number,
  lon: number,
  a: [number, number],
  b: [number, number],
): number {
  const toXY = (la: number, lo: number): [number, number] => [
    (lo - lon) * 111.32 * Math.cos((lat * Math.PI) / 180),
    (la - lat) * 110.57,
  ];
  const [ax, ay] = toXY(a[0], a[1]);
  const [bx, by] = toXY(b[0], b[1]);
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq > 0 ? -(ax * dx + ay * dy) / lengthSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + dx * t, ay + dy * t);
}

/** A stored geometry is reusable only when it still passes near every stop
 * (and depot/laundry) of the current route; otherwise it's stale. */
function routeGeometryMatchesPlan(
  plan: Plan,
  route: PlanRoute,
  geometry: [number, number][] | undefined,
): boolean {
  if (!geometry || geometry.length < 2) return false;
  const depot = routeDepot(plan, route);
  const laundry = resolveLaundry(plan, route);
  const waypoints = [
    { lat: depot.lat, lon: depot.lon },
    ...route.stops.map((stop) => ({ lat: stop.lat, lon: stop.lon })),
    ...(laundry ? [{ lat: laundry.lat, lon: laundry.lon }] : []),
  ];
  for (const point of waypoints) {
    let closest = Number.POSITIVE_INFINITY;
    for (let i = 1; i < geometry.length; i += 1) {
      closest = Math.min(
        closest,
        pointToSegmentKm(point.lat, point.lon, geometry[i - 1], geometry[i]),
      );
      if (closest <= 0.45) break;
    }
    if (closest > 0.45) return false;
  }
  return true;
}

type PlanCanvasProps = {
  cityId: string;
  cityName: string;
  cities: { id: string; name: string }[];
  cityCenter: { lat: number; lon: number };
  defaultZoom: number;
  minZoom: number;
  maxZoom: number;
  initialPlan: Plan;
  initialPlanId: string;
  initialPlans: PlanSummary[];
  initialVersion: number;
  baselinePlan: Plan;
  matrix: TravelMatrix;
  regions: RegionMeta[];
  hexMap: HexMap;
  initialGeometries: Record<string, [number, number][]>;
  masterHotels: HotelAdminItem[];
};

export default function PlanCanvas({
  cityId,
  cityName,
  cities,
  cityCenter,
  defaultZoom,
  minZoom,
  maxZoom,
  initialPlan,
  initialPlanId,
  initialPlans,
  initialVersion,
  baselinePlan,
  matrix,
  regions,
  hexMap,
  initialGeometries,
  masterHotels,
}: PlanCanvasProps) {
  const [plan, setPlan] = useState<Plan>(initialPlan);
  const [currentPlanId, setCurrentPlanId] = useState(initialPlanId);
  const [planList, setPlanList] = useState<PlanSummary[]>(initialPlans);
  const [planSwitching, setPlanSwitching] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [history, setHistory] = useState<Plan[]>([]);
  const [future, setFuture] = useState<Plan[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(
    initialPlan.routes[0]?.route_id ?? null,
  );
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedUnassignedId, setSelectedUnassignedId] = useState<
    string | null
  >(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [geometries, setGeometries] = useState<
    Record<string, [number, number][]>
  >(() => {
    const initialView = filterPlanForView(initialPlan, "all");
    const valid: Record<string, [number, number][]> = {};
    for (const route of initialView.routes) {
      const stored = initialGeometries[route.route_id];
      if (
        route.stops.length > 0 &&
        routeGeometryMatchesPlan(initialView, route, stored)
      ) {
        valid[route.route_id] = stored;
      }
    }
    return valid;
  });
  const geometriesRef = useRef(geometries);
  useEffect(() => {
    geometriesRef.current = geometries;
  }, [geometries]);
  const [updatingRoutes, setUpdatingRoutes] = useState<Set<string>>(
    () => new Set(),
  );
  const [toast, setToast] = useState<Toast | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [remoteUpdate, setRemoteUpdate] = useState(false);
  const [view, setView] = useState<PlanView>("all");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [createRouteOpen, setCreateRouteOpen] = useState(false);
  const [addHotelsOpen, setAddHotelsOpen] = useState(false);
  const [newFacilityOpen, setNewFacilityOpen] = useState(false);
  const [facilityRole, setFacilityRole] = useState<"warehouse" | "laundry">("warehouse");

  const viewPlan = useMemo(
    () => filterPlanForView(plan, view),
    [plan, view],
  );
  const planRef = useRef(plan);
  const viewPlanRef = useRef(viewPlan);
  const mapRef = useRef<PlanCanvasMapHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const previousViewPlanRef = useRef(viewPlan);
  const initialGeometryCheckedRef = useRef(false);
  const versionRef = useRef(initialVersion);
  const lastSavedPlanRef = useRef(initialPlan);
  const firstPlanEffectRef = useRef(true);

  useEffect(() => {
    planRef.current = plan;
  }, [plan]);

  useEffect(() => {
    viewPlanRef.current = viewPlan;
  }, [viewPlan]);

  const computation = useMemo(
    () => computePlan(viewPlan, matrix),
    [viewPlan, matrix],
  );
  const day1Plan = useMemo(
    () => filterPlanForView(plan, "day1"),
    [plan],
  );
  const day2Plan = useMemo(
    () => filterPlanForView(plan, "day2"),
    [plan],
  );
  const day1Computation = useMemo(
    () => computePlan(day1Plan, matrix),
    [day1Plan, matrix],
  );
  const day2Computation = useMemo(
    () => computePlan(day2Plan, matrix),
    [day2Plan, matrix],
  );
  const depots = useMemo(() => getPlanDepots(plan), [plan]);
  const laundries = useMemo(() => getPlanLaundries(plan), [plan]);
  const [masterVehicles, setMasterVehicles] = useState<PlanVehicle[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/${cityId}/vehicles`);
        const data = (await response.json().catch(() => null)) as
          | {
              vehicles?: {
                id: string;
                name: string;
                realCapacity: number;
                safeCapacity: number;
                color: string;
                isActive: boolean;
              }[];
            }
          | null;
        if (cancelled || !data?.vehicles) return;
        setMasterVehicles(
          data.vehicles
            .filter((vehicle) => vehicle.isActive)
            .map((vehicle) => ({
              id: vehicle.id,
              name: vehicle.name,
              nominal_cap: vehicle.realCapacity,
              max_load: vehicle.safeCapacity,
              color: vehicle.color,
            })),
        );
      } catch {
        // Plan vehicles remain available if the master list cannot load.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cityId]);

  // Master vehicles are the source of truth; plan-only vehicles still show.
  const vehicles = useMemo(() => {
    const byId = new Map(
      getPlanVehicles(plan).map((vehicle) => [vehicle.id, vehicle] as const),
    );
    for (const vehicle of masterVehicles) byId.set(vehicle.id, vehicle);
    return sortVehicles([...byId.values()]);
  }, [masterVehicles, plan]);
  const usedVehicleIds = useMemo(
    () =>
      vehicles
        .filter((vehicle) => routesUsingVehicle(plan, vehicle.id).length > 0)
        .map((vehicle) => vehicle.id),
    [plan, vehicles],
  );
  const computedById = useMemo(
    () =>
      new Map(
        computation.routes.map((route) => [route.route_id, route]),
      ),
    [computation.routes],
  );
  const day1ById = useMemo(
    () =>
      new Map(
        day1Computation.routes.map((route) => [route.route_id, route]),
      ),
    [day1Computation.routes],
  );
  const day2ById = useMemo(
    () =>
      new Map(
        day2Computation.routes.map((route) => [route.route_id, route]),
      ),
    [day2Computation.routes],
  );
  const unassignedHotels = useMemo<UnassignedHotel[]>(() => {
    const assignedIds = new Set(
      plan.routes.flatMap((route) => route.stops.map((stop) => stop.hotel_id)),
    );
    const regionNameById = new Map(
      regions.map((region) => [region.id, region.short_name]),
    );
    const masterById = new Map(masterHotels.map((hotel) => [hotel.id, hotel]));
    const seen = new Set<string>();
    const entries: UnassignedHotel[] = [];

    const addMaster = (hotel: HotelAdminItem) => {
      const days: PlanDay[] =
        hotel.dayPlan === "daily"
          ? ["day1", "day2"]
          : hotel.dayPlan === "day1"
            ? ["day1"]
            : ["day2"];
      entries.push({
        hotelId: hotel.id,
        name: hotel.name,
        regionName: hotel.regionName,
        days,
        loadBags: days.length === 2 ? hotel.loadBags : hotel.alternateLoadBags,
        rooms: hotel.rooms,
        lat: hotel.latitude,
        lon: hotel.longitude,
        serviceMins: hotel.stopMins,
        source: "master",
      });
    };

    for (const stop of plan.unassigned_stops ?? []) {
      if (assignedIds.has(stop.hotel_id) || seen.has(stop.hotel_id)) continue;
      seen.add(stop.hotel_id);
      entries.push({
        hotelId: stop.hotel_id,
        name: stop.name,
        regionName: regionNameById.get(stop.region) ?? null,
        days: normalizeStopDays(stop),
        loadBags: stop.load_bags,
        rooms: stop.rooms ?? 0,
        lat: stop.lat,
        lon: stop.lon,
        serviceMins: stop.service_mins,
        source: "plan",
      });
    }

    for (const id of plan.unassigned_hotel_ids ?? []) {
      if (assignedIds.has(id) || seen.has(id)) continue;
      const hotel = masterById.get(id);
      if (!hotel) continue;
      seen.add(id);
      addMaster(hotel);
    }

    for (const hotel of masterHotels) {
      if (!hotel.isActive || assignedIds.has(hotel.id) || seen.has(hotel.id)) {
        continue;
      }
      seen.add(hotel.id);
      addMaster(hotel);
    }

    return entries.sort((a, b) =>
      a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
    );
  }, [plan, masterHotels, regions]);

  const selectedRoute =
    viewPlan.routes.find((route) => route.route_id === selectedRouteId) ??
    null;
  const selectedComputed = selectedRouteId
    ? computedById.get(selectedRouteId) ?? null
    : null;
  const selectedDay1 = selectedRouteId
    ? day1ById.get(selectedRouteId) ?? null
    : null;
  const selectedDay2 = selectedRouteId
    ? day2ById.get(selectedRouteId) ?? null
    : null;
  const selectedUnassignedHotel =
    unassignedHotels.find(
      (hotel) => hotel.hotelId === selectedUnassignedId,
    ) ?? null;
  const selectedLaundry =
    selectedRoute === null ? null : resolveLaundry(plan, selectedRoute);
  const selectedVehicle =
    selectedRoute === null ? null : resolveVehicle(plan, selectedRoute);
  const otherRoutesOnVehicle =
    selectedVehicle === null
      ? []
      : routesUsingVehicle(plan, selectedVehicle.id).filter(
          (route) => route.route_id !== selectedRoute?.route_id,
        );
  const selectedStop =
    selectedRoute?.stops.find((stop) => stop.hotel_id === selectedStopId) ??
    null;
  const selectedComputedStop =
    selectedComputed?.stops.find(
      (stop) => stop.hotel_id === selectedStopId,
    ) ?? null;
  const selectedStopIndex =
    selectedRoute && selectedStopId
      ? selectedRoute.stops.findIndex(
          (stop) => stop.hotel_id === selectedStopId,
        )
      : -1;

  const viewCounts = useMemo(() => {
    const stops = plan.routes.flatMap((route) => route.stops);
    return {
      all: stops.length,
      daily: stops.filter((stop) => stopIsDaily(stop)).length,
      day1: stops.filter((stop) => stopRunsOnDay(stop, "day1")).length,
      day2: stops.filter((stop) => stopRunsOnDay(stop, "day2")).length,
    };
  }, [plan]);

  const viewLabel =
    view === "all"
      ? "All hotels"
      : view === "daily"
        ? "Daily core"
        : view === "day1"
          ? "Day 1"
          : "Day 2";
  const isAllView = view === "all";
  const isDailyView = view === "daily";
  const isDayView = view === "day1" || view === "day2";

  const viewIssues = useMemo<PlanIssue[]>(() => {
    const planLevelCodes = new Set([
      "no_vehicle",
      "vehicle_double_booked",
      "unassigned_hotels",
    ]);
    const tagDay = (issues: PlanIssue[], day: PlanDay): PlanIssue[] =>
      issues
        .filter((issue) => !planLevelCodes.has(issue.code))
        .map((issue) => ({
          ...issue,
          day,
          message: `${day === "day1" ? "Day 1" : "Day 2"} · ${issue.message}`,
        }));
    const planLevel = day1Computation.issues.filter((issue) =>
      planLevelCodes.has(issue.code),
    );

    if (view === "daily") return planLevel;
    if (view === "day1" || view === "day2") return computation.issues;

    return [
      ...tagDay(day1Computation.issues, "day1"),
      ...tagDay(day2Computation.issues, "day2"),
      ...planLevel,
    ];
  }, [
    computation.issues,
    day1Computation.issues,
    day2Computation.issues,
    view,
  ]);

  const issuesByRoute = useMemo(() => {
    const map = new Map<string, PlanIssue[]>();
    for (const issue of viewIssues) {
      if (!issue.route_id) continue;
      const list = map.get(issue.route_id) ?? [];
      list.push(issue);
      map.set(issue.route_id, list);
    }
    return map;
  }, [viewIssues]);

  const notify = useCallback(
    (message: string, tone: Toast["tone"] = "info") => {
      setToast({ message, tone });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(
        () => setToast(null),
        tone === "error" ? 5600 : 3800,
      );
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshPlan = useCallback(
    async (silent = false) => {
      const dirty = planRef.current !== lastSavedPlanRef.current;
      if (silent && dirty) return;
      if (
        !silent &&
        dirty &&
        !window.confirm(
          "Discard your unsaved local changes and load the latest plan?",
        )
      ) {
        return;
      }

      try {
        const [response, listResponse] = await Promise.all([
          fetch(`/api/${cityId}/plans/${currentPlanId}`, { cache: "no-store" }),
          fetch(`/api/${cityId}/plans`, { cache: "no-store" }),
        ]);
        const data = (await response.json().catch(() => null)) as
          | {
              id?: string;
              name?: string;
              plan?: Plan;
              version?: number;
              updatedAt?: string;
              error?: string;
            }
          | null;
        const listData = (await listResponse.json().catch(() => null)) as
          | { plans?: PlanSummary[] }
          | null;

        if (listResponse.ok && listData?.plans) {
          setPlanList(listData.plans);
        }

        if (!response.ok || !data?.plan || typeof data.version !== "number") {
          throw new Error(data?.error ?? "Could not load the latest plan.");
        }

        if (!dirty && data.version === versionRef.current) {
          if (!silent) notify("Already up to date");
          return;
        }

        setPlan(data.plan);
        planRef.current = data.plan;
        versionRef.current = data.version;
        lastSavedPlanRef.current = data.plan;
        setSaveState("saved");
        setRemoteUpdate(false);
        setHistory([]);
        setFuture([]);
        setSelectedRouteId((current) =>
          current &&
          data.plan?.routes.some((route) => route.route_id === current)
            ? current
            : (data.plan?.routes[0]?.route_id ?? null),
        );
        setSelectedStopId(null);
        setSelectedUnassignedId(null);
        if (!silent) notify("Loaded the latest plan from the cloud");
      } catch (error) {
        if (!silent) {
          notify(
            error instanceof Error
              ? error.message
              : "Could not refresh the plan.",
            "error",
          );
        }
      }
    },
    [currentPlanId, notify],
  );

  useEffect(() => {
    if (firstPlanEffectRef.current) {
      firstPlanEffectRef.current = false;
      return;
    }
    if (plan === lastSavedPlanRef.current) return;

    setSaveState("saving");
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/${cityId}/plans/${currentPlanId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plan,
            version: versionRef.current,
          }),
        });
        const data = (await response.json().catch(() => null)) as
          | {
              plan?: Plan;
              name?: string;
              version?: number;
              updatedAt?: string;
              error?: string;
              conflict?: boolean;
            }
          | null;

        if (!response.ok || typeof data?.version !== "number") {
          setSaveState("error");
          if (response.status === 409) {
            setRemoteUpdate(true);
            notify(
              "The plan changed in another session. Refresh to load the latest.",
              "error",
            );
          } else {
            notify(data?.error ?? "Could not save the plan.", "error");
          }
          return;
        }

        versionRef.current = data.version;
        lastSavedPlanRef.current = plan;
        setSaveState("saved");
        setRemoteUpdate(false);
        setPlanList((current) =>
          current
            .map((entry) =>
              entry.id === currentPlanId
                ? {
                    ...entry,
                    name: data.name ?? entry.name,
                    version: data.version as number,
                    updatedAt: data.updatedAt ?? entry.updatedAt,
                  }
                : entry,
            )
            .sort(
              (a, b) =>
                Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
            ),
        );
      } catch {
        setSaveState("error");
        notify("Could not reach the server. Changes are not saved.", "error");
      }
    }, 500);

    return () => window.clearTimeout(timer);
  }, [currentPlanId, plan, notify]);

  const switchPlan = useCallback(
    async (nextPlanId: string) => {
      if (nextPlanId === currentPlanId || planSwitching) return;
      const dirty = planRef.current !== lastSavedPlanRef.current;
      if (
        dirty &&
        !window.confirm(
          "Discard your unsaved local changes and switch plans?",
        )
      ) {
        return;
      }

      setPlanSwitching(true);
      try {
        const [response, listResponse] = await Promise.all([
          fetch(`/api/${cityId}/plans/${nextPlanId}`, { cache: "no-store" }),
          fetch(`/api/${cityId}/plans`, { cache: "no-store" }),
        ]);
        const data = (await response.json().catch(() => null)) as
          | {
              id?: string;
              name?: string;
              plan?: Plan;
              version?: number;
              error?: string;
            }
          | null;
        const listData = (await listResponse.json().catch(() => null)) as
          | { plans?: PlanSummary[] }
          | null;

        if (!response.ok || !data?.plan || typeof data.version !== "number") {
          throw new Error(data?.error ?? "Could not load this plan.");
        }

        if (listResponse.ok && listData?.plans) {
          setPlanList(listData.plans);
        }

        setCurrentPlanId(data.id ?? nextPlanId);
        setPlan(data.plan);
        planRef.current = data.plan;
        versionRef.current = data.version;
        lastSavedPlanRef.current = data.plan;
        setSaveState("saved");
        setRemoteUpdate(false);
        setHistory([]);
        setFuture([]);
        setSelectedRouteId(data.plan.routes[0]?.route_id ?? null);
        setSelectedStopId(null);
        setSelectedUnassignedId(null);
        window.history.replaceState(
          null,
          "",
          `/plan?plan=${encodeURIComponent(data.id ?? nextPlanId)}`,
        );
        notify(`Loaded ${data.name ?? "plan"}`);
      } catch (error) {
        notify(
          error instanceof Error ? error.message : "Could not switch plans.",
          "error",
        );
      } finally {
        setPlanSwitching(false);
      }
    },
    [currentPlanId, notify, planSwitching],
  );

  const openSaveAs = useCallback(() => {
    setSaveAsOpen(true);
  }, []);

  const handleSaveAsSubmit = useCallback(
    async (name: string) => {
      const response = await fetch(`/api/${cityId}/plans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, plan: planRef.current }),
      });
      const data = (await response.json().catch(() => null)) as
        | {
            id?: string;
            name?: string;
            plan?: Plan;
            version?: number;
            plans?: PlanSummary[];
            error?: string;
          }
        | null;

      if (
        !response.ok ||
        !data?.id ||
        !data.plan ||
        typeof data.version !== "number"
      ) {
        throw new Error(data?.error ?? "Could not save this plan.");
      }

      setCurrentPlanId(data.id);
      setPlan(data.plan);
      planRef.current = data.plan;
      versionRef.current = data.version;
      lastSavedPlanRef.current = data.plan;
      if (data.plans) setPlanList(data.plans);
      setHistory([]);
      setFuture([]);
      setSaveState("saved");
      setRemoteUpdate(false);
      setSaveAsOpen(false);
      window.history.replaceState(
        null,
        "",
        `/plan?plan=${encodeURIComponent(data.id)}`,
      );
      notify(`Saved as ${data.name ?? name}`);
    },
    [notify],
  );

  useEffect(() => {
    const handleFocus = () => {
      void refreshPlan(true);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshPlan(true);
      }
    }, 20000);

    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(timer);
    };
  }, [refreshPlan]);

  const fetchRouteGeometry = useCallback(async (route: PlanRoute) => {
    if (route.stops.length === 0) return;

    const signature = routeSignature(route);
    setUpdatingRoutes((current) => {
      const next = new Set(current);
      next.add(route.route_id);
      return next;
    });

    try {
      const depot = routeDepot(viewPlanRef.current, route);
      const laundry = resolveLaundry(viewPlanRef.current, route);
      const points = [
        [depot.lat, depot.lon],
        ...route.stops.map((stop) => [stop.lat, stop.lon]),
        ...(laundry ? [[laundry.lat, laundry.lon]] : []),
        [depot.lat, depot.lon],
      ];
      const coords = points
        .map(([lat, lon]) => `${lon.toFixed(6)},${lat.toFixed(6)}`)
        .join(";");
      const response = await fetch(
        `${OSRM_BASE_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`,
      );
      if (!response.ok) throw new Error(`OSRM ${response.status}`);
      const payload = (await response.json()) as {
        code?: string;
        routes?: { geometry?: { coordinates?: [number, number][] } }[];
      };
      const coordinates = payload.routes?.[0]?.geometry?.coordinates;
      if (payload.code !== "Ok" || !coordinates?.length) {
        throw new Error("OSRM returned no geometry");
      }

      const currentRoute = viewPlanRef.current.routes.find(
        (candidate) => candidate.route_id === route.route_id,
      );
      if (!currentRoute || routeSignature(currentRoute) !== signature) {
        return;
      }

      const storedGeometry = coordinates.map(
        ([lon, lat]) => [lat, lon] as [number, number],
      );
      setGeometries((current) => ({
        ...current,
        [route.route_id]: storedGeometry,
      }));
      // Persist the fresh road geometry so future loads don't redraw stale paths.
      void fetch(`/api/${cityId}/plan-geometries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: route.route_id,
          coordinates: storedGeometry,
        }),
      }).catch(() => undefined);
    } catch {
      // The map falls back to a dashed schematic line.
    } finally {
      setUpdatingRoutes((current) => {
        const next = new Set(current);
        next.delete(route.route_id);
        return next;
      });
    }
  }, [cityId]);

  useEffect(() => {
    const previous = previousViewPlanRef.current;
    if (previous === viewPlan) return;
    previousViewPlanRef.current = viewPlan;

    const changedSet = new Set(changedRouteIds(previous, viewPlan));
    for (const route of viewPlan.routes) {
      if (
        route.stops.length > 0 &&
        !routeGeometryMatchesPlan(
          viewPlan,
          route,
          geometriesRef.current[route.route_id],
        )
      ) {
        changedSet.add(route.route_id);
      }
    }
    const changed = [...changedSet];
    if (changed.length === 0) return;

    setGeometries((current) => {
      const next = { ...current };
      for (const routeId of changed) delete next[routeId];
      return next;
    });

    for (const routeId of changed) {
      const route = viewPlan.routes.find(
        (candidate) => candidate.route_id === routeId,
      );
      if (route) void fetchRouteGeometry(route);
    }
  }, [viewPlan, fetchRouteGeometry]);

  useEffect(() => {
    if (initialGeometryCheckedRef.current) return;
    initialGeometryCheckedRef.current = true;
    const currentPlan = viewPlanRef.current;
    const staleIds = currentPlan.routes
      .filter(
        (route) =>
          route.stops.length > 0 &&
          !routeGeometryMatchesPlan(
            currentPlan,
            route,
            geometriesRef.current[route.route_id],
          ),
      )
      .map((route) => route.route_id);
    if (staleIds.length === 0) return;

    setGeometries((current) => {
      const next = { ...current };
      for (const routeId of staleIds) delete next[routeId];
      return next;
    });
    for (const routeId of staleIds) {
      const route = currentPlan.routes.find(
        (candidate) => candidate.route_id === routeId,
      );
      if (route) void fetchRouteGeometry(route);
    }
    // Run once on load; later edits are handled by the effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = useCallback(
    (next: Plan, message: string) => {
      const current = planRef.current;
      if (next === current) return;
      setHistory((items) => [...items.slice(-49), current]);
      setFuture([]);
      setPlan(next);
      planRef.current = next;
      notify(message);
    },
    [notify],
  );

  const undo = useCallback(() => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setFuture([planRef.current, ...future].slice(0, 50));
    setPlan(previous);
    planRef.current = previous;
    notify("Undid the last change");
  }, [history, future, notify]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture(future.slice(1));
    setHistory([...history.slice(-49), planRef.current]);
    setPlan(next);
    planRef.current = next;
    notify("Redid the last change");
  }, [history, future, notify]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (event.key === "Escape") {
        if (createRouteOpen || addHotelsOpen) {
          setCreateRouteOpen(false);
          setAddHotelsOpen(false);
          return;
        }
        setSelectedStopId(null);
        setSelectedUnassignedId(null);
        setDropTarget(null);
        setDragState(null);
        setInspectorOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    addHotelsOpen,
    createRouteOpen,
    undo,
    redo,
  ]);

  const revealInspector = useCallback(() => {
    setInspectorOpen(true);
  }, []);

  const changeView = useCallback(
    (nextView: PlanView) => {
      if (nextView === view) return;
      setView(nextView);
      setSelectedStopId(null);
      setSelectedUnassignedId(null);
      setDragState(null);
      setDropTarget(null);
    },
    [view],
  );

  const handleSetStopDays = useCallback(
    (hotelId: string, days: PlanDay[]) => {
      const current = planRef.current;
      const found = findStop(current, hotelId);
      if (!found) return;
      let next: Plan;
      try {
        next = setStopDays(current, hotelId, days);
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Could not change this hotel's day.",
          "error",
        );
        return;
      }
      if (next === current) return;
      const normalized = normalizeStopDays({ ...found.stop, days });
      const label =
        normalized.length === 2
          ? "Daily (both days)"
          : normalized[0] === "day1"
            ? "Day 1"
            : "Day 2";
      const updatedRoute = findStop(next, hotelId)?.route;
      const warning =
        updatedRoute && resolveVehicle(next, updatedRoute) !== null
          ? routeCapacityWarning(updatedRoute, true)
          : null;
      commit(
        next,
        `${found.stop.name} → ${label}${
          warning ? ` · over capacity: ${warning}` : ""
        }`,
      );
      const stillVisible = filterPlanForView(next, view).routes.some((route) =>
        route.stops.some((stop) => stop.hotel_id === hotelId),
      );
      if (!stillVisible) setSelectedStopId(null);
    },
    [commit, notify, view],
  );

  const selectRoute = useCallback(
    (routeId: string) => {
      setSelectedRouteId(routeId);
      setSelectedStopId(null);
      setSelectedUnassignedId(null);
      // Board clicks only expand/select in place; the summary drawer opens
      // on explicit request (map click or "Route summary" button).
    },
    [],
  );

  const selectStop = useCallback(
    (routeId: string, hotelId: string) => {
      setSelectedRouteId(routeId);
      setSelectedStopId(hotelId);
      setSelectedUnassignedId(null);
      const stop = planRef.current.routes
        .find((route) => route.route_id === routeId)
        ?.stops.find((candidate) => candidate.hotel_id === hotelId);
      if (stop) mapRef.current?.focusStop(stop.lat, stop.lon);
    },
    [selectRoute],
  );

  const openRouteSummary = useCallback(
    (routeId: string) => {
      setSelectedRouteId(routeId);
      setSelectedStopId(null);
      setSelectedUnassignedId(null);
      revealInspector();
    },
    [revealInspector],
  );

  const selectUnassigned = useCallback(
    (hotelId: string) => {
      setSelectedUnassignedId(hotelId);
      setSelectedStopId(null);
      revealInspector();
    },
    [revealInspector],
  );

  const selectUnassignedFromTray = useCallback(
    (hotelId: string) => {
      const hotel = unassignedHotels.find(
        (entry) => entry.hotelId === hotelId,
      );
      if (hotel) mapRef.current?.focusStop(hotel.lat, hotel.lon);
      selectUnassigned(hotelId);
    },
    [selectUnassigned, unassignedHotels],
  );

  const handleReorder = useCallback(
    (routeId: string, fromIndex: number, toIndex: number) => {
      const next = reorderStops(planRef.current, routeId, fromIndex, toIndex);
      if (next === planRef.current) return;
      const stop = planRef.current.routes
        .find((route) => route.route_id === routeId)
        ?.stops[fromIndex];
      commit(next, stop ? `Moved ${stop.name} in the sequence` : "Reordered stops");
    },
    [commit],
  );

  const handleMove = useCallback(
    (hotelId: string, targetRouteId: string, targetIndex?: number) => {
      const current = planRef.current;
      const source = findStop(current, hotelId);
      const target = current.routes.find(
        (route) => route.route_id === targetRouteId,
      );
      if (!target) return;

      if (!source) {
        const snapshot = (current.unassigned_stops ?? []).find(
          (stop) => stop.hotel_id === hotelId,
        );
        const master = masterHotels.find((hotel) => hotel.id === hotelId);
        let next: Plan;
        try {
          if (snapshot) {
            next = assignUnassignedStop(
              current,
              hotelId,
              targetRouteId,
              matrix,
              targetIndex,
            );
          } else if (master) {
            const added = addNewHotelToRoute(
              current,
              targetRouteId,
              masterHotelToInput(master, regions),
              matrix,
            );
            next = {
              ...added.plan,
              unassigned_hotel_ids: (
                added.plan.unassigned_hotel_ids ?? []
              ).filter((id) => id !== hotelId),
              unassigned_stops: (added.plan.unassigned_stops ?? []).filter(
                (stop) => stop.hotel_id !== hotelId,
              ),
            };
          } else {
            notify("This hotel is no longer available to add.", "error");
            return;
          }
        } catch (error) {
          notify(
            error instanceof Error
              ? error.message
              : "That hotel could not be added to this route.",
            "error",
          );
          return;
        }
        const name = snapshot?.name ?? master?.name ?? hotelId;
        const updatedTarget = findRoute(next, targetRouteId);
        const warning =
          updatedTarget && resolveVehicle(next, updatedTarget) !== null
            ? routeCapacityWarning(updatedTarget, true)
            : null;
        commit(
          next,
          `Added ${name} to ${shortRouteName(target.name)}${
            warning ? ` · over capacity: ${warning}` : ""
          }`,
        );
        setSelectedRouteId(targetRouteId);
        setSelectedStopId(hotelId);
        setSelectedUnassignedId(null);
        const lat = snapshot?.lat ?? master?.latitude;
        const lon = snapshot?.lon ?? master?.longitude;
        if (typeof lat === "number" && typeof lon === "number") {
          mapRef.current?.focusStop(lat, lon);
        }
        return;
      }

      let next: Plan;
      try {
        next = moveStop(current, hotelId, targetRouteId, targetIndex, matrix);
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "That stop cannot be moved to this route.",
          "error",
        );
        return;
      }
      const stop = source.stop;
      const targetName = shortRouteName(target.name);
      const updatedTarget = findRoute(next, targetRouteId);
      const warning =
        updatedTarget && resolveVehicle(next, updatedTarget) !== null
          ? routeCapacityWarning(updatedTarget, true)
          : null;
      commit(
        next,
        `Moved ${stop.name} to ${targetName}${
          warning ? ` · over capacity: ${warning}` : ""
        }`,
      );
      setSelectedRouteId(targetRouteId);
      setSelectedStopId(hotelId);
      mapRef.current?.focusStop(stop.lat, stop.lon);
    },
    [commit, masterHotels, matrix, notify, regions],
  );

  const moveWithinRoute = useCallback(
    (routeId: string, index: number, direction: -1 | 1) => {
      handleReorder(routeId, index, index + direction);
    },
    [handleReorder],
  );

  const handleUnassignStop = useCallback(
    (hotelId: string) => {
      const current = planRef.current;
      const found = findStop(current, hotelId);
      if (!found) return;
      let next: Plan;
      try {
        next = unassignStop(current, hotelId);
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Could not move this hotel out of its route.",
          "error",
        );
        return;
      }
      commit(next, `Moved ${found.stop.name} to Not on any route`);
      if (selectedStopId === hotelId) setSelectedStopId(null);
    },
    [commit, notify, selectedStopId],
  );

  const handleCreateRoute = useCallback(
    (
      name: string,
      capacity: number,
      depotId: string,
      vehicleId: string | null,
    ) => {
      let next: Plan;
      try {
        const current = planRef.current;
        const masterVehicle = vehicleId
          ? vehicles.find((candidate) => candidate.id === vehicleId)
          : null;
        const basePlan = masterVehicle
          ? {
              ...current,
              vehicles: [
                ...getPlanVehicles(current).filter(
                  (candidate) => candidate.id !== masterVehicle.id,
                ),
                masterVehicle,
              ],
            }
          : current;
        next = createRoute(basePlan, {
          name,
          capacity,
          depot_id: depotId,
          vehicle_id: vehicleId,
        });
      } catch (error) {
        notify(
          error instanceof Error ? error.message : "Could not create the route.",
          "error",
        );
        return;
      }

      const created = next.routes[next.routes.length - 1];
      const vehicle = created.vehicle_id
        ? getPlanVehicles(next).find(
            (candidate) => candidate.id === created.vehicle_id,
          )
        : null;
      commit(
        next,
        `Created ${shortRouteName(created.name)} at ${
          depots.find((depot) => depot.id === depotId)?.name ?? "the warehouse"
        } · ${
          vehicle
            ? `${vehicle.name} · ${vehicle.nominal_cap} bags`
            : `manual capacity · safe load ${formatBags(created.max_load)}`
        }`,
      );
      setSelectedRouteId(created.route_id);
      setSelectedStopId(null);
      setCreateRouteOpen(false);
    },
    [commit, depots, notify, vehicles],
  );

  const handleAddNewFacility = useCallback(
    async (values: FacilityInput): Promise<boolean> => {
      const current = planRef.current;
      let createdFacility: FacilityAdminItem | null = null;

      try {
        const response = await fetch(`/api/${cityId}/facilities`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        });

        const data = (await response.json().catch(() => null)) as
          | { facility?: FacilityAdminItem; error?: string }
          | null;

        if (!response.ok || !data?.facility) {
          notify(
            data?.error ?? "Could not add this facility to the master.",
            "error",
          );
          return false;
        }

        createdFacility = data.facility;

        let nextPlan: Plan = { ...current, routes: current.routes };

        if (values.isWarehouse) {
          const newDepot: PlanDepot = {
            id: createdFacility.id,
            name: createdFacility.name,
            lat: createdFacility.latitude,
            lon: createdFacility.longitude,
            short_name: createdFacility.shortName,
            is_active: createdFacility.isActive,
          };
          const currentDepots = getPlanDepots(current);
          nextPlan = {
            ...nextPlan,
            depot: current.depot ?? newDepot,
            depots: currentDepots.some((depot) => depot.id === newDepot.id)
              ? currentDepots
              : [...currentDepots, newDepot],
          };

          if (selectedRouteId) {
            nextPlan = reassignRouteDepot(
              nextPlan,
              selectedRouteId,
              newDepot.id,
              matrix,
            );
          }
        }

        if (values.isLaundry) {
          const newLaundry: PlanLaundry = {
            id: createdFacility.id,
            name: createdFacility.name,
            lat: createdFacility.latitude,
            lon: createdFacility.longitude,
            short_name: createdFacility.shortName,
            service_mins: createdFacility.serviceMins,
            is_active: createdFacility.isActive,
          };
          const currentLaundries = getPlanLaundries(current);
          nextPlan = {
            ...nextPlan,
            laundries: currentLaundries.some(
              (laundry) => laundry.id === newLaundry.id,
            )
              ? currentLaundries
              : [...currentLaundries, newLaundry],
          };

          if (selectedRouteId) {
            nextPlan = setRouteLaundry(
              nextPlan,
              selectedRouteId,
              newLaundry.id,
              matrix,
            );
          }
        }

        const addedLabel = values.isWarehouse
          ? `warehouse ${createdFacility.name}`
          : `laundry ${createdFacility.name}`;
        commit(
          nextPlan,
          `Added ${addedLabel}${selectedRoute ? ` and assigned to ${shortRouteName(selectedRoute.name)}` : ""}`,
        );

        setNewFacilityOpen(false);
        revealInspector();
        return true;
      } catch (error) {
        if (createdFacility) {
          await fetch(`/api/${cityId}/facilities/${createdFacility.id}`, {
            method: "DELETE",
          }).catch(() => undefined);
        }
        notify(
          error instanceof Error ? error.message : "Could not add the facility.",
          "error",
        );
        return false;
      }
    },
    [commit, notify, revealInspector, selectedRoute, selectedRouteId],
  );

  const handleAddStops = useCallback(
    (selections: AddHotelSelection[]) => {
      const current = planRef.current;
      const target = current.routes.find(
        (route) => route.route_id === selectedRouteId,
      );
      if (!target || selections.length === 0) return;

      const routeHotelIds = selections.flatMap((selection) =>
        selection.kind === "route" ? [selection.hotelId] : [],
      );
      const masterInputs = selections.flatMap((selection) =>
        selection.kind === "unassigned" ? [selection.hotel] : [],
      );

      let next = current;
      try {
        if (routeHotelIds.length > 0) {
          next = addStopsToRoute(next, target.route_id, routeHotelIds, matrix);
        }
        for (const input of masterInputs) {
          next = addNewHotelToRoute(next, target.route_id, input, matrix).plan;
        }
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Those hotels could not be added.",
          "error",
        );
        return;
      }

      const addedIds = new Set([
        ...routeHotelIds,
        ...masterInputs
          .map((input) => input.id)
          .filter((id): id is string => Boolean(id)),
      ]);
      if (addedIds.size > 0) {
        const remainingIds = (next.unassigned_hotel_ids ?? []).filter(
          (id) => !addedIds.has(id),
        );
        const remainingStops = (next.unassigned_stops ?? []).filter(
          (stop) => !addedIds.has(stop.hotel_id),
        );
        next = {
          ...next,
          unassigned_hotel_ids:
            remainingIds.length > 0 ? remainingIds : undefined,
          unassigned_stops:
            remainingStops.length > 0 ? remainingStops : undefined,
        };
      }

      const updatedTarget = findRoute(next, target.route_id);
      const warning =
        updatedTarget && resolveVehicle(next, updatedTarget) !== null
          ? routeCapacityWarning(updatedTarget, true)
          : null;
      commit(
        next,
        `Added ${selections.length} hotel${selections.length === 1 ? "" : "s"} to ${shortRouteName(target.name)}${
          warning ? ` · over capacity: ${warning}` : ""
        }`,
      );
      setAddHotelsOpen(false);
      revealInspector();
    },
    [commit, matrix, notify, revealInspector, selectedRouteId],
  );

  const handleDeleteRoute = useCallback(
    (routeId: string) => {
      const current = planRef.current;
      const index = current.routes.findIndex(
        (route) => route.route_id === routeId,
      );
      const target = current.routes[index];
      if (!target) return;

      let next: Plan;
      try {
        next = deleteRoute(current, routeId, { restoreFrom: baselinePlan });
      } catch (error) {
        notify(
          error instanceof Error ? error.message : "Could not delete the route.",
          "error",
        );
        return;
      }

      const returned = target.stops.length;
      commit(
        next,
        returned > 0
          ? `Deleted ${shortRouteName(target.name)} · returned ${returned} hotel${
              returned === 1 ? "" : "s"
            } to the original plan`
          : `Deleted ${shortRouteName(target.name)}`,
      );
      setAddHotelsOpen(false);
      if (selectedRouteId === routeId) {
        const fallback =
          next.routes[Math.min(index, next.routes.length - 1)] ?? null;
        setSelectedRouteId(fallback?.route_id ?? null);
        setSelectedStopId(null);
      }
    },
    [baselinePlan, commit, notify, selectedRouteId],
  );

  const handleAssignDepot = useCallback(
    (routeId: string, depotId: string) => {
      const current = planRef.current;
      const route = current.routes.find(
        (candidate) => candidate.route_id === routeId,
      );
      const depot = depots.find((candidate) => candidate.id === depotId);
      if (!route || !depot) return;

      if (routeDepotId(current, route) === depotId) {
        setSelectedRouteId(routeId);
        setSelectedStopId(null);
        return;
      }

      const before = computedById.get(routeId);
      let next: Plan;
      try {
        next = reassignRouteDepot(current, routeId, depotId, matrix);
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Could not move this route to that warehouse.",
          "error",
        );
        return;
      }

      const after = computePlan(next, matrix).routes.find(
        (candidate) => candidate.route_id === routeId,
      );
      commit(
        next,
        `Moved ${shortRouteName(route.name)} to ${depot.name} · ${
          before ? formatKm(before.total_dist_km) : "—"
        } → ${after ? formatKm(after.total_dist_km) : "—"}`,
      );
      setSelectedRouteId(routeId);
      setSelectedStopId(null);
      revealInspector();
    },
    [commit, computedById, depots, matrix, notify, revealInspector],
  );

  const handleSetLaundry = useCallback(
    (routeId: string, laundryId: string) => {
      const current = planRef.current;
      const route = current.routes.find(
        (candidate) => candidate.route_id === routeId,
      );
      const laundry = laundryId
        ? laundries.find((candidate) => candidate.id === laundryId)
        : null;
      if (!route) return;
      if (laundryId && !laundry) return;

      if ((route.laundry_id ?? null) === (laundryId || null)) {
        setSelectedRouteId(routeId);
        setSelectedStopId(null);
        return;
      }

      const before = computedById.get(routeId);
      let next: Plan;
      try {
        next = setRouteLaundry(current, routeId, laundryId || null, matrix);
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Could not update this route's laundry.",
          "error",
        );
        return;
      }

      const after = computePlan(next, matrix).routes.find(
        (candidate) => candidate.route_id === routeId,
      );
      commit(
        next,
        laundry
          ? `${shortRouteName(route.name)} returns via ${laundry.name} · ${
              before ? before.return_hq : "—"
            } → ${after ? after.return_hq : "—"}`
          : `${shortRouteName(route.name)} returns directly to ${
              depotLabel(routeDepot(current, route))
            } · ${before ? before.return_hq : "—"} → ${
              after ? after.return_hq : "—"
            }`,
      );
      setSelectedRouteId(routeId);
      setSelectedStopId(null);
      revealInspector();
    },
    [commit, computedById, laundries, matrix, notify, revealInspector],
  );

  const handleAssignVehicle = useCallback(
    (routeId: string, vehicleId: string) => {
      const current = planRef.current;
      const route = current.routes.find(
        (candidate) => candidate.route_id === routeId,
      );
      const vehicle = vehicleId
        ? (vehicles.find((candidate) => candidate.id === vehicleId) ??
          getPlanVehicles(current).find(
            (candidate) => candidate.id === vehicleId,
          ))
        : null;
      if (!route) return;
      if (vehicleId && !vehicle) return;
      if ((route.vehicle_id ?? null) === (vehicleId || null)) return;

      let next: Plan;
      try {
        next = assignVehicleToRouteFromMaster(current, routeId, vehicle ?? null);
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Could not assign this vehicle.",
          "error",
        );
        return;
      }
      commit(
        next,
        vehicle
          ? `${shortRouteName(route.name)} uses ${vehicle.name}`
          : `${shortRouteName(route.name)} released ${
              getPlanVehicles(current).find(
                (candidate) => candidate.id === route.vehicle_id,
              )?.name ?? "its vehicle"
            } — pick another vehicle`,
      );
    },
    [commit, notify, vehicles],
  );

  const handleOptimizeRoute = useCallback(
    (routeId: string) => {
      const current = planRef.current;
      const target = current.routes.find((route) => route.route_id === routeId);
      if (!target) return;

      let next: Plan;
      try {
        next = optimizeRouteOrder(current, routeId, matrix);
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Could not optimize this route.",
          "error",
        );
        return;
      }

      if (next === current) {
        notify("This route is already in its best stop order.");
        return;
      }

      const before = computedById.get(routeId);
      const after = computePlan(next, matrix).routes.find(
        (route) => route.route_id === routeId,
      );
      commit(
        next,
        `Optimized ${shortRouteName(target.name)} · ${
          before ? formatKm(before.total_dist_km) : "—"
        } → ${after ? formatKm(after.total_dist_km) : "—"}`,
      );
    },
    [commit, computedById, matrix, notify],
  );

  const canResetPlan = currentPlanId === baselinePlan.plan_id;

  const resetPlan = useCallback(() => {
    if (!canResetPlan) {
      notify(
        "Reset is only available for the Manual Dispatch Plan.",
        "error",
      );
      return;
    }
    if (planRef.current === baselinePlan) return;
    commit(baselinePlan, "Reset to the published manual plan");
    setSelectedRouteId(baselinePlan.routes[0]?.route_id ?? null);
    setSelectedStopId(null);
    setSelectedUnassignedId(null);
  }, [baselinePlan, canResetPlan, commit, notify]);

  const beginDrag = useCallback(
    (
      event: React.DragEvent<HTMLElement>,
      route: PlanRoute,
      stop: PlanStop,
    ) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", stop.hotel_id);
      const row = event.currentTarget.closest(".plan-stop");
      if (row) {
        event.dataTransfer.setDragImage(row as HTMLElement, 22, 18);
      }
      setDragState({ hotelId: stop.hotel_id, sourceRouteId: route.route_id });
      setSelectedRouteId(route.route_id);
      setSelectedStopId(stop.hotel_id);
    },
    [],
  );

  const beginUnassignedDrag = useCallback(
    (event: React.DragEvent<HTMLElement>, hotel: UnassignedHotel) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", hotel.hotelId);
      const row = event.currentTarget.closest(".unassigned-stop");
      if (row) {
        event.dataTransfer.setDragImage(row as HTMLElement, 22, 18);
      }
      setDragState({ hotelId: hotel.hotelId, sourceRouteId: null });
      setSelectedStopId(null);
    },
    [],
  );

  const endDrag = useCallback(() => {
    setDragState(null);
    setDropTarget(null);
  }, []);

  const handleStopDragOver = useCallback(
    (
      event: React.DragEvent<HTMLElement>,
      route: PlanRoute,
      index: number,
    ) => {
      if (!dragState) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      const rect = event.currentTarget.getBoundingClientRect();
      const gap =
        event.clientY > rect.top + rect.height / 2 ? index + 1 : index;
      if (
        dropTarget?.routeId !== route.route_id ||
        dropTarget.index !== gap
      ) {
        setDropTarget({ routeId: route.route_id, index: gap });
      }
    },
    [dragState, dropTarget],
  );

  const handleStopDrop = useCallback(
    (event: React.DragEvent<HTMLElement>, route: PlanRoute, index: number) => {
      event.preventDefault();
      event.stopPropagation();
      const drag = dragState;
      const target = dropTarget;
      endDrag();
      if (!drag) return;

      const gap =
        target?.routeId === route.route_id && target.index !== null
          ? target.index
          : index;

      if (drag.sourceRouteId === route.route_id) {
        const sourceRoute = planRef.current.routes.find(
          (candidate) => candidate.route_id === route.route_id,
        );
        const sourceIndex = sourceRoute?.stops.findIndex(
          (stop) => stop.hotel_id === drag.hotelId,
        );
        if (sourceIndex === undefined || sourceIndex < 0) return;
        const finalIndex = gap > sourceIndex ? gap - 1 : gap;
        if (finalIndex !== sourceIndex) {
          handleReorder(route.route_id, sourceIndex, finalIndex);
        }
      } else {
        handleMove(drag.hotelId, route.route_id, gap);
      }
    },
    [dragState, dropTarget, endDrag, handleMove, handleReorder],
  );

  const handleRouteDragOver = useCallback(
    (event: React.DragEvent<HTMLElement>, route: PlanRoute) => {
      if (!dragState) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      if (dropTarget?.routeId !== route.route_id || dropTarget.index !== null) {
        setDropTarget({ routeId: route.route_id, index: null });
      }
    },
    [dragState, dropTarget],
  );

  const handleRouteDrop = useCallback(
    (event: React.DragEvent<HTMLElement>, route: PlanRoute) => {
      event.preventDefault();
      const drag = dragState;
      endDrag();
      if (!drag) return;

      if (drag.sourceRouteId === route.route_id) {
        const sourceRoute = planRef.current.routes.find(
          (candidate) => candidate.route_id === route.route_id,
        );
        const sourceIndex = sourceRoute?.stops.findIndex(
          (stop) => stop.hotel_id === drag.hotelId,
        );
        if (
          sourceIndex !== undefined &&
          sourceIndex >= 0 &&
          sourceRoute &&
          sourceIndex !== sourceRoute.stops.length - 1
        ) {
          handleReorder(
            route.route_id,
            sourceIndex,
            sourceRoute.stops.length - 1,
          );
        }
      } else {
        handleMove(drag.hotelId, route.route_id);
      }
    },
    [dragState, endDrag, handleMove, handleReorder],
  );

  const moveTargets = selectedRoute
    ? plan.routes.filter((route) => route.route_id !== selectedRoute.route_id)
    : [];
  const draggedStop = dragState
    ? findStop(plan, dragState.hotelId)?.stop ??
      (() => {
        const entry = unassignedHotels.find(
          (hotel) => hotel.hotelId === dragState.hotelId,
        );
        if (!entry) return null;
        return {
          hotel_id: entry.hotelId,
          name: entry.name,
          lat: entry.lat,
          lon: entry.lon,
          region: 0,
          service_mins: entry.serviceMins,
          load_bags: entry.loadBags,
          rooms: entry.rooms,
          days: entry.days,
        } satisfies PlanStop;
      })()
    : null;

  return (
    <div className="flex flex-col w-full h-[100svh] min-h-0 overflow-hidden bg-bone">
      <PlanHeader
        cities={cities}
        currentCityId={cityId}
        onUndo={undo}
        canUndo={history.length > 0}
        onRedo={redo}
        canRedo={future.length > 0}
        saveState={saveState}
        remoteUpdate={remoteUpdate}
        onRefresh={() => void refreshPlan()}
        canResetPlan={canResetPlan}
        onResetPlan={resetPlan}
      />

      <main className={workspace}>
        <PlanSidebar
          cityId={cityId}
          plan={plan}
          viewPlan={viewPlan}
          currentPlanId={currentPlanId}
          planList={planList}
          planSwitching={planSwitching}
          view={view}
          viewCounts={viewCounts}
          computedById={computedById}
          depots={depots}
          selectedRouteId={selectedRouteId}
          selectedStopId={selectedStopId}
          dragState={dragState}
          draggedStop={draggedStop}
          dropTarget={dropTarget}
          issuesByRoute={issuesByRoute}
          updatingRoutes={updatingRoutes}
          unassignedHotels={unassignedHotels}
          selectedUnassignedId={selectedUnassignedHotel?.hotelId ?? null}
          onSwitchPlan={(id) => void switchPlan(id)}
          onOpenSaveAs={openSaveAs}
          onChangeView={changeView}
          onOpenCreateRoute={() => setCreateRouteOpen(true)}
          onOpenNewFacility={(role) => {
            setFacilityRole(role);
            setNewFacilityOpen(true);
          }}
          onSelectRoute={selectRoute}
          onSelectStop={selectStop}
          onRouteDragOver={handleRouteDragOver}
          onRouteDrop={handleRouteDrop}
          onStopDragOver={handleStopDragOver}
          onStopDrop={handleStopDrop}
          onBeginDrag={beginDrag}
          onBeginUnassignedDrag={beginUnassignedDrag}
          onEndDrag={endDrag}
          onAssignUnassigned={(hotelId, routeId) => handleMove(hotelId, routeId)}
          onSelectUnassigned={selectUnassignedFromTray}
          onUnassignStop={handleUnassignStop}
          onSetStopDays={handleSetStopDays}
          onMoveWithinRoute={moveWithinRoute}
          onOpenAddHotels={(routeId) => {
            setSelectedRouteId(routeId);
            setSelectedStopId(null);
            setAddHotelsOpen(true);
          }}
          onOptimizeRoute={handleOptimizeRoute}
          onDeleteRoute={handleDeleteRoute}
          onAssignDepot={handleAssignDepot}
          onOpenRouteSummary={openRouteSummary}
        />

        <PlanMapStage
          mapRef={mapRef}
          center={cityCenter}
          zoom={defaultZoom}
          minZoom={minZoom}
          maxZoom={maxZoom}
          viewPlan={viewPlan}
          routes={computation.routes}
          selectedRouteId={selectedRouteId}
          selectedStopId={selectedStopId}
          geometries={geometries}
          regions={regions}
          hexMap={hexMap}
          view={view}
          viewLabel={viewLabel}
          selectedRoute={selectedRoute ?? null}
          selectedComputed={selectedComputed}
          selectedLaundry={selectedLaundry ?? null}
          totalHotels={computation.totals.hotels}
          totalRooms={computation.totals.rooms}
          plan={plan}
          unassignedHotels={unassignedHotels}
          selectedUnassignedId={selectedUnassignedHotel?.hotelId ?? null}
          onSelectUnassigned={selectUnassigned}
          onSelectRoute={(routeId) => {
            selectRoute(routeId);
            revealInspector();
          }}
          onSelectStop={(routeId, hotelId) => {
            selectStop(routeId, hotelId);
            revealInspector();
          }}
        />

        <PlanInspector
          cityId={cityId}
          inspectorOpen={inspectorOpen}
          onCloseInspector={() => setInspectorOpen(false)}
          view={view}
          isAllView={isAllView}
          isDayView={isDayView}
          isDailyView={isDailyView}
          plan={plan}
          depots={depots}
          laundries={laundries}
          vehicles={vehicles}
          selectedRoute={selectedRoute ?? null}
          selectedStop={selectedStop ?? null}
          selectedUnassignedHotel={selectedUnassignedHotel}
          selectedStopIndex={selectedStopIndex}
          selectedComputed={selectedComputed}
          selectedComputedStop={selectedComputedStop}
          selectedVehicle={selectedVehicle}
          selectedLaundry={selectedLaundry ?? null}
          selectedDay1={selectedDay1}
          selectedDay2={selectedDay2}
          otherRoutesOnVehicle={otherRoutesOnVehicle}
          moveTargets={moveTargets}
          onSelectStopDays={handleSetStopDays}
          onMoveWithinRoute={moveWithinRoute}
          onMoveStopToRoute={handleMove}
          onFocusStop={(lat, lon) => mapRef.current?.focusStop(lat, lon)}
          onFocusRoute={(routeId) => mapRef.current?.focusRoute(routeId)}
          onAssignDepot={handleAssignDepot}
          onAssignVehicle={handleAssignVehicle}
          onSetLaundry={handleSetLaundry}
          onOptimizeRoute={handleOptimizeRoute}
          onDeleteRoute={handleDeleteRoute}
          onUnassignStop={handleUnassignStop}
          onAssignUnassigned={(hotelId, routeId) =>
            handleMove(hotelId, routeId)
          }
          onOpenAddHotels={() => setAddHotelsOpen(true)}
          onOpenNewFacility={(role) => {
            setFacilityRole(role);
            setNewFacilityOpen(true);
          }}
        />
      </main>

      <PlanSaveAsDialog
        open={saveAsOpen}
        initialName={`${plan.name} copy`}
        onClose={() => setSaveAsOpen(false)}
        onSubmit={handleSaveAsSubmit}
      />


      <PlanNewFacilityDialog
        cityId={cityId}
        cityName={cityName}
        open={newFacilityOpen}
        initialRole={facilityRole}
        selectedRouteName={
          selectedRoute ? shortRouteName(selectedRoute.name) : undefined
        }
        onClose={() => setNewFacilityOpen(false)}
        onAdd={handleAddNewFacility}
      />

      <PlanCreateRouteDialog
        open={createRouteOpen}
        defaultName={`Route ${plan.routes.length + 1}`}
        depots={depots}
        defaultDepotId={plan.depot.id}
        vehicles={vehicles}
        usedVehicleIds={usedVehicleIds}
        onClose={() => setCreateRouteOpen(false)}
        onCreate={handleCreateRoute}
      />


      <PlanAddHotelsDialog
        cityId={cityId}
        open={addHotelsOpen}
        route={selectedRoute}
        plan={plan}
        regions={regions}
        onClose={() => setAddHotelsOpen(false)}
        onAdd={handleAddStops}
      />

      {toast && (
        <PlanToast
          toast={toast}
          canUndo={history.length > 0}
          onUndo={undo}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Plus, Search, X } from "lucide-react";
import { nearestRegionId, type RegionMeta } from "../lib/coverage";
import type { HotelAdminItem } from "../lib/hotels";
import {
  dayLabel,
  normalizeStopDays,
  overCapacityDays,
  projectRouteDayBags,
  resolveVehicle,
  stopCapacityBlocks,
  type NewHotelInput,
  type Plan,
  type PlanDay,
  type PlanRoute,
} from "../lib/plan";
import { cn } from "./ui/cn";
import { capacityBlockLabel } from "./plan/plan-types";
import {
  btnGhost,
  btnPrimary,
  capacity,
  capacityFill,
  capacityFillTone,
  capacityLabels,
  capacityNote,
  capacityNoteTone,
  capacityTrack,
  dialog,
  dialogActions,
  dialogBackdrop,
  dialogCapacity,
  dialogClose,
  dialogDayLoads,
  dialogEyebrow,
  dialogSelection,
  dialogWide,
  hotelBulk,
  hotelFilterSelect,
  hotelFilters,
  hotelList,
  hotelListEmpty,
  hotelOption,
  hotelOptionBags,
  hotelOptionCheck,
  hotelOptionCheckSelected,
  hotelOptionDot,
  hotelOptionInput,
  hotelOptionMain,
  hotelOptionSelected,
  hotelSearch,
} from "./ui/plan-styles";

export type AddHotelSelection =
  | { kind: "route"; hotelId: string }
  | { kind: "unassigned"; hotel: NewHotelInput };

type HotelCandidate = {
  hotelId: string;
  name: string;
  region: number;
  effectiveBags: number;
  rooms: number;
  days: PlanDay[];
  kind: "route" | "unassigned";
  sourceRouteName?: string;
  sourceRouteColor?: string;
  masterInput?: NewHotelInput;
};

const hotelSectionLabel =
  "px-[10px] pt-[10px] pb-[2px] text-[10px] font-bold uppercase tracking-[0.09em] text-faint";

type PlanAddHotelsDialogProps = {
  cityId: string;
  open: boolean;
  route: PlanRoute | null;
  plan: Plan;
  regions: RegionMeta[];
  onClose: () => void;
  onAdd: (selections: AddHotelSelection[]) => void;
};

function shortRouteName(name: string): string {
  return name.replace(/\s*\(ID:[^)]*\)\s*$/, "").trim();
}

function bagLabel(value: number): string {
  return `${value} bag${value === 1 ? "" : "s"}`;
}

function roomLabel(value: number): string {
  return `${value} room${value === 1 ? "" : "s"}`;
}

export default function PlanAddHotelsDialog({
  cityId,
  open,
  route,
  plan,
  regions,
  onClose,
  onAdd,
}: PlanAddHotelsDialogProps) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState("all");
  const [masterHotels, setMasterHotels] = useState<HotelAdminItem[] | null>(
    null,
  );
  const [masterLoading, setMasterLoading] = useState(false);
  const [masterError, setMasterError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelected(new Set());
    setQuery("");
    setRegionFilter("all");
  }, [open, route?.route_id]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setMasterLoading(true);
    setMasterError(null);
    void (async () => {
      try {
        const response = await fetch(`/api/${cityId}/hotels`);
        const data = (await response.json().catch(() => null)) as
          | { hotels?: HotelAdminItem[]; error?: string }
          | null;
        if (cancelled) return;
        if (!response.ok || !data?.hotels) {
          setMasterHotels([]);
          setMasterError(
            data?.error ?? "Could not load the hotel master list.",
          );
          return;
        }
        setMasterHotels(data.hotels);
      } catch {
        if (!cancelled) {
          setMasterHotels([]);
          setMasterError("Could not load the hotel master list.");
        }
      } finally {
        if (!cancelled) setMasterLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cityId, open]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const regionById = useMemo(
    () => new Map(regions.map((region) => [region.id, region])),
    [regions],
  );

  const candidates = useMemo<HotelCandidate[]>(() => {
    if (!route) return [];

    const routeCandidates: HotelCandidate[] = plan.routes
      .filter((candidate) => candidate.route_id !== route.route_id)
      .flatMap((candidate) =>
        candidate.stops.map((stop) => ({
          hotelId: stop.hotel_id,
          name: stop.name,
          region: stop.region,
          effectiveBags: stop.load_bags,
          rooms: stop.rooms ?? 0,
          days: normalizeStopDays(stop),
          kind: "route" as const,
          sourceRouteName: shortRouteName(candidate.name),
          sourceRouteColor: candidate.color,
        })),
      );

    const inPlanIds = new Set(
      plan.routes.flatMap((candidate) =>
        candidate.stops.map((stop) => stop.hotel_id),
      ),
    );
    const masterCandidates: HotelCandidate[] = (masterHotels ?? [])
      .filter((hotel) => hotel.isActive && !inPlanIds.has(hotel.id))
      .map((hotel) => {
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
          )?.id ??
          nearestRegionId(hotel.latitude, hotel.longitude, regions) ??
          regions[0]?.id ??
          0;
        return {
          hotelId: hotel.id,
          name: hotel.name,
          region,
          effectiveBags,
          rooms: hotel.rooms,
          days,
          kind: "unassigned" as const,
          masterInput: {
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
          },
        };
      });

    return [...masterCandidates, ...routeCandidates].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [masterHotels, plan, regions, route]);

  const regionOptions = useMemo(() => {
    const ids = new Set(candidates.map((candidate) => candidate.region));
    return [...ids]
      .sort((a, b) => a - b)
      .map((id) => ({
        id,
        label: regionById.get(id)?.short_name ?? `Region ${id}`,
      }));
  }, [candidates, regionById]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return candidates.filter((candidate) => {
      if (
        regionFilter !== "all" &&
        String(candidate.region) !== regionFilter
      ) {
        return false;
      }
      if (!needle) return true;
      return (
        candidate.name.toLowerCase().includes(needle) ||
        (candidate.sourceRouteName ?? "").toLowerCase().includes(needle)
      );
    });
  }, [candidates, query, regionFilter]);

  if (!open || !route) return null;

  const vehicle = resolveVehicle(plan, route);
  const hasVehicle = vehicle !== null;
  const selectedCandidates = candidates.filter((candidate) =>
    selected.has(candidate.hotelId),
  );
  const selectedBags = selectedCandidates.reduce(
    (sum, candidate) => sum + candidate.effectiveBags,
    0,
  );
  const selectedRooms = selectedCandidates.reduce(
    (sum, candidate) => sum + candidate.rooms,
    0,
  );
  const selectedDays: PlanDay[] = [
    ...new Set(
      selectedCandidates.flatMap((candidate) => candidate.days),
    ),
  ];
  const projectedDayBags = projectRouteDayBags(
    route,
    selectedCandidates.map((candidate) => ({
      days: candidate.days,
      load_bags: candidate.effectiveBags,
    })),
  );
  const overDays = hasVehicle
    ? overCapacityDays(route, projectedDayBags, selectedDays)
    : [];
  const overCapacity = overDays.length > 0;
  const overSafeDays = hasVehicle
    ? selectedDays.filter((day) => projectedDayBags[day] > route.max_load)
    : [];
  const overSafeLoad = overSafeDays.length > 0;
  const capacityTone = overCapacity
    ? "over"
    : overSafeLoad
      ? "warn"
      : "ok";
  const filteredUnassigned = filtered.filter(
    (candidate) => candidate.kind === "unassigned",
  );
  const filteredRouteCandidates = filtered.filter(
    (candidate) => candidate.kind === "route",
  );
  const allVisibleSelected =
    filtered.length > 0 &&
    filtered.every((candidate) => selected.has(candidate.hotelId));

  function toggleHotel(hotelId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(hotelId)) next.delete(hotelId);
      else next.add(hotelId);
      return next;
    });
  }

  function toggleVisible() {
    const visibleIds = filtered.map((candidate) => candidate.hotelId);
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  }

  function renderCandidate(candidate: HotelCandidate) {
    if (!route) return null;
    const isSelected = selected.has(candidate.hotelId);
    const regionLabel =
      regionById.get(candidate.region)?.short_name ??
      `Region ${candidate.region}`;
    const blocks = stopCapacityBlocks(plan, route, {
      days: candidate.days,
      load_bags: candidate.effectiveBags,
    });
    return (
      <label
        key={candidate.hotelId}
        className={isSelected ? hotelOptionSelected : hotelOption}
      >
        <input
          className={hotelOptionInput}
          type="checkbox"
          checked={isSelected}
          onChange={() => toggleHotel(candidate.hotelId)}
        />
        <span
          className={isSelected ? hotelOptionCheckSelected : hotelOptionCheck}
          aria-hidden="true"
        >
          {isSelected && <Check size={11} />}
        </span>
        <span className={hotelOptionMain}>
          <b>{candidate.name}</b>
          <span>
            {candidate.kind === "route" ? (
              <>
                <span
                  className={hotelOptionDot}
                  style={{ background: candidate.sourceRouteColor }}
                />
                {candidate.sourceRouteName} · {regionLabel}
              </>
            ) : (
              `Master list · ${regionLabel}`
            )}
          </span>
        </span>
        <span className="flex flex-none flex-col items-end gap-px text-right">
          <span className={hotelOptionBags}>
            {bagLabel(candidate.effectiveBags)} · {roomLabel(candidate.rooms)}
          </span>
          {blocks.length > 0 && (
            <span className="text-[#7d5a24] text-[9px] font-semibold leading-[1.25]">
              Over capacity · {capacityBlockLabel(blocks)}
            </span>
          )}
        </span>
      </label>
    );
  }

  function handleAdd() {
    const selections: AddHotelSelection[] = [];
    for (const candidate of selectedCandidates) {
      if (candidate.kind === "route") {
        selections.push({ kind: "route", hotelId: candidate.hotelId });
      } else if (candidate.masterInput) {
        selections.push({ kind: "unassigned", hotel: candidate.masterInput });
      }
    }
    onAdd(selections);
  }

  return (
    <div
      className={dialogBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={cn(dialog, dialogWide)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-add-hotels-title"
      >
        <button
          type="button"
          className={dialogClose}
          onClick={onClose}
          aria-label="Close add hotels dialog"
        >
          <X size={16} />
        </button>

        <span className={dialogEyebrow}>
          <Plus size={12} />
          Add existing hotels
        </span>
        <h2 id="plan-add-hotels-title">
          Add hotels to {shortRouteName(route.name)}
        </h2>

        <div className={cn(hotelFilters, "mt-4")}>
          <label className={hotelSearch}>
            <Search size={14} />
            <input
              type="search"
              value={query}
              placeholder="Search hotels or routes…"
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search hotels"
              autoFocus
            />
          </label>
          <select
            className={hotelFilterSelect}
            value={regionFilter}
            onChange={(event) => setRegionFilter(event.target.value)}
            aria-label="Filter hotels by region"
          >
            <option value="all">All regions</option>
            {regionOptions.map((region) => (
              <option key={region.id} value={String(region.id)}>
                {region.label}
              </option>
            ))}
          </select>
        </div>

        <div className={hotelBulk}>
          <span>
            {filtered.length} hotel{filtered.length === 1 ? "" : "s"} ·{" "}
            {selected.size} selected
          </span>
          <button
            type="button"
            onClick={toggleVisible}
            disabled={filtered.length === 0}
          >
            {allVisibleSelected ? "Clear visible" : "Select all visible"}
          </button>
        </div>

        <div className={hotelList}>
          {masterLoading && masterHotels === null ? (
            <p className={hotelListEmpty}>Loading hotel master list…</p>
          ) : filtered.length === 0 ? (
            <p className={hotelListEmpty}>
              {candidates.length === 0
                ? "No hotels available to add. Create new hotels on the Hotels page first."
                : "No hotels match this search or region filter."}
            </p>
          ) : (
            <>
              {filteredUnassigned.length > 0 && (
                <>
                  <p className={hotelSectionLabel}>Not on any route</p>
                  {filteredUnassigned.map(renderCandidate)}
                </>
              )}
              {filteredRouteCandidates.length > 0 && (
                <>
                  <p className={hotelSectionLabel}>
                    On other routes — will move
                  </p>
                  {filteredRouteCandidates.map(renderCandidate)}
                </>
              )}
              {masterError && (
                <p className={hotelListEmpty}>{masterError}</p>
              )}
            </>
          )}
        </div>

        <div className={dialogCapacity}>
          <div className={dialogDayLoads}>
            {(["day1", "day2"] as const).map((day) => {
              const isAffected = selectedDays.includes(day);
              const dayTone = overDays.includes(day)
                ? "over"
                : hasVehicle && projectedDayBags[day] > route.max_load
                  ? "warn"
                  : "ok";
              return (
                <div className={capacity} key={day}>
                  <div className={capacityLabels}>
                    <span>
                      {dayLabel(day)} {projectedDayBags[day]}
                      {hasVehicle ? ` / ${route.nominal_cap}` : ""} bags
                    </span>
                    <span>
                      {hasVehicle
                        ? `${isAffected ? "affected" : "unchanged"} · safe ${route.max_load}`
                        : "no vehicle"}
                    </span>
                  </div>
                  {hasVehicle && (
                    <div className={capacityTrack}>
                      <span
                        className={cn(
                          capacityFill,
                          capacityFillTone[dayTone],
                        )}
                        style={{
                          width: `${Math.min(
                            100,
                            (projectedDayBags[day] /
                              Math.max(1, route.max_load)) *
                              100,
                          )}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p
            className={cn(
              capacityNote,
              capacityNoteTone[hasVehicle ? capacityTone : "ok"],
            )}
          >
            {!hasVehicle ? (
              <>No vehicle assigned — capacity will apply after you assign one.</>
            ) : overCapacity ? (
              <>
                <AlertTriangle size={12} />
                {overDays
                  .map(
                    (day) =>
                      `${dayLabel(day)} would carry ${projectedDayBags[day]} of ${route.nominal_cap} bags (+${
                        projectedDayBags[day] - route.nominal_cap
                      } over)`,
                  )
                  .join(" and ")}{" "}
                — you can still add them; assign a larger vehicle or adjust
                the route afterwards.
              </>
            ) : overSafeLoad ? (
              <>
                <AlertTriangle size={12} />
                {overSafeDays
                  .map(
                    (day) =>
                      `${dayLabel(day)} would carry ${projectedDayBags[day]} bags, above the safe load of ${route.max_load}`,
                  )
                  .join(" and ")}
                . This is a warning; the add is still allowed.
              </>
            ) : (
              <>Within the safe load for every affected day.</>
            )}
          </p>
        </div>

        <div className={dialogActions}>
          <span className={dialogSelection}>
            {selected.size} hotel{selected.size === 1 ? "" : "s"} ·{" "}
            {bagLabel(selectedBags)} · {roomLabel(selectedRooms)}
            {overCapacity && (
              <span className="text-[#7d5a24] font-semibold">
                {" "}
                · over capacity on {overDays.map(dayLabel).join(" & ")}
              </span>
            )}
          </span>
          <button type="button" className={btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btnPrimary}
            disabled={selected.size === 0}
            title={
              overCapacity
                ? `Over capacity — ${overDays
                    .map(
                      (day) =>
                        `${dayLabel(day)} ${projectedDayBags[day]}/${route.nominal_cap} bags`,
                    )
                    .join(", ")}. Adding is still allowed.`
                : undefined
            }
            onClick={handleAdd}
          >
            <Plus size={14} />
            {selected.size === 0
              ? "Add hotels"
              : `Add ${selected.size} hotel${selected.size === 1 ? "" : "s"}${
                  overCapacity ? " anyway" : ""
                }`}
          </button>
        </div>
      </div>
    </div>
  );
}

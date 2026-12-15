"use client";

import { Fragment, useEffect, useState, type DragEvent } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MapPin,
  PanelRight,
  Plus,
  Trash2,
  Wand2,
  WashingMachine,
  X,
} from "lucide-react";
import type {
  PlanDay,
  PlanDepot,
  PlanIssue,
  PlanLaundry,
  PlanRoute,
  PlanStop,
  PlanVehicle,
  PlanView,
} from "../../lib/plan";
import {
  depotLabel,
  laundryLabel,
  normalizeStopDays,
  routeDayBags,
} from "../../lib/plan";
import { cn } from "../ui/cn";
import {
  capacityFill,
  capacityFillTone,
  dropLine,
  routeCapacityTrack,
  routeCard,
  routeCardDropTarget,
  routeCardDropWarning,
  routeCardSelected,
  routeDayCap,
  routeDayCapLabel,
  routeDayCaps,
  routeDepotTag,
  routeDepotTagSecondary,
  routeDot,
  routeEmpty,
  routeHead,
  routeLaundryTag,
  routeMeta,
  routeName,
  routeStops,
  routeTag,
  routeTitle,
  routeTitleName,
  routeTool,
  routeToolDanger,
  routeTools,
  routeVehicleMissing,
  routeWarningTone,
  stopAction,
  stopActions,
  stopActionsVisible,
  stopDay,
  stopHandle,
  stopMain,
  stopName,
  stopNumber,
  stopRow,
  stopRowDragging,
  stopRowSelected,
} from "../ui/plan-styles";
import {
  capacityTone,
  formatRooms,
  shortRouteName,
  type DragState,
} from "./plan-types";

type PlanRouteCardProps = {
  route: PlanRoute;
  computed?: {
    total_hotels: number;
    total_bags: number;
    total_rooms: number;
    stops: {
      stop_number: number;
      arrival_time: string;
      departure_time: string;
    }[];
    return_hq: string;
    return_min: number;
  };
  depot: PlanDepot;
  laundry: PlanLaundry | null;
  assignedVehicle: PlanVehicle | null;
  isPrimaryDepot: boolean;
  isSelected: boolean;
  isDropRoute: boolean;
  dropWarningReason: string | null;
  isUpdating: boolean;
  isAllView: boolean;
  isDayView: boolean;
  isDailyView: boolean;
  view: PlanView;
  shiftEndMin: number;
  cardWarnings: PlanIssue[];
  selectedRouteId: string | null;
  selectedStopId: string | null;
  dragState: DragState | null;
  dropLineIndex: number | null;
  onSelectRoute: (routeId: string) => void;
  onSelectStop: (routeId: string, stopId: string) => void;
  onRouteDragOver: (event: DragEvent<HTMLElement>, route: PlanRoute) => void;
  onRouteDrop: (event: DragEvent<HTMLElement>, route: PlanRoute) => void;
  onStopDragOver: (
    event: DragEvent<HTMLElement>,
    route: PlanRoute,
    index: number,
  ) => void;
  onStopDrop: (
    event: DragEvent<HTMLElement>,
    route: PlanRoute,
    index: number,
  ) => void;
  onBeginDrag: (
    event: DragEvent<HTMLElement>,
    route: PlanRoute,
    stop: PlanStop,
  ) => void;
  onEndDrag: () => void;
  onUnassignStop: (hotelId: string) => void;
  onSetStopDays: (hotelId: string, days: PlanDay[]) => void;
  onMoveWithinRoute: (
    routeId: string,
    fromIndex: number,
    delta: -1 | 1,
  ) => void;
  onOpenAddHotels: (routeId: string) => void;
  onOpenSummary: (routeId: string) => void;
  onOptimizeRoute: (routeId: string) => void;
  onDeleteRoute: (routeId: string) => void;
};

export function PlanRouteCard({
  route,
  computed,
  depot,
  laundry,
  assignedVehicle,
  isPrimaryDepot,
  isSelected,
  isDropRoute,
  dropWarningReason,
  isUpdating,
  isAllView,
  isDayView,
  isDailyView,
  view,
  shiftEndMin,
  cardWarnings,
  selectedRouteId,
  selectedStopId,
  dragState,
  dropLineIndex,
  onSelectRoute,
  onSelectStop,
  onRouteDragOver,
  onRouteDrop,
  onStopDragOver,
  onStopDrop,
  onBeginDrag,
  onEndDrag,
  onUnassignStop,
  onSetStopDays,
  onMoveWithinRoute,
  onOpenAddHotels,
  onOpenSummary,
  onOptimizeRoute,
  onDeleteRoute,
}: PlanRouteCardProps) {
  const tone = capacityTone(computed?.total_bags ?? 0, route);
  const isDropWarning = dropWarningReason !== null;
  const dayBags = assignedVehicle ? routeDayBags(route) : null;
  const overCapDays =
    assignedVehicle && dayBags
      ? (["day1", "day2"] as const).filter(
          (day) => dayBags[day] > route.nominal_cap,
        )
      : [];
  const overSafeDays =
    assignedVehicle && dayBags
      ? (["day1", "day2"] as const).filter(
          (day) =>
            dayBags[day] > route.max_load &&
            dayBags[day] <= route.nominal_cap,
        )
      : [];
  const [expanded, setExpanded] = useState(() => isSelected);

  // Selecting the route elsewhere (map, inspector) reveals its hotels too.
  useEffect(() => {
    if (isSelected) setExpanded(true);
  }, [isSelected]);

  return (
    <section
      className={cn(
        isDropRoute
          ? routeCardDropTarget
          : isDropWarning
            ? routeCardDropWarning
            : isSelected
              ? routeCardSelected
              : routeCard,
      )}
      onDragOver={(event) => onRouteDragOver(event, route)}
      onDrop={(event) => onRouteDrop(event, route)}
    >
      {/* Route Card Header */}
      <button
        type="button"
        className={routeHead}
        onClick={() => {
          onSelectRoute(route.route_id);
          setExpanded((value) => !value);
        }}
        aria-pressed={isSelected}
        aria-expanded={expanded}
        title={expanded ? "Hide hotels" : "Show hotels"}
      >
        <span className={routeDot} style={{ background: route.color }} />
        <span className={routeTitle}>
          <b className={routeTitleName}>
            <span className={routeName}>{shortRouteName(route.name)}</span>
            <span
              className={
                isPrimaryDepot ? routeDepotTag : routeDepotTagSecondary
              }
            >
              {depotLabel(depot)}
            </span>
            {laundry && (
              <span className={routeLaundryTag}>
                <WashingMachine size={9} />
                {laundryLabel(laundry)}
              </span>
            )}
            {!assignedVehicle && (
              <span
                className={routeVehicleMissing}
                title="Assign a vehicle to enable capacity warnings"
              >
                No vehicle
              </span>
            )}
            {route.is_custom && <span className={routeTag}>Custom</span>}
          </b>
          <span className={routeMeta}>
            {computed?.total_hotels ?? 0} stops ·{" "}
            {formatRooms(computed?.total_rooms ?? 0)}
            {isUpdating ? " · updating path…" : ""}
            {isDropWarning ? " · over capacity if moved" : ""}
          </span>
        </span>
        <span
          className={`flex-none text-muted transition-transform duration-150 ${
            expanded ? "" : "-rotate-90"
          }`}
          aria-hidden="true"
        >
          <ChevronDown size={15} />
        </span>
      </button>

      {/* Capacity meter */}
      {isDayView && assignedVehicle && (
        <div className={routeCapacityTrack} aria-hidden="true">
          <span
            className={cn(capacityFill, capacityFillTone[tone])}
            style={{
              width: `${Math.min(
                100,
                ((computed?.total_bags ?? 0) / route.max_load) * 100,
              )}%`,
            }}
          />
        </div>
      )}

      {/* Day loads in All view so capacity limits are visible before dragging */}
      {isAllView && assignedVehicle && dayBags && (
        <div className={routeDayCaps} aria-label="Day loads">
          {(["day1", "day2"] as const).map((day) => {
            const bags = dayBags[day];
            const dayTone = capacityTone(bags, route);
            return (
              <span
                key={day}
                className={routeDayCap[dayTone]}
                title={`${day === "day1" ? "Day 1" : "Day 2"}: ${bags} of ${route.nominal_cap} bags · safe load ${route.max_load}`}
              >
                <span className={routeDayCapLabel}>
                  {day === "day1" ? "D1" : "D2"}
                </span>
                {bags}/{route.nominal_cap}
              </span>
            );
          })}
          <span className="ml-auto text-[10px] font-medium text-faint">
            safe {route.max_load}
          </span>
        </div>
      )}

      {/* Capacity warning while dragging a stop — dropping is still allowed */}
      {dropWarningReason && (
        <div className={routeWarningTone.warning} role="status">
          <AlertTriangle size={12} />
          <span>Warning — over capacity if moved: {dropWarningReason}</span>
        </div>
      )}

      {/* Persistent capacity warnings in All view (warnings only, never blocking) */}
      {isAllView && assignedVehicle && dayBags && overCapDays.length > 0 && (
        <div className={routeWarningTone.error} role="status">
          <AlertTriangle size={12} />
          <span>
            Over capacity —{" "}
            {overCapDays
              .map(
                (day) =>
                  `${day === "day1" ? "Day 1" : "Day 2"} ${dayBags[day]}/${route.nominal_cap} (+${
                    dayBags[day] - route.nominal_cap
                  } over)`,
              )
              .join(" · ")}
          </span>
        </div>
      )}
      {isAllView &&
        assignedVehicle &&
        dayBags &&
        overCapDays.length === 0 &&
        overSafeDays.length > 0 && (
          <div className={routeWarningTone.warning} role="status">
            <AlertTriangle size={12} />
            <span>
              Above safe load —{" "}
              {overSafeDays
                .map(
                  (day) =>
                    `${day === "day1" ? "Day 1" : "Day 2"} ${dayBags[day]}/${route.max_load}`,
                )
                .join(" · ")}
            </span>
          </div>
        )}

      {/* Warnings */}
      {cardWarnings.slice(0, 2).map((issue) => (
        <div
          key={`${issue.day ?? "day"}-${issue.code}-${issue.stop_id ?? "route"}`}
          className={routeWarningTone[issue.severity]}
        >
          <AlertTriangle size={12} />
          <span>
            {issue.code === "over_nominal_capacity"
              ? `${(computed?.total_bags ?? 0) - route.nominal_cap} bags over the vehicle limit`
              : issue.code === "over_safe_capacity"
                ? `${(computed?.total_bags ?? 0) - route.max_load} bags over the safe load`
                : `Returns ${computed?.return_hq} · ${
                    (computed?.return_min ?? 0) - shiftEndMin
                  } min past shift`}
          </span>
        </div>
      ))}

      {/* Custom Route Tools */}
      {expanded && isAllView && route.is_custom && (
        <div className={routeTools}>
          <button
            type="button"
            className={routeTool}
            onClick={() => onOpenAddHotels(route.route_id)}
          >
            <Plus size={11} />
            Add hotels
          </button>
          <button
            type="button"
            className={routeTool}
            onClick={() => onOptimizeRoute(route.route_id)}
            disabled={route.stops.length < 3}
            title={
              route.stops.length < 3
                ? "Add at least three stops to optimize"
                : "Polish this route's stop order"
            }
          >
            <Wand2 size={11} />
            Optimize
          </button>
          <button
            type="button"
            className={routeToolDanger}
            onClick={() => onDeleteRoute(route.route_id)}
            title={
              route.stops.length > 0
                ? "Delete this route and return its hotels to the original plan"
                : "Delete this custom route"
            }
          >
            <Trash2 size={11} />
            Delete
          </button>
        </div>
      )}

      {/* Stop Items */}
      {expanded && (
      <div className={routeStops}>
        {route.stops.length === 0 && (
          <div className={routeEmpty}>
            <MapPin size={13} />
            {route.is_custom
              ? "New route · add hotels to start"
              : isDailyView
                ? "No daily hotels on this route."
                : isDayView
                  ? `No hotels on ${view === "day1" ? "Day 1" : "Day 2"}.`
                  : "Drop a stop here"}
          </div>
        )}
        {route.stops.map((stop, index) => {
          const computedStop = computed?.stops[index];
          const isStopSelected =
            selectedRouteId === route.route_id &&
            selectedStopId === stop.hotel_id;
          const stopDays = normalizeStopDays(stop);
          const dayValue =
            stopDays.length === 2
              ? "both"
              : stopDays.length === 0
                ? "none"
                : stopDays[0];

          return (
            <Fragment key={stop.hotel_id}>
              {dropLineIndex === index && <div className={dropLine} />}
              <div
                className={cn(
                  "plan-stop",
                  isStopSelected ? stopRowSelected : stopRow,
                  dragState?.hotelId === stop.hotel_id && stopRowDragging,
                )}
                onClick={() => onSelectStop(route.route_id, stop.hotel_id)}
                onDragOver={(event) => onStopDragOver(event, route, index)}
                onDrop={(event) => onStopDrop(event, route, index)}
              >
                {isAllView && (
                  <span
                    className={stopHandle}
                    draggable
                    onDragStart={(event) => onBeginDrag(event, route, stop)}
                    onDragEnd={onEndDrag}
                    title="Drag to reorder or move to another route"
                    aria-label={`Drag ${stop.name}`}
                  >
                    <GripVertical size={14} />
                  </span>
                )}
                <span
                  className={stopNumber}
                  style={{ background: route.color }}
                >
                  {computedStop?.stop_number ?? index + 1}
                </span>
                <span className={stopMain}>
                  <span className={stopName}>{stop.name}</span>
                </span>
                <select
                  className={stopDay}
                  value={dayValue}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => {
                    const value = event.target.value;
                    const nextDays: PlanDay[] =
                      value === "both"
                        ? ["day1", "day2"]
                        : value === "day1"
                          ? ["day1"]
                          : value === "day2"
                            ? ["day2"]
                            : [];
                    onSetStopDays(stop.hotel_id, nextDays);
                  }}
                  title="Change this hotel's day"
                  aria-label={`Day assignment for ${stop.name}`}
                >
                  <option value="both">Both</option>
                  <option value="day1">Day 1</option>
                  <option value="day2">Day 2</option>
                </select>
                {isAllView && (
                  <span
                    className={
                      isStopSelected ? stopActionsVisible : stopActions
                    }
                  >
                    <button
                      type="button"
                      className={stopAction}
                      onClick={(event) => {
                        event.stopPropagation();
                        onMoveWithinRoute(route.route_id, index, -1);
                      }}
                      disabled={index === 0}
                      title="Move up"
                      aria-label={`Move ${stop.name} up`}
                    >
                      <ChevronUp size={13} />
                    </button>
                    <button
                      type="button"
                      className={stopAction}
                      onClick={(event) => {
                        event.stopPropagation();
                        onMoveWithinRoute(route.route_id, index, 1);
                      }}
                      disabled={index === route.stops.length - 1}
                      title="Move down"
                      aria-label={`Move ${stop.name} down`}
                    >
                      <ChevronDown size={13} />
                    </button>
                    <button
                      type="button"
                      className={stopAction}
                      onClick={(event) => {
                        event.stopPropagation();
                        onUnassignStop(stop.hotel_id);
                      }}
                      title="Move to Not on any route (temporary)"
                      aria-label={`Move ${stop.name} to Not on any route`}
                    >
                      <X size={13} />
                    </button>
                  </span>
                )}
              </div>
            </Fragment>
          );
        })}
        {dropLineIndex === route.stops.length && (
          <div className={dropLine} />
        )}
        <button
          type="button"
          className="mt-[8px] inline-flex items-center justify-center gap-1.5 h-[34px] rounded-md border border-line bg-paper text-[13px] font-bold text-ink-soft transition-colors hover:border-line-strong hover:bg-bone hover:text-ink"
          onClick={() => onOpenSummary(route.route_id)}
          title="Open route summary"
        >
          <PanelRight size={12} />
          Route summary
        </button>
      </div>
      )}
    </section>
  );
}


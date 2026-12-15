"use client";

import Link from "next/link";
import { useState, type DragEvent } from "react";
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  GripVertical,
  Plus,
  Route,
  Warehouse,
} from "lucide-react";
import type {
  Plan,
  PlanDay,
  PlanDepot,
  PlanIssue,
  PlanRoute,
  PlanStop,
  PlanView,
} from "../../lib/plan";
import {
  resolveLaundry,
  resolveVehicle,
  routeDepot,
  routeDepotId,
  stopCapacityBlocks,
} from "../../lib/plan";
import type { PlanSummary } from "../../lib/plan-store";
import { cn } from "../ui/cn";
import {
  dayFilter,
  dayFilterButton,
  dayFilterButtonActive,
  dragSummaryOk,
  dragSummaryWarning,
  modeButton,
  modeButtonActive,
  modeSwitchSidebar,
  newRoute,
  newRouteGhost,
  routeDot,
  routeEmpty,
  routeMeta,
  routeName,
  routeTitle,
  routeTitleName,
  sidebar,
  sidebarHead,
  sidebarHint,
  sidebarRoutes,
  sidebarRoutesWarehouse,
  sidebarTitle,
  stopHandle,
  stopMain,
  stopName,
  switcher,
  switcherPicker,
  switcherSave,
  switcherSelect,
  unassignedCard,
  unassignedCardDrop,
  unassignedCount,
  unassignedHead,
  unassignedList,
  unassignedMeta,
  unassignedSelect,
} from "../ui/plan-styles";
import {
  DAY_VIEW_OPTIONS,
  ROUTE_WARNING_CODES,
  capacityBlockLabel,
  formatBags,
  formatDays,
  formatRooms,
  shortRouteName,
  type DragState,
  type DropTarget,
  type UnassignedHotel,
} from "./plan-types";
import { PlanRouteCard } from "./plan-route-card";

type PlanSidebarProps = {
  cityId: string;
  plan: Plan;
  viewPlan: Plan;
  currentPlanId: string;
  planList: PlanSummary[];
  planSwitching: boolean;
  view: PlanView;
  viewCounts: Record<PlanView, number>;
  computedById: Map<
    string,
    {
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
    }
  >;
  depots: PlanDepot[];
  selectedRouteId: string | null;
  selectedStopId: string | null;
  dragState: DragState | null;
  draggedStop: PlanStop | null;
  dropTarget: DropTarget | null;
  issuesByRoute: Map<string, PlanIssue[]>;
  updatingRoutes: Set<string>;
  unassignedHotels: UnassignedHotel[];
  selectedUnassignedId: string | null;
  onSwitchPlan: (planId: string) => void;
  onOpenSaveAs: () => void;
  onChangeView: (view: PlanView) => void;
  onOpenCreateRoute: () => void;
  onOpenNewFacility: (role: "warehouse" | "laundry") => void;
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
  onBeginUnassignedDrag: (
    event: DragEvent<HTMLElement>,
    hotel: UnassignedHotel,
  ) => void;
  onEndDrag: () => void;
  onAssignUnassigned: (hotelId: string, routeId: string) => void;
  onSelectUnassigned: (hotelId: string) => void;
  onUnassignStop: (hotelId: string) => void;
  onSetStopDays: (hotelId: string, days: PlanDay[]) => void;
  onMoveWithinRoute: (
    routeId: string,
    fromIndex: number,
    delta: -1 | 1,
  ) => void;
  onOpenAddHotels: (routeId: string) => void;
  onOpenRouteSummary: (routeId: string) => void;
  onOptimizeRoute: (routeId: string) => void;
  onDeleteRoute: (routeId: string) => void;
  onAssignDepot: (routeId: string, depotId: string) => void;
};

export function PlanSidebar({
  cityId,
  plan,
  viewPlan,
  currentPlanId,
  planList,
  planSwitching,
  view,
  viewCounts,
  computedById,
  depots,
  selectedRouteId,
  selectedStopId,
  dragState,
  draggedStop,
  dropTarget,
  issuesByRoute,
  updatingRoutes,
  unassignedHotels,
  selectedUnassignedId,
  onSwitchPlan,
  onOpenSaveAs,
  onChangeView,
  onOpenCreateRoute,
  onOpenNewFacility,
  onSelectRoute,
  onSelectStop,
  onRouteDragOver,
  onRouteDrop,
  onStopDragOver,
  onStopDrop,
  onBeginDrag,
  onBeginUnassignedDrag,
  onEndDrag,
  onAssignUnassigned,
  onSelectUnassigned,
  onUnassignStop,
  onSetStopDays,
  onMoveWithinRoute,
  onOpenAddHotels,
  onOpenRouteSummary,
  onOptimizeRoute,
  onDeleteRoute,
  onAssignDepot,
}: PlanSidebarProps) {
  const isAllView = view === "all";
  const isDayView = view === "day1" || view === "day2";
  const isDailyView = view === "daily";
  const [unassignedOpen, setUnassignedOpen] = useState(true);
  const [trayDragOver, setTrayDragOver] = useState(false);
  const draggingRouteStop = Boolean(
    dragState && dragState.sourceRouteId !== null,
  );
  const showUnassignedTray =
    unassignedHotels.length > 0 || draggingRouteStop;
  const dragOverCapacityRoutes =
    dragState && draggedStop
      ? viewPlan.routes.filter(
          (route) =>
            route.route_id !== dragState.sourceRouteId &&
            stopCapacityBlocks(plan, route, draggedStop).length > 0,
        )
      : [];

  return (
    <aside className={sidebar} aria-label="Route board">
      {/* Plan Switcher */}
      <div className={switcher}>
        <label className={switcherPicker}>
          <span>Plan</span>
          <select
            className={switcherSelect}
            value={currentPlanId}
            onChange={(event) => void onSwitchPlan(event.target.value)}
            disabled={planSwitching}
            aria-label="Select plan"
          >
            {planList.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={switcherSave}
          onClick={onOpenSaveAs}
          title="Save this plan under a name"
        >
          <Plus size={11} />
          Save as
        </button>
      </div>

      {/* Sidebar Head */}
      <div className={sidebarHead}>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h2 className={sidebarTitle}>Route board</h2>
          <button
            type="button"
            className={newRoute}
            onClick={onOpenCreateRoute}
          >
            <Plus size={12} />
            New route
          </button>
          <span className={sidebarHint}>
            {isAllView ? (
              <>
                <GripVertical size={13} />
                Drag to reorder
              </>
            ) : (
              <>
                <CalendarDays size={13} />
                Move hotels by day
              </>
            )}
          </span>
        </div>
      </div>

      {/* Day Filter Tabs */}
      <div
          className={dayFilter}
          role="group"
          aria-label="Hotel day view"
        >
          {DAY_VIEW_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              className={
                view === option.key
                  ? dayFilterButtonActive
                  : dayFilterButton
              }
              aria-pressed={view === option.key}
              onClick={() => onChangeView(option.key)}
            >
              <span>{option.label}</span>
              <b>{viewCounts[option.key]}</b>
            </button>
          ))}
      </div>

      {/* Routes List */}
      <div className={sidebarRoutes}>
          {dragState && draggedStop && (
            <div
              className={
                dragOverCapacityRoutes.length > 0
                  ? dragSummaryWarning
                  : dragSummaryOk
              }
              role="status"
            >
              <AlertTriangle size={12} />
              <span>
                Moving <b>{draggedStop.name}</b> (
                {formatBags(draggedStop.load_bags)}) ·{" "}
                {dragOverCapacityRoutes.length === 0
                  ? "every route has capacity"
                  : `warning: ${dragOverCapacityRoutes.length} route${
                      dragOverCapacityRoutes.length === 1 ? "" : "s"
                    } would exceed capacity: ${dragOverCapacityRoutes
                      .map((route) => shortRouteName(route.name))
                      .join(", ")}`}
              </span>
            </div>
          )}
          {showUnassignedTray && (
            <section
              className={cn(
                unassignedCard,
                (trayDragOver || dropTarget?.routeId === "__unassigned__") &&
                  unassignedCardDrop,
              )}
              aria-label="Not on any route"
              onDragOver={(event) => {
                if (!draggingRouteStop) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = "move";
                setTrayDragOver(true);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node)) {
                  return;
                }
                setTrayDragOver(false);
              }}
              onDrop={(event) => {
                if (!dragState || dragState.sourceRouteId === null) return;
                event.preventDefault();
                event.stopPropagation();
                const hotelId = dragState.hotelId;
                setTrayDragOver(false);
                onEndDrag();
                onUnassignStop(hotelId);
              }}
            >
              <button
                type="button"
                className={unassignedHead}
                onClick={() => setUnassignedOpen((value) => !value)}
                aria-expanded={unassignedOpen}
                title={
                  unassignedOpen
                    ? "Collapse Not on any route"
                    : "Expand Not on any route"
                }
              >
                <span
                  className={routeDot}
                  style={{ background: "#45564c" }}
                />
                <span className={routeTitle}>
                  <b className={routeTitleName}>
                    <span className={routeName}>Not on any route</span>
                  </b>
                  <span className={routeMeta}>
                    {unassignedHotels.length === 0
                      ? "Drop a stop here to remove it from its route"
                      : "Drag to a route · drop stops here to remove"}
                  </span>
                </span>
                <span className={unassignedCount}>
                  {unassignedHotels.length}
                </span>
                <span
                  className={`flex-none text-muted transition-transform duration-150 ${
                    unassignedOpen ? "" : "-rotate-90"
                  }`}
                  aria-hidden="true"
                >
                  <ChevronDown size={15} />
                </span>
              </button>
              {unassignedOpen && (
                <div className={unassignedList}>
                  {unassignedHotels.length === 0 ? (
                    <div className={routeEmpty}>
                      Drop any stop here to take it out of its route while you
                      plan.
                    </div>
                  ) : (
                    unassignedHotels.map((hotel) => (
                      <div
                        key={hotel.hotelId}
                        className={cn(
                          "unassigned-stop group/stop relative flex items-center gap-1.5 px-[5px] py-[5px] rounded-lg cursor-pointer transition-colors",
                          selectedUnassignedId === hotel.hotelId
                            ? "bg-[#e8eeea]"
                            : "hover:bg-[rgba(240,235,221,0.45)]",
                        )}
                        title={`${hotel.name}${hotel.regionName ? ` · ${hotel.regionName}` : ""}`}
                        onClick={() => onSelectUnassigned(hotel.hotelId)}
                      >
                        <span
                          className={stopHandle}
                          draggable
                          onDragStart={(event) =>
                            onBeginUnassignedDrag(event, hotel)
                          }
                          onDragEnd={onEndDrag}
                          title="Drag onto a route to add this hotel"
                          aria-label={`Drag ${hotel.name}`}
                        >
                          <GripVertical size={14} />
                        </span>
                        <span className={stopMain}>
                          <span className={stopName}>{hotel.name}</span>
                          <span className={unassignedMeta}>
                            {formatDays(hotel.days)} ·{" "}
                            {formatBags(hotel.loadBags)} ·{" "}
                            {formatRooms(hotel.rooms)}
                          </span>
                        </span>
                        <select
                          className={unassignedSelect}
                          value=""
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => {
                            if (!event.target.value) return;
                            onAssignUnassigned(hotel.hotelId, event.target.value);
                          }}
                          title={`Add ${hotel.name} to a route`}
                          aria-label={`Add ${hotel.name} to a route`}
                        >
                          <option value="">Add to…</option>
                          {plan.routes.map((route) => (
                            <option key={route.route_id} value={route.route_id}>
                              {shortRouteName(route.name)}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          )}
          {viewPlan.routes.map((route) => {
            const computed = computedById.get(route.route_id);
            if (!computed) return null;
            const depot = routeDepot(plan, route);
            const laundry = resolveLaundry(plan, route);
            const assignedVehicle = resolveVehicle(plan, route);
            const isSelected = selectedRouteId === route.route_id;
            const isDropRoute = dropTarget?.routeId === route.route_id;
            const dropBlocks =
              dragState &&
              draggedStop &&
              dragState.sourceRouteId !== route.route_id
                ? stopCapacityBlocks(plan, route, draggedStop)
                : [];
            const dropWarningReason =
              dropBlocks.length > 0 ? capacityBlockLabel(dropBlocks) : null;
            const routeIssues = issuesByRoute.get(route.route_id) ?? [];
            const cardWarnings = isDayView
              ? routeIssues.filter(
                  (issue) =>
                    ROUTE_WARNING_CODES.has(issue.code) &&
                    (assignedVehicle || !issue.code.startsWith("over_")),
                )
              : [];
            const isUpdating = updatingRoutes.has(route.route_id);
            const dropLineIndex =
              isDropRoute && dropTarget?.index !== null
                ? dropTarget?.index
                : null;

            return (
              <PlanRouteCard
                key={route.route_id}
                route={route}
                computed={computed}
                depot={depot}
                laundry={laundry}
                assignedVehicle={assignedVehicle}
                isPrimaryDepot={depot.id === plan.depot.id}
                isSelected={isSelected}
                isDropRoute={isDropRoute}
                dropWarningReason={dropWarningReason}
                isUpdating={isUpdating}
                isAllView={isAllView}
                isDayView={isDayView}
                isDailyView={isDailyView}
                view={view}
                shiftEndMin={plan.shift.end_min}
                cardWarnings={cardWarnings}
                selectedRouteId={selectedRouteId}
                selectedStopId={selectedStopId}
                dragState={dragState}
                dropLineIndex={dropLineIndex ?? null}
                onSelectRoute={onSelectRoute}
                onSelectStop={onSelectStop}
                onRouteDragOver={onRouteDragOver}
                onRouteDrop={onRouteDrop}
                onStopDragOver={onStopDragOver}
                onStopDrop={onStopDrop}
                onBeginDrag={onBeginDrag}
                onEndDrag={onEndDrag}
                onUnassignStop={onUnassignStop}
                onSetStopDays={onSetStopDays}
                onMoveWithinRoute={onMoveWithinRoute}
                onOpenAddHotels={onOpenAddHotels}
                onOpenSummary={onOpenRouteSummary}
                onOptimizeRoute={onOptimizeRoute}
                onDeleteRoute={onDeleteRoute}
              />
            );
          })}
        </div>
    </aside>
  );
}


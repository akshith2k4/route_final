"use client";

import type { RefObject } from "react";
import PlanCanvasMap, {
  type PlanCanvasMapHandle,
} from "../plan-canvas-map";
import type { HexMap, RegionMeta } from "../../lib/coverage";
import type {
  Plan,
  PlanComputation,
  PlanLaundry,
  PlanRoute,
  PlanView,
} from "../../lib/plan";
import {
  depotLabel,
  laundryLabel,
  routeDepot,
} from "../../lib/plan";
import {
  mapOverlay,
  mapOverlayKicker,
  mapOverlayMeta,
  mapOverlayTitle,
  mapStage,
} from "../ui/plan-styles";
import { shortRouteName, type UnassignedHotel } from "./plan-types";

type PlanMapStageProps = {
  mapRef: RefObject<PlanCanvasMapHandle | null>;
  center: { lat: number; lon: number };
  zoom: number;
  minZoom: number;
  maxZoom: number;
  viewPlan: Plan;
  routes: PlanComputation["routes"];
  selectedRouteId: string | null;
  selectedStopId: string | null;
  geometries: Record<string, [number, number][]>;
  regions: RegionMeta[];
  hexMap: HexMap;
  view: PlanView;
  viewLabel: string;
  selectedRoute: PlanRoute | null;
  selectedComputed: {
    total_bags: number;
    total_rooms: number;
    total_dist_km: number;
  } | null;
  selectedLaundry: PlanLaundry | null;
  totalHotels: number;
  totalRooms: number;
  plan: Plan;
  unassignedHotels: UnassignedHotel[];
  selectedUnassignedId: string | null;
  onSelectRoute: (routeId: string) => void;
  onSelectStop: (routeId: string, stopId: string) => void;
  onSelectUnassigned: (hotelId: string) => void;
};

export function PlanMapStage({
  mapRef,
  center,
  zoom,
  minZoom,
  maxZoom,
  viewPlan,
  routes,
  selectedRouteId,
  selectedStopId,
  geometries,
  regions,
  hexMap,
  view,
  viewLabel,
  selectedRoute,
  selectedComputed,
  selectedLaundry,
  totalHotels,
  totalRooms,
  plan,
  unassignedHotels,
  selectedUnassignedId,
  onSelectRoute,
  onSelectStop,
  onSelectUnassigned,
}: PlanMapStageProps) {
  return (
    <section className={mapStage} aria-label="Plan map">
      <PlanCanvasMap
        ref={mapRef}
        center={center}
        zoom={zoom}
        minZoom={minZoom}
        maxZoom={maxZoom}
        plan={viewPlan}
        routes={routes}
        selectedRouteId={selectedRouteId}
        selectedStopId={selectedStopId}
        geometries={geometries}
        regions={regions}
        hexMap={hexMap}
        unassignedHotels={unassignedHotels}
        selectedUnassignedId={selectedUnassignedId}
        onSelectRoute={onSelectRoute}
        onSelectStop={onSelectStop}
        onSelectUnassigned={onSelectUnassigned}
      />

      {/* Zoom Controls */}
      <div className="absolute top-4 right-4 z-[6] flex items-center gap-px p-1 border border-line-strong rounded-xl bg-[#ffffff]/95 shadow-lg backdrop-blur-md max-[760px]:top-3 max-[760px]:right-3">
        <button
          type="button"
          className="grid w-8 h-8 place-items-center rounded-lg text-ink-soft bg-bone hover:bg-bone-deep transition-colors font-bold text-base"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          className="grid w-8 h-8 place-items-center rounded-lg text-ink-soft bg-bone hover:bg-bone-deep transition-colors font-bold text-base"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Zoom in"
        >
          +
        </button>
        <span className="w-px h-5 mx-1 bg-line" />
        <button
          type="button"
          className="h-8 px-2.5 rounded-lg text-ink-soft bg-bone hover:bg-bone-deep transition-colors text-[12px] font-semibold whitespace-nowrap"
          onClick={() => mapRef.current?.fitPlan()}
        >
          Fit plan
        </button>
      </div>

      {/* Map Overlay Badge */}
      <div className={mapOverlay}>
        <span className={mapOverlayKicker}>
          Plan canvas{view === "all" ? "" : ` · ${viewLabel}`}
        </span>
        <b className={mapOverlayTitle}>
          {selectedRoute ? shortRouteName(selectedRoute.name) : "All routes"}
        </b>
        <span className={mapOverlayMeta}>
          {selectedRoute
            ? `${selectedRoute.stops.length} stops · ${
                selectedComputed?.total_bags ?? 0
              } bags · ${selectedComputed?.total_rooms ?? 0} rooms · ${
                selectedComputed?.total_dist_km ?? 0
              } km · ${depotLabel(routeDepot(plan, selectedRoute))}${
                selectedLaundry ? ` · via ${laundryLabel(selectedLaundry)}` : ""
              }`
            : `${viewPlan.routes.length} routes · ${totalHotels} hotels · ${totalRooms} rooms${
                unassignedHotels.length > 0
                  ? ` · ${unassignedHotels.length} not on any route`
                  : ""
              }`}
        </span>
      </div>
    </section>
  );
}


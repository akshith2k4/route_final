"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  Plus,
} from "lucide-react";
import CoverageMap, {
  type CoverageMapHandle,
} from "./coverage-map";
import DispatchPanel from "./dispatch-panel";
import StudioPanel from "./studio-panel";
import {
  type CoordinateResult,
  type DispatchRoute,
  type DispatchStop,
  type HexMap,
  type Hotel,
  type RegionMeta,
  type StudioDepot,
  type StudioVehicle,
} from "../lib/coverage";
import CitySwitcher from "./city-switcher";
import ManualRouteBuilder from "./manual-route-builder";

type CoverageAppProps = {
  cityId: string;
  cityName: string;
  cities: { id: string; name: string }[];
  cityCenter: { lat: number; lon: number };
  defaultZoom: number;
  minZoom: number;
  maxZoom: number;
  h3Resolution: number;
  /** City road estimates and region adjacency for the studio solver. */
  roadFactor: number;
  avgSpeedKmh: number;
  regionAdjacency: Record<string, string[]>;
  /** Daily fleet shift seeded from the city's onboarding settings. */
  shiftStart?: string;
  shiftEnd?: string;
  regions: RegionMeta[];
  hotels: Hotel[];
  hexMap: HexMap;
  routes?: DispatchRoute[];
  manualRoutes?: DispatchRoute[];
  depots?: StudioDepot[];
  vehicles?: StudioVehicle[];
  initialWorkspace?: "manual" | "dispatch" | "studio";
};

export default function CoverageApp({
  cityId,
  cityName,
  cities,
  cityCenter,
  defaultZoom,
  minZoom,
  maxZoom,
  h3Resolution,
  roadFactor,
  avgSpeedKmh,
  regionAdjacency,
  shiftStart = "07:00",
  shiftEnd = "17:00",
  regions: regionData,
  hotels,
  hexMap,
  routes = [],
  manualRoutes: manualRoutesProp = [],
  depots = [],
  vehicles = [],
  initialWorkspace = "manual",
}: CoverageAppProps) {
  const manualRoutes = useMemo(
    () => manualRoutesProp,
    [manualRoutesProp],
  );
  const [buildingManualRoutes, setBuildingManualRoutes] = useState(false);
  const regions = useMemo(
    () => [...regionData].sort((a, b) => a.id - b.id),
    [regionData],
  );

// Feature flag: set to true to reveal Dispatch and Studio workspaces in UI
const SHOW_DISPATCH_AND_STUDIO = false;

  const [activeWorkspace, setActiveWorkspace] = useState<
    "manual" | "dispatch" | "studio"
  >(SHOW_DISPATCH_AND_STUDIO ? initialWorkspace : "manual");
  const [simulatedRoutes, setSimulatedRoutes] = useState<DispatchRoute[]>(routes);
  const [simulatedDepots, setSimulatedDepots] = useState<StudioDepot[]>(depots);

  const primaryDepot = useMemo(() => {
    const primary =
      depots.find((depot) => depot.isPrimary) ?? depots[0] ?? null;
    if (!primary) {
      return {
        name: `${cityName} Depot`,
        latitude: cityCenter.lat,
        longitude: cityCenter.lon,
      };
    }
    return {
      name: primary.name,
      latitude: primary.latitude,
      longitude: primary.longitude,
    };
  }, [depots, cityName, cityCenter]);

  const handleApplySimulatedRoutes = useCallback(
    (newRoutes: DispatchRoute[], newDepots: StudioDepot[]) => {
      setSimulatedRoutes(newRoutes);
      setSimulatedDepots(newDepots);
      setSelectedRouteIndex(null);
      setSelectedStopNumber(null);
    },
    [],
  );

  const [selectedRouteIndex, setSelectedRouteIndex] = useState<number | null>(null);
  const [selectedStopNumber, setSelectedStopNumber] = useState<number | null>(null);
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<number | null>(null);

  const handleSelectRoute = useCallback((index: number | null) => {
    setSelectedRouteIndex(index);
    setSelectedStopNumber(null);
    if (index !== null) {
      mapRef.current?.focusRoute(index);
    }
  }, []);

  const handleSelectStop = useCallback((stop: DispatchStop) => {
    setSelectedStopNumber(stop.stop_number);
    mapRef.current?.focusStop(stop.lat, stop.lon);
  }, []);

  const handleFocusRoute = useCallback((index: number) => {
    mapRef.current?.focusRoute(index);
  }, []);

  const handleFocusStop = useCallback((lat: number, lon: number) => {
    mapRef.current?.focusStop(lat, lon);
  }, []);

  const [selectedRegion, setSelectedRegion] = useState<number | null>(
    () => regions[0]?.id ?? null,
  );
  const [hoveredRegion, setHoveredRegion] = useState<number | null>(null);
  const [activeHotel, setActiveHotel] = useState<Hotel | null>(null);
  const [hotelsVisible, setHotelsVisible] = useState(true);
  const [pinned, setPinned] = useState<CoordinateResult | null>(null);

  const mapRef = useRef<CoverageMapHandle | null>(null);

  const selectRegion = useCallback(
    (id: number | null, fly = false) => {
      setSelectedRegion(id);
      setActiveHotel(null);
      setHoveredRegion(null);

      if (fly) {
        if (id === null) {
          mapRef.current?.fitAll();
        } else {
          mapRef.current?.focusRegion(id);
        }
      }
    },
    [],
  );

  const selectHotel = useCallback((hotel: Hotel, fly = false) => {
    setSelectedRegion(hotel.region);
    setActiveHotel(hotel);
    setPinned(null);
    setHotelsVisible(true);

    if (fly) {
      mapRef.current?.focusHotel(hotel);
    }
  }, []);

  const resetView = useCallback(() => {
    setSelectedRegion(null);
    setHoveredRegion(null);
    setActiveHotel(null);
    setPinned(null);
    mapRef.current?.fitAll();
  }, []);

  const toggleHotels = useCallback(() => {
    setHotelsVisible((visible) => {
      if (visible) setActiveHotel(null);
      return !visible;
    });
  }, []);

  const clearPinned = useCallback(() => {
    setPinned(null);
  }, []);

  return (
    <div className={`app [display:flex] [flex-direction:column] [width:100%] [height:100svh] [min-height:0] [overflow:hidden] [background:var(--bone)] max-[760px]:[height:auto] max-[760px]:[min-height:100svh] max-[760px]:[overflow:visible]`}>
      <header className={`topbar [position:relative] [z-index:40] [display:grid] [flex:0_0_auto] [grid-template-columns:1fr_auto_1fr] [align-items:center] [gap:18px] [height:66px] [padding:0_22px] [border-bottom:1px_solid_var(--line)] [background:rgba(247,_243,_235,_0.94)] [backdrop-filter:blur(14px)] max-[900px]:[grid-template-columns:1fr_auto] max-[760px]:[position:sticky] max-[760px]:[top:0] max-[760px]:[grid-template-columns:1fr_auto] max-[760px]:[gap:10px] max-[760px]:[height:60px] max-[760px]:[padding:0_16px] max-[560px]:[height:58px] max-[560px]:[padding:0_12px] [position:relative] [z-index:40] [display:grid] [flex:0_0_auto] [grid-template-columns:1fr_auto_1fr] [align-items:center] [gap:18px] [height:66px] [padding:0_22px] [border-bottom:1px_solid_var(--line)] [background:rgba(247,_243,_235,_0.94)] [backdrop-filter:blur(14px)] max-[900px]:[grid-template-columns:1fr_auto] max-[760px]:[position:sticky] max-[760px]:[top:0] max-[760px]:[grid-template-columns:1fr_auto] max-[760px]:[gap:10px] max-[760px]:[height:60px] max-[760px]:[padding:0_16px] max-[560px]:[height:58px] max-[560px]:[padding:0_12px]`}>
        <div className="flex min-w-0 items-center gap-3 justify-self-start">
        <button
          type="button"
          className={`brand [display:inline-flex] [align-items:center] [justify-self:start] [gap:10px] [min-width:0] [border-radius:10px] [text-align:left] max-[560px]:[gap:8px] [display:inline-flex] [align-items:center] [justify-self:start] [gap:10px] [min-width:0] [border-radius:10px] [text-align:left] max-[560px]:[gap:8px]`}
          onClick={resetView}
          aria-label="LinenGrass — reset the view"
        >
          <span className={`brand-mark [display:grid] [flex:0_0_auto] [width:35px] [height:35px] [place-items:center] [border-radius:10px] [background:var(--ink)] [color:var(--cream)] [box-shadow:inset_0_0_0_1px_rgba(255,_255,_255,_0.07)] [transition:background_160ms_ease,_transform_160ms_ease] [.brand:hover_&]:[background:#25382d] [.brand:hover_&]:[transform:translateY(-1px)] [&_svg]:[width:21px] [&_svg]:[height:21px] max-[560px]:[width:32px] max-[560px]:[height:32px] [display:grid] [flex:0_0_auto] [width:35px] [height:35px] [place-items:center] [border-radius:10px] [background:var(--ink)] [color:var(--cream)] [box-shadow:inset_0_0_0_1px_rgba(255,_255,_255,_0.07)] [transition:background_160ms_ease,_transform_160ms_ease] [.brand:hover_&]:[background:#25382d] [.brand:hover_&]:[transform:translateY(-1px)] [&_svg]:[width:21px] [&_svg]:[height:21px] max-[560px]:[width:32px] max-[560px]:[height:32px]`} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M4.5 7.5c2.4-2 4.8-2 7.2 0s4.8 2 7.2 0"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M4.5 12c2.4-2 4.8-2 7.2 0s4.8 2 7.2 0"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M4.5 16.5c2.4-2 4.8-2 7.2 0s4.8 2 7.2 0"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className={`brand-copy [display:flex] [flex-direction:column] [gap:1px] [line-height:1.1] [display:flex] [flex-direction:column] [gap:1px] [line-height:1.1]`}>
            <span className={`brand-name [font-size:15px] [font-weight:600] [letter-spacing:-0.025em] max-[560px]:[font-size:14px] [font-size:15px] [font-weight:600] [letter-spacing:-0.025em] max-[560px]:[font-size:14px]`}>LinenGrass</span>
            <span className={`brand-sub [color:var(--faint)] [font-size:8.5px] [font-weight:600] [letter-spacing:0.14em] [text-transform:uppercase] max-[760px]:[display:none] [color:var(--faint)] [font-size:8.5px] [font-weight:600] [letter-spacing:0.14em] [text-transform:uppercase] max-[760px]:[display:none]`}>Field atlas</span>
          </span>
        </button>
          <CitySwitcher cities={cities} currentCityId={cityId} />
          <Link
            href="/admin/cities/new"
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-[11px] font-semibold text-ink transition-colors hover:bg-bone"
            title="Create a new city"
            aria-label="Create a new city"
          >
            <Plus size={12} />
            <span className="hidden sm:inline">New city</span>
          </Link>
        </div>

        <nav className={`topnav [display:flex] [align-items:center] [gap:2px] [padding:3px] [border:1px_solid_var(--line)] [border-radius:10px] [background:var(--paper)] max-[900px]:[display:none]`} aria-label="Primary">
          <button
            type="button"
            className={`topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] [letter-spacing:-0.005em] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[background:var(--bone)] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[color:var(--ink)] ${activeWorkspace === "manual" ? `topnav__item--active [background:var(--ink)] [color:var(--cream)] [box-shadow:0_1px_2px_rgba(24,_36,_30,_0.18)]` : ""}`}
            onClick={() => {
              setActiveWorkspace("manual");
              setSelectedRouteIndex(null);
              setSelectedStopNumber(null);
            }}
          >
            Manual routes
            <span className={`topnav__live-pill [display:inline-flex] [align-items:center] [gap:4px] [margin-left:6px] [padding:2px_7px] [border:1px_solid_rgba(16,_185,_129,_0.35)] [border-radius:999px] [background:rgba(16,_185,_129,_0.12)] [color:#065f46] [font-size:9px] [font-weight:700] [text-transform:uppercase] [letter-spacing:0.05em] [line-height:1] before:[content:""] before:[display:inline-block] before:[width:5px] before:[height:5px] before:[border-radius:50%] before:[background:#10b981] before:[box-shadow:0_0_6px_rgba(16,_185,_129,_0.8)] before:[animation:pulse-dot_1.8s_cubic-bezier(0.4,_0,_0.6,_1)_infinite]`}>{manualRoutes.length} Routes</span>
          </button>
          {activeWorkspace === "manual" && manualRoutes.length > 0 && !buildingManualRoutes && (
            <button
              type="button"
              onClick={() => setBuildingManualRoutes(true)}
              className="topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] hover:[background:var(--bone)] hover:[color:var(--ink)]"
            >
              Edit routes
            </button>
          )}
          <Link className={`topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] [letter-spacing:-0.005em] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[background:var(--bone)] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[color:var(--ink)]`} href={`/${cityId}/plan`}>
            Plan canvas
            <ArrowUpRight size={11} />
          </Link>
          <Link className={`topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] [letter-spacing:-0.005em] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[background:var(--bone)] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[color:var(--ink)]`} href={`/${cityId}/facilities`}>
            Facilities
            <ArrowUpRight size={11} />
          </Link>
          <Link className={`topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] [letter-spacing:-0.005em] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[background:var(--bone)] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[color:var(--ink)]`} href={`/${cityId}/hotels`}>
            Hotels
            <ArrowUpRight size={11} />
          </Link>
          <Link className={`topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] [letter-spacing:-0.005em] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[background:var(--bone)] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[color:var(--ink)]`} href={`/${cityId}/vehicles`}>
            Vehicles
            <ArrowUpRight size={11} />
          </Link>
          {SHOW_DISPATCH_AND_STUDIO && (
            <>
              <button
                type="button"
                className={`topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] [letter-spacing:-0.005em] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[background:var(--bone)] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[color:var(--ink)] ${activeWorkspace === "dispatch" ? `topnav__item--active [background:var(--ink)] [color:var(--cream)] [box-shadow:0_1px_2px_rgba(24,_36,_30,_0.18)]` : ""}`}
                onClick={() => {
                  setActiveWorkspace("dispatch");
                  setSelectedRouteIndex(null);
                  setSelectedStopNumber(null);
                }}
              >
                Dispatch
                <span className={`topnav__live-pill [display:inline-flex] [align-items:center] [gap:4px] [margin-left:6px] [padding:2px_7px] [border:1px_solid_rgba(16,_185,_129,_0.35)] [border-radius:999px] [background:rgba(16,_185,_129,_0.12)] [color:#065f46] [font-size:9px] [font-weight:700] [text-transform:uppercase] [letter-spacing:0.05em] [line-height:1] before:[content:""] before:[display:inline-block] before:[width:5px] before:[height:5px] before:[border-radius:50%] before:[background:#10b981] before:[box-shadow:0_0_6px_rgba(16,_185,_129,_0.8)] before:[animation:pulse-dot_1.8s_cubic-bezier(0.4,_0,_0.6,_1)_infinite]`}>Live plan</span>
              </button>
              <button
                type="button"
                className={`topnav__item [display:inline-flex] [align-items:center] [gap:6px] [height:28px] [padding:0_11px] [border-radius:7px] [color:var(--muted)] [font-size:11.5px] [font-weight:600] [letter-spacing:-0.005em] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[background:var(--bone)] [&:hover:not(.topnav__item--active):not(.topnav__item--disabled)]:[color:var(--ink)] ${activeWorkspace === "studio" ? `topnav__item--active [background:var(--ink)] [color:var(--cream)] [box-shadow:0_1px_2px_rgba(24,_36,_30,_0.18)]` : ""}`}
                onClick={() => {
                  setActiveWorkspace("studio");
                  setSelectedRouteIndex(null);
                  setSelectedStopNumber(null);
                }}
              >
                Studio
                <span className={`topnav__studio-pill [display:inline-flex] [align-items:center] [gap:4px] [margin-left:6px] [padding:2px_7px] [border:1px_solid_rgba(139,_92,_246,_0.35)] [border-radius:999px] [background:rgba(139,_92,_246,_0.12)] [color:#6d28d9] [font-size:9px] [font-weight:700] [text-transform:uppercase] [letter-spacing:0.05em] [line-height:1] before:[content:""] before:[display:inline-block] before:[width:5px] before:[height:5px] before:[border-radius:50%] before:[background:#8b5cf6] before:[box-shadow:0_0_6px_rgba(139,_92,_246,_0.8)]`}>Custom plan</span>
              </button>
            </>
          )}
        </nav>

        <div className={`topbar__actions [display:flex] [align-items:center] [justify-self:end] [gap:14px] [min-width:0] max-[560px]:[gap:0] [display:flex] [align-items:center] [justify-self:end] [gap:14px] [min-width:0] max-[560px]:[gap:0]`}>
          <div className={`topbar-stat [display:flex] [align-items:center] [gap:7px] [color:var(--muted)] [font-size:10.5px] [white-space:nowrap] [&_b]:[color:var(--ink)] [&_b]:[font-weight:600] [&_b]:[font-variant-numeric:tabular-nums] max-[1180px]:[display:none] [display:flex] [align-items:center] [gap:7px] [color:var(--muted)] [font-size:10.5px] [white-space:nowrap] [&_b]:[color:var(--ink)] [&_b]:[font-weight:600] [&_b]:[font-variant-numeric:tabular-nums] max-[1180px]:[display:none]`}>
            <span className={`topbar-stat__dot [width:5px] [height:5px] [border-radius:50%] [background:#3c7a55] [box-shadow:0_0_0_3px_rgba(60,_122,_85,_0.11)] [width:5px] [height:5px] [border-radius:50%] [background:#3c7a55] [box-shadow:0_0_0_3px_rgba(60,_122,_85,_0.11)]`} />
            <span>
              {activeWorkspace === "manual" ? (
                <>
                  <b>{manualRoutes.length}</b> manual routes ·{" "}
                  <b>{manualRoutes.reduce((acc, r) => acc + r.total_hotels, 0)}</b> stops ·{" "}
                  <b>{Math.round(manualRoutes.reduce((acc, r) => acc + r.total_dist_km, 0))} km</b>
                </>
              ) : SHOW_DISPATCH_AND_STUDIO && activeWorkspace === "studio" ? (
                <>
                  <b>{simulatedRoutes.length}</b> custom routes ·{" "}
                  <b>{simulatedRoutes.reduce((acc, r) => acc + r.total_hotels, 0)}</b> stops
                </>
              ) : SHOW_DISPATCH_AND_STUDIO && activeWorkspace === "dispatch" ? (
                <>
                  <b>{routes.length}</b> vehicles · <b>{hotels.length}</b> stops
                </>
              ) : (
                <>
                  <b>{manualRoutes.length}</b> manual routes ·{" "}
                  <b>{manualRoutes.reduce((acc, r) => acc + r.total_hotels, 0)}</b> stops ·{" "}
                  <b>{Math.round(manualRoutes.reduce((acc, r) => acc + r.total_dist_km, 0))} km</b>
                </>
              )}
            </span>
          </div>
        </div>
      </header>

      <main className={`workspace [position:relative] [display:grid] [flex:1] [grid-template-areas:"panel_map"] [grid-template-columns:minmax(360px,_400px)_minmax(0,_1fr)] [min-height:0] max-[1180px]:[grid-template-columns:minmax(330px,_370px)_minmax(0,_1fr)] max-[900px]:[grid-template-columns:minmax(320px,_350px)_minmax(0,_1fr)] max-[760px]:[grid-template-areas:"map"_"panel"] max-[760px]:[grid-template-columns:1fr] max-[760px]:[grid-template-rows:52svh_auto] max-[760px]:[min-height:0]`}>
        <section className={`map-stage [position:relative] [grid-area:map] [min-width:0] [min-height:0] [overflow:hidden] [background:var(--map-bg)] [isolation:isolate] max-[760px]:[min-height:340px]`} aria-label="Routes map">
          <CoverageMap
            ref={mapRef}
            workspace={activeWorkspace}
            cityName={cityName}
            center={cityCenter}
            zoom={defaultZoom}
            minZoom={minZoom}
            maxZoom={maxZoom}
            h3Resolution={h3Resolution}
            regions={regions}
            hotels={hotels}
            hexMap={hexMap}
            routes={
              activeWorkspace === "manual"
                ? manualRoutes
                : activeWorkspace === "studio"
                  ? simulatedRoutes
                  : routes
            }
            depot={primaryDepot}
            depots={activeWorkspace === "studio" ? simulatedDepots : undefined}
            selectedRouteIndex={selectedRouteIndex}
            selectedStopNumber={selectedStopNumber}
            selectedRegion={selectedRegion}
            hoveredRegion={hoveredRegion}
            activeHotel={activeHotel}
            pinned={pinned}
            hotelsVisible={hotelsVisible}
            onSelectRegion={selectRegion}
            onSelectHotel={selectHotel}
            onSelectRoute={handleSelectRoute}
            onSelectStop={handleSelectStop}
            onHoverRegion={setHoveredRegion}
            onToggleHotels={toggleHotels}
            onCloseHotel={() => setActiveHotel(null)}
            onClearPinned={clearPinned}
            onResetView={resetView}
          />
        </section>

        <aside
          className={`panel [position:relative] [z-index:2] [display:flex] [grid-area:panel] [flex-direction:column] [min-width:0] [min-height:0] [border-right:1px_solid_var(--line)] [background:var(--paper)] max-[760px]:[border-top:1px_solid_var(--line)] max-[760px]:[border-right:0]`}
          aria-label={
            activeWorkspace === "manual"
              ? "Manual route mapping"
              : activeWorkspace === "studio"
                ? "Optimizer studio custom solver"
                : activeWorkspace === "dispatch"
                  ? "Fleet dispatch management"
                  : "Manual route mapping"
          }
        >
          {activeWorkspace === "manual" && (manualRoutes.length === 0 || buildingManualRoutes) ? (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-line bg-paper px-4 py-2.5">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">
                    Manual route mapping
                  </p>
                  <p className="text-[12px] font-semibold text-ink">
                    {buildingManualRoutes ? "Build your routes" : "No manual routes yet"}
                  </p>
                </div>
                {manualRoutes.length > 0 && buildingManualRoutes && (
                  <button
                    type="button"
                    onClick={() => setBuildingManualRoutes(false)}
                    className="rounded-lg border border-line-strong bg-paper px-3 py-1.5 text-[11px] font-semibold text-ink transition-colors hover:bg-bone"
                  >
                    Cancel
                  </button>
                )}
              </div>
              <div className="min-h-0 flex-1">
                <ManualRouteBuilder
                  cityId={cityId}
                  cityName={cityName}
                  hotels={hotels}
                  regions={regions}
                  depots={simulatedDepots}
                  shiftStart={shiftStart}
                  shiftEnd={shiftEnd}
                />
              </div>
            </div>
          ) : activeWorkspace === "manual" ? (
            <DispatchPanel
              cityName={cityName}
              title="Manual route mapping"
              description={`${manualRoutes.length} multi-van manual routes across ${cityName} with turn-by-turn road navigation from ${primaryDepot.name}.`}
              manifestDownloadName="linengrass_manual_routes_manifest.csv"
              routes={manualRoutes}
              depot={primaryDepot}
              regions={regions}
              selectedRouteIndex={selectedRouteIndex}
              onSelectRoute={handleSelectRoute}
              selectedStopNumber={selectedStopNumber}
              onSelectStop={handleSelectStop}
              selectedRegionFilter={selectedRegionFilter}
              onSelectRegionFilter={setSelectedRegionFilter}
              onFocusRoute={handleFocusRoute}
              onFocusStop={handleFocusStop}
            />
          ) : activeWorkspace === "studio" ? (
            <StudioPanel
              cityId={cityId}
              cityName={cityName}
              hotels={hotels}
              regions={regions}
              depots={simulatedDepots}
              vehicles={vehicles}
              roadFactor={roadFactor}
              avgSpeedKmh={avgSpeedKmh}
              regionAdjacency={regionAdjacency}
              shiftStart={shiftStart}
              shiftEnd={shiftEnd}
              routes={simulatedRoutes}
              onApplySimulatedRoutes={handleApplySimulatedRoutes}
              onSelectRoute={handleSelectRoute}
              onSelectStop={handleSelectStop}
              onFocusRoute={handleFocusRoute}
              onFocusStop={handleFocusStop}
              selectedRouteIndex={selectedRouteIndex}
              selectedStopNumber={selectedStopNumber}
            />
          ) : activeWorkspace === "dispatch" ? (
            <DispatchPanel
              cityName={cityName}
              routes={routes}
              depot={primaryDepot}
              regions={regions}
              selectedRouteIndex={selectedRouteIndex}
              onSelectRoute={handleSelectRoute}
              selectedStopNumber={selectedStopNumber}
              onSelectStop={handleSelectStop}
              selectedRegionFilter={selectedRegionFilter}
              onSelectRegionFilter={setSelectedRegionFilter}
              onFocusRoute={handleFocusRoute}
              onFocusStop={handleFocusStop}
            />
          ) : null}
        </aside>
      </main>


    </div>
  );
}

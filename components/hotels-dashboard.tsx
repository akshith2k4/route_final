"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Check,
  Hotel,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  HotelAdminItem,
  HotelDayPlan,
  HotelInput,
} from "../lib/hotels";
import { Button, ButtonLink } from "./ui/button";
import { DayBadge } from "./ui/badge";
import { SummaryCard } from "./ui/summary-card";
import { Notice } from "./ui/notice";
import { cn } from "./ui/cn";
import CitySwitcher from "./city-switcher";
import BrandLogo from "./brand-logo";
import GoogleHotelSearch from "./google-hotel-search";
import type { RegionLookup } from "../lib/region-lookup";
import {
  addressHint,
  addressRow,
  addressRowButton,
  dialog,
  dialogActions,
  dialogBackdrop,
  dialogClose,
  dialogEyebrow,
  dialogField,
  dialogGrid,
  dialogMedium,
  formError as formErrorClass,
} from "./ui/plan-styles";

type HotelsDashboardProps = {
  cityId: string;
  cityName: string;
  cities: { id: string; name: string }[];
  initialHotels: HotelAdminItem[];
  regionNames: string[];
};

type DayFilter = "all" | HotelDayPlan;
type RouteFilter = "all" | "assigned" | "unassigned";

function shortRouteName(name: string): string {
  return name.replace(/\s*\(ID:[^)]*\)\s*$/, "").trim();
}

function hotelRouteLabels(hotel: HotelAdminItem): {
  label: string;
  title: string;
}[] {
  const seen = new Set<string>();
  const result: { label: string; title: string }[] = [];
  const sorted = [...(hotel.routeAssignments ?? [])].sort(
    (a, b) => Number(b.isManualPlan) - Number(a.isManualPlan),
  );
  for (const assignment of sorted) {
    const label = shortRouteName(assignment.routeName);
    if (seen.has(label)) continue;
    seen.add(label);
    result.push({
      label,
      title: `${assignment.planName} · ${assignment.routeName}`,
    });
  }
  return result;
}

type HotelFormState = {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  regionName: string;
  stopMins: string;
  loadBags: string;
  alternateLoadBags: string;
  rooms: string;
  dayPlan: HotelDayPlan;
};

const DAY_LABELS: Record<HotelDayPlan, string> = {
  daily: "Daily",
  day1: "Day 1",
  day2: "Day 2",
};

const DAY_OPTIONS: HotelDayPlan[] = ["daily", "day1", "day2"];

function sortHotels(hotels: HotelAdminItem[]): HotelAdminItem[] {
  return [...hotels].sort((a, b) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
  );
}

function resolveRegionName(
  region: Pick<RegionLookup, "regionName"> | null | undefined,
  regionNames: string[],
): string | null {
  if (!region?.regionName) return null;
  const exact = regionNames.find((name) => name === region.regionName);
  if (exact) return exact;
  const lower = region.regionName.toLowerCase();
  return regionNames.find((name) => name.toLowerCase() === lower) ?? null;
}

function formFromHotel(
  hotel: HotelAdminItem | null,
  regionNames: string[],
): HotelFormState {
  if (!hotel) {
    return {
      name: "",
      address: "",
      latitude: "",
      longitude: "",
      regionName: regionNames[0] ?? "",
      stopMins: "15",
      loadBags: "0",
      alternateLoadBags: "0",
      rooms: "0",
      dayPlan: "daily",
    };
  }

  return {
    name: hotel.name,
    address: hotel.address ?? "",
    latitude: String(hotel.latitude),
    longitude: String(hotel.longitude),
    regionName: hotel.regionName,
    stopMins: String(hotel.stopMins),
    loadBags: String(hotel.loadBags),
    alternateLoadBags: String(hotel.alternateLoadBags),
    rooms: String(hotel.rooms),
    dayPlan: hotel.dayPlan,
  };
}

function buildPayload(form: HotelFormState): {
  payload?: HotelInput;
  error?: string;
} {
  const name = form.name.trim();
  if (!name) return { error: "Hotel name is required." };

  const latitude = Number(form.latitude);
  const longitude = Number(form.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    return { error: "Enter a latitude between -90 and 90." };
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return { error: "Enter a longitude between -180 and 180." };
  }
  if (!form.regionName.trim()) return { error: "Choose a region." };

  const stopMins = Number(form.stopMins);
  const loadBags = Number(form.loadBags);
  const alternateLoadBags = Number(form.alternateLoadBags);
  const rooms = Number(form.rooms);
  if (!Number.isInteger(stopMins) || stopMins < 0) {
    return { error: "Stop minutes must be a whole number of 0 or more." };
  }
  if (!Number.isInteger(loadBags) || loadBags < 0) {
    return { error: "Daily bags must be a whole number of 0 or more." };
  }
  if (!Number.isInteger(alternateLoadBags) || alternateLoadBags < 0) {
    return {
      error: "Alternate-day bags must be a whole number of 0 or more.",
    };
  }
  if (!Number.isInteger(rooms) || rooms < 0) {
    return { error: "Rooms must be a whole number of 0 or more." };
  }

  return {
    payload: {
      name,
      address: form.address.trim() || null,
      latitude,
      longitude,
      regionName: form.regionName.trim(),
      stopMins,
      loadBags,
      alternateLoadBags,
      rooms,
      dayPlan: form.dayPlan,
    },
  };
}

export default function HotelsDashboard({
  cityId,
  cityName,
  cities,
  initialHotels,
  regionNames,
}: HotelsDashboardProps) {
  const [hotels, setHotels] = useState(() => sortHotels(initialHotels));
  const [query, setQuery] = useState("");
  const [dayFilter, setDayFilter] = useState<DayFilter>("all");
  const [regionFilter, setRegionFilter] = useState("all");
  const [routeFilter, setRouteFilter] = useState<RouteFilter>("all");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<HotelFormState>(() =>
    formFromHotel(null, regionNames),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [geocodeError, setGeocodeError] = useState<string | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [detectingRegion, setDetectingRegion] = useState(false);
  const [regionHint, setRegionHint] = useState<{
    regionName: string;
    method: RegionLookup["method"];
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    },
    [],
  );

  const showNotice = (message: string, tone: "success" | "error") => {
    setNotice({ message, tone });
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3500);
  };

  const totals = useMemo(() => {
    let daily = 0;
    let day1 = 0;
    let day2 = 0;
    let bags = 0;
    let rooms = 0;
    let unassigned = 0;

    for (const hotel of hotels) {
      if (hotel.dayPlan === "daily") daily += 1;
      if (hotel.dayPlan === "day1") day1 += 1;
      if (hotel.dayPlan === "day2") day2 += 1;
      if ((hotel.routeAssignments ?? []).length === 0) unassigned += 1;
      bags +=
        hotel.dayPlan === "daily"
          ? hotel.loadBags
          : hotel.alternateLoadBags;
      rooms += hotel.rooms;
    }

    return {
      total: hotels.length,
      daily,
      day1,
      day2,
      bags,
      rooms,
      unassigned,
      assigned: hotels.length - unassigned,
    };
  }, [hotels]);

  const filteredHotels = useMemo(() => {
    const search = query.trim().toLowerCase();

    return hotels.filter((hotel) => {
      if (dayFilter !== "all" && hotel.dayPlan !== dayFilter) return false;
      if (regionFilter !== "all" && hotel.regionName !== regionFilter) {
        return false;
      }
      const hasRoute = (hotel.routeAssignments ?? []).length > 0;
      if (routeFilter === "assigned" && !hasRoute) return false;
      if (routeFilter === "unassigned" && hasRoute) return false;
      if (!search) return true;

      return (
        hotel.name.toLowerCase().includes(search) ||
        hotel.id.toLowerCase().includes(search) ||
        (hotel.address ?? "").toLowerCase().includes(search) ||
        hotel.regionName.toLowerCase().includes(search) ||
        (hotel.routeAssignments ?? []).some((assignment) =>
          assignment.routeName.toLowerCase().includes(search),
        )
      );
    });
  }, [hotels, query, dayFilter, regionFilter, routeFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(formFromHotel(null, regionNames));
    setFormError(null);
    setGeocodeError(null);
    setRegionHint(null);
    setEditorOpen(true);
  };

  const openEdit = (hotel: HotelAdminItem) => {
    setEditingId(hotel.id);
    setForm(formFromHotel(hotel, regionNames));
    setFormError(null);
    setGeocodeError(null);
    setRegionHint(null);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditorOpen(false);
    setFormError(null);
    setGeocodeError(null);
    setRegionHint(null);
  };

  const rememberRegion = (region: RegionLookup | null | undefined) => {
    const resolved = resolveRegionName(region, regionNames);
    if (!resolved || !region) return null;
    setRegionHint({
      regionName: resolved,
      method: region.method,
    });
    return resolved;
  };

  const detectRegion = async () => {
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    if (
      !form.latitude.trim() ||
      !form.longitude.trim() ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      setFormError("Enter latitude and longitude first to detect the region.");
      return;
    }
    setDetectingRegion(true);
    try {
      const response = await fetch(`/api/${cityId}/region-lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: latitude,
          lon: longitude,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | { region?: RegionLookup | null; error?: string }
        | null;
      if (!response.ok) {
        setFormError(data?.error ?? "Could not detect the region.");
        return;
      }
      const resolved = rememberRegion(data?.region);
      if (!resolved) {
        setFormError("Could not match this location to a region.");
        return;
      }
      setForm((current) => ({ ...current, regionName: resolved }));
      setFormError(null);
    } catch {
      setFormError("Could not reach the region lookup service.");
    } finally {
      setDetectingRegion(false);
    }
  };

  const lookupCoordinates = async (): Promise<{
    lat: number;
    lon: number;
    formattedAddress: string;
    regionName: string | null;
  } | null> => {
    const address = form.address.trim();
    if (!address) {
      setGeocodeError("Enter the hotel address first.");
      return null;
    }

    setGeocoding(true);
    setGeocodeError(null);
    try {
      const response = await fetch(`/api/${cityId}/geocode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const data = (await response.json().catch(() => null)) as
        | {
            result?: {
              latitude: number;
              longitude: number;
              formattedAddress: string;
              region?: RegionLookup | null;
            };
            error?: string;
          }
        | null;

      if (!response.ok || !data?.result) {
        setGeocodeError(
          data?.error ?? "Could not find coordinates for that address.",
        );
        return null;
      }

      const resolvedRegion = rememberRegion(data.result.region);
      setForm((current) => ({
        ...current,
        latitude: String(data.result!.latitude),
        longitude: String(data.result!.longitude),
        address: data.result!.formattedAddress,
        ...(resolvedRegion ? { regionName: resolvedRegion } : {}),
      }));
      return {
        lat: data.result.latitude,
        lon: data.result.longitude,
        formattedAddress: data.result.formattedAddress,
        regionName: resolvedRegion,
      };
    } catch {
      setGeocodeError("Could not reach the geocoding service.");
      return null;
    } finally {
      setGeocoding(false);
    }
  };

  const saveHotel = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    let effectiveForm = form;
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    const coordsMissing =
      !form.latitude.trim() ||
      !form.longitude.trim() ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude);

    if (coordsMissing && form.address.trim()) {
      setSaving(true);
      const geocoded = await lookupCoordinates();
      if (!geocoded) {
        setSaving(false);
        setFormError("Could not find coordinates for that address.");
        return;
      }
      effectiveForm = {
        ...form,
        latitude: String(geocoded.lat),
        longitude: String(geocoded.lon),
        address: geocoded.formattedAddress,
        ...(geocoded.regionName
          ? { regionName: geocoded.regionName }
          : {}),
      };
    }

    const { payload, error } = buildPayload(effectiveForm);
    if (!payload) {
      setSaving(false);
      setFormError(error ?? "Check the hotel details.");
      return;
    }

    setSaving(true);
    setFormError(null);

    try {
      const response = await fetch(
        editingId ? `/api/${cityId}/hotels/${editingId}` : `/api/${cityId}/hotels`,
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json().catch(() => null)) as
        | { hotel?: HotelAdminItem; error?: string }
        | null;

      if (!response.ok || !data?.hotel) {
        setFormError(data?.error ?? "Could not save this hotel.");
        return;
      }

      const saved = data.hotel;
      setHotels((current) =>
        sortHotels(
          editingId
            ? current.map((hotel) => (hotel.id === saved.id ? saved : hotel))
            : [...current, saved],
        ),
      );
      setEditorOpen(false);
      showNotice(editingId ? "Hotel updated." : "Hotel added.", "success");
    } catch {
      setFormError("Could not reach the server. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const removeHotel = async (hotel: HotelAdminItem) => {
    if (
      !window.confirm(
        `Delete ${hotel.name}? This removes it from the hotel master.`,
      )
    ) {
      return;
    }

    setDeletingId(hotel.id);
    try {
      const response = await fetch(`/api/${cityId}/hotels/${hotel.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;

      if (!response.ok) {
        showNotice(data?.error ?? "Could not delete this hotel.", "error");
        return;
      }

      setHotels((current) =>
        current.filter((candidate) => candidate.id !== hotel.id),
      );
      showNotice("Hotel deleted.", "success");
    } catch {
      showNotice("Could not reach the server. Try again.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className={`plan-app [display:flex] [flex-direction:column] [width:100%] [height:100svh] [min-height:0] [overflow:hidden] [background:var(--bone)] hotels-app`}>
      <header className={`topbar [position:relative] [z-index:40] [display:grid] [flex:0_0_auto] [grid-template-columns:1fr_auto_1fr] [align-items:center] [gap:18px] [height:66px] [padding:0_22px] [border-bottom:1px_solid_var(--line)] [background:rgba(255,_255,_255,_0.94)] [backdrop-filter:blur(14px)] max-[900px]:[grid-template-columns:1fr_auto] max-[760px]:[position:sticky] max-[760px]:[top:0] max-[760px]:[grid-template-columns:1fr_auto] max-[760px]:[gap:10px] max-[760px]:[height:60px] max-[760px]:[padding:0_16px] max-[560px]:[height:58px] max-[560px]:[padding:0_12px] plan-topbar [grid-template-columns:auto_minmax(0,_1fr)_auto] [height:76px] [gap:20px]`}>
        <div className="flex min-w-0 items-center gap-3 justify-self-start">
        <Link className={`brand [display:inline-flex] [align-items:center] [justify-self:start] [gap:10px] [min-width:0] [border-radius:10px] [text-align:left] max-[560px]:[gap:8px]`} href={`/${cityId}`} aria-label="Back to plan canvas">
          <span className={`brand-mark [display:grid] [flex:0_0_auto] [width:40px] [height:40px] [place-items:center] [border-radius:10px] [background:transparent] [transition:background_160ms_ease,_transform_160ms_ease] [.brand:hover_&]:[background:#f1f1ef] [.brand:hover_&]:[transform:translateY(-1px)] [&_img]:[width:36px] [&_img]:[height:36px] max-[560px]:[width:36px] max-[560px]:[height:36px]`} aria-hidden="true">
            <BrandLogo />
          </span>
          <span className={`brand-copy [display:flex] [flex-direction:column] [gap:1px] [line-height:1.1]`}>
            <span className={`brand-name [font-size:19px] [font-weight:600] [letter-spacing:-0.025em] max-[560px]:[font-size:16px]`}>LinenGrass</span>
            <span className={`brand-sub [color:var(--faint)] [font-size:11px] [font-weight:600] [letter-spacing:0.14em] [text-transform:uppercase] max-[760px]:[display:none]`}>Hotel dashboard</span>
          </span>
        </Link>
          <CitySwitcher cities={cities} currentCityId={cityId} />
        </div>

        <div className={`plan-heading [display:flex] [flex-direction:column] [align-items:center] [justify-self:center] [gap:2px] [min-width:0] [text-align:center] [&_h1]:[font-family:var(--font-instrument-serif),_Georgia,_"Times_New_Roman",_serif] [&_h1]:[font-size:29px] [&_h1]:[font-weight:400] [&_h1]:[line-height:1] [&_h1]:[letter-spacing:-0.01em]`}>
          <div className={`plan-heading__row [display:flex] [align-items:center] [gap:11px]`}>
            <h1>Hotels</h1>
          </div>
        </div>

        <div className={`plan-actions [display:flex] [align-items:center] [justify-self:end] [gap:10px] [min-width:0]`}>
          <ButtonLink href={`/${cityId}/facilities`} variant="ghost">
            Facilities
          </ButtonLink>
          <ButtonLink href={`/${cityId}/vehicles`} variant="ghost">
            Vehicles
          </ButtonLink>
          <ButtonLink href={`/${cityId}/plan`} variant="ghost">
            Plan canvas
          </ButtonLink>
          <Button variant="primary" onClick={openCreate}>
            <Plus size={14} />
            Add hotel
          </Button>
        </div>
      </header>

      <main className={`hotels-main flex-1 min-h-0 overflow-auto pt-[22px] pr-[22px] pb-[22px] pl-[22px] bg-bone max-[760px]:pt-[12px] max-[760px]:pr-[12px] max-[760px]:pb-[12px] max-[760px]:pl-[12px]`}>
        <div className={`hotels-summary grid [grid-template-columns:repeat(auto-fit,minmax(165px,1fr))] gap-[10px] mb-[16px]`}>
          <SummaryCard label="Total hotels" value={totals.total} />
          <SummaryCard label="Daily" value={totals.daily} tone="daily" />
          <SummaryCard label="Day 1" value={totals.day1} tone="day1" />
          <SummaryCard label="Day 2" value={totals.day2} tone="day2" />
          <SummaryCard label="Total bags" value={totals.bags} />
          <SummaryCard label="Total rooms" value={totals.rooms} />
          <SummaryCard
            label="Not in any route"
            value={totals.unassigned}
            tone={totals.unassigned > 0 ? "alert" : undefined}
          />
        </div>

        <section className={`hotels-panel overflow-hidden [border:1px_solid_var(--line)] rounded-[12px] bg-paper`} aria-label="Hotel master list">
          {totals.unassigned > 0 && (
            <div className={`flex flex-wrap items-center gap-2 px-[14px] py-[10px] [border-bottom:1px_solid_var(--line)] bg-[#fdf3f0] text-[#8a3b25] text-[12.5px] font-semibold`}>
              <span>
                {totals.unassigned} hotel{totals.unassigned === 1 ? " is" : "s are"} not in any route yet.
              </span>
              {routeFilter !== "unassigned" && (
                <button
                  type="button"
                  className="text-[12.5px] font-bold underline underline-offset-2 hover:text-[#5f2414]"
                  onClick={() => setRouteFilter("unassigned")}
                >
                  Show them
                </button>
              )}
            </div>
          )}
          <div className={`hotels-toolbar flex items-center gap-[8px] flex-wrap pt-[12px] pr-[12px] pb-[12px] pl-[12px] [border-bottom:1px_solid_var(--line)] max-[760px]:items-stretch`}>
            <label className={`hotels-search flex flex-[1_1_260px] items-center gap-[8px] h-[38px] pt-0 pr-[11px] pb-0 pl-[11px] [border:1px_solid_var(--line)] rounded-[7px] bg-paper text-muted focus-within:border-line-strong focus-within:text-ink [&_input]:flex-1 [&_input]:min-w-0 [&_input]:[border:0] [&_input]:[outline:0] [&_input]:bg-transparent [&_input]:text-ink [&_input]:text-[13px] [&_input::placeholder]:text-faint max-[760px]:basis-full`}>
              <Search size={14} />
              <input
                type="search"
                value={query}
                placeholder="Search name, id or address"
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search hotels"
              />
            </label>

            <select
              className={`hotels-filter h-[38px] max-w-[230px] pt-0 pr-[30px] pb-0 pl-[10px] [border:1px_solid_var(--line)] rounded-[8px] [outline:none] bg-paper text-ink-soft text-[12px] focus:border-line-strong max-[760px]:flex-1 max-[760px]:max-w-[none]`}
              value={dayFilter}
              onChange={(event) =>
                setDayFilter(event.target.value as DayFilter)
              }
              aria-label="Filter by day"
            >
              <option value="all">All days</option>
              {DAY_OPTIONS.map((day) => (
                <option key={day} value={day}>
                  {DAY_LABELS[day]}
                </option>
              ))}
            </select>

            <select
              className={`hotels-filter h-[38px] max-w-[230px] pt-0 pr-[30px] pb-0 pl-[10px] [border:1px_solid_var(--line)] rounded-[8px] [outline:none] bg-paper text-ink-soft text-[12px] focus:border-line-strong max-[760px]:flex-1 max-[760px]:max-w-[none]`}
              value={regionFilter}
              onChange={(event) => setRegionFilter(event.target.value)}
              aria-label="Filter by region"
            >
              <option value="all">All regions</option>
              {regionNames.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>

            <select
              className={`hotels-filter h-[38px] max-w-[230px] pt-0 pr-[30px] pb-0 pl-[10px] [border:1px_solid_var(--line)] rounded-[8px] [outline:none] bg-paper text-ink-soft text-[12px] focus:border-line-strong max-[760px]:flex-1 max-[760px]:max-w-[none]`}
              value={routeFilter}
              onChange={(event) =>
                setRouteFilter(event.target.value as RouteFilter)
              }
              aria-label="Filter by route assignment"
            >
              <option value="all">All route status</option>
              <option value="assigned">In a route ({totals.assigned})</option>
              <option value="unassigned">
                Not in any route ({totals.unassigned})
              </option>
            </select>

            <span className={`hotels-count ml-auto text-faint text-[11.5px] font-semibold tabular-nums whitespace-nowrap max-[760px]:w-full max-[760px]:ml-0`}>
              {filteredHotels.length} of {hotels.length}
            </span>
          </div>

          {notice && (
            <Notice kind={notice.tone}>
              {notice.tone === "success" ? (
                <Check size={13} />
              ) : (
                <X size={13} />
              )}
              <span>{notice.message}</span>
            </Notice>
          )}

          <div className={`hotels-table-wrap w-full overflow-auto`}>
            <table className={`hotels-table w-full min-w-[1380px] border-collapse [&_th]:sticky [&_th]:top-0 [&_th]:z-[1] [&_th]:pt-[11px] [&_th]:pr-[12px] [&_th]:pb-[11px] [&_th]:pl-[12px] [&_th]:[border-bottom:1px_solid_var(--line)] [&_th]:bg-paper-strong [&_th]:text-faint [&_th]:text-[11px] [&_th]:font-extrabold [&_th]:tracking-[0.09em] [&_th]:text-left [&_th]:uppercase [&_th]:whitespace-nowrap [&_td]:pt-[12px] [&_td]:pr-[12px] [&_td]:pb-[12px] [&_td]:pl-[12px] [&_td]:[border-bottom:1px_solid_var(--line)] [&_td]:text-ink-soft [&_td]:text-[13px] [&_td]:align-middle [&_tbody_tr:last-child_td]:[border-bottom:0] [&_tbody_tr:hover]:bg-bone`}>
              <thead>
                <tr>
                  <th>Hotel</th>
                  <th>Region</th>
                  <th>Route</th>
                  <th>Address</th>
                  <th>Day</th>
                  <th className={`is-number [.hotels-table_&]:text-right [.hotels-table_&]:tabular-nums`}>Stop</th>
                  <th className={`is-number [.hotels-table_&]:text-right [.hotels-table_&]:tabular-nums`} title="Daily / alternate-day bags">
                    Bags (D / A)
                  </th>
                  <th className={`is-number [.hotels-table_&]:text-right [.hotels-table_&]:tabular-nums`}>Rooms</th>
                  <th>Coordinates</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filteredHotels.map((hotel) => (
                  <tr key={hotel.id}>
                    <td>
                      <div className={`hotels-name flex items-center gap-[9px] min-w-[210px] [&>svg]:flex-none [&>svg]:text-muted [&>span]:flex [&>span]:flex-col [&>span]:gap-[1px] [&>span]:min-w-0 [&_b]:overflow-hidden [&_b]:text-ink [&_b]:text-[13.5px] [&_b]:font-[650] [&_b]:tracking-[-0.005em] [&_b]:text-ellipsis [&_b]:whitespace-nowrap [&_small]:overflow-hidden [&_small]:text-faint [&_small]:font-mono [&_small]:text-[10.5px] [&_small]:text-ellipsis [&_small]:whitespace-nowrap`}>
                        <Hotel size={14} />
                        <span>
                          <b>{hotel.name}</b>
                          <small>{hotel.id}</small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={`hotels-region block max-w-[190px] overflow-hidden text-ink-soft text-ellipsis whitespace-nowrap`}>{hotel.regionName}</span>
                    </td>
                    <td>
                      {(() => {
                        const routes = hotelRouteLabels(hotel);
                        if (routes.length === 0) {
                          return (
                            <span className="inline-flex items-center rounded-full bg-[#fef3c7] px-[9px] py-[3px] text-[11px] font-bold text-[#92400e] whitespace-nowrap">
                              Not in any route
                            </span>
                          );
                        }
                        return (
                          <div className="flex flex-wrap items-center gap-[4px] max-w-[230px]">
                            {routes.slice(0, 2).map((route) => (
                              <span
                                key={route.label}
                                title={route.title}
                                className="inline-block max-w-[200px] truncate whitespace-nowrap rounded-[6px] border border-line bg-paper-strong px-[8px] py-[3px] align-middle text-[11.5px] font-semibold text-ink-soft"
                              >
                                {route.label}
                              </span>
                            ))}
                            {routes.length > 2 && (
                              <span
                                className="text-[11px] font-semibold text-faint"
                                title={routes
                                  .slice(2)
                                  .map((route) => route.title)
                                  .join(", ")}
                              >
                                +{routes.length - 2}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      {hotel.address ? (
                        <span className={`hotels-address block max-w-[210px] overflow-hidden text-muted text-ellipsis whitespace-nowrap`} title={hotel.address}>
                          {hotel.address}
                        </span>
                      ) : (
                        <span className={`hotels-muted text-faint`}>—</span>
                      )}
                    </td>
                    <td>
                      <DayBadge variant={hotel.dayPlan}>
                        {DAY_LABELS[hotel.dayPlan]}
                      </DayBadge>
                    </td>
                    <td className={`is-number [.hotels-table_&]:text-right [.hotels-table_&]:tabular-nums`}>{hotel.stopMins}</td>
                    <td className={`is-number [.hotels-table_&]:text-right [.hotels-table_&]:tabular-nums`}>
                      {hotel.loadBags} / {hotel.alternateLoadBags}
                    </td>
                    <td className={`is-number [.hotels-table_&]:text-right [.hotels-table_&]:tabular-nums`}>{hotel.rooms}</td>
                    <td>
                      <span className={`hotels-coords inline-flex items-center gap-[5px] text-faint text-[11px] tabular-nums whitespace-nowrap`}>
                        <MapPin size={13} />
                        {hotel.latitude.toFixed(4)},{" "}
                        {hotel.longitude.toFixed(4)}
                      </span>
                    </td>
                    <td>
                      <div className={`hotels-row-actions flex justify-end gap-[3px]`}>
                        <button
                          type="button"
                          className={`hotels-icon-btn grid w-[30px] h-[30px] place-items-center [border:1px_solid_transparent] rounded-[6px] text-muted [transition:background_120ms_ease,_border-color_120ms_ease,_color_120ms_ease] [&:hover:not(:disabled)]:border-line [&:hover:not(:disabled)]:bg-bone [&:hover:not(:disabled)]:text-ink disabled:opacity-35`}
                          onClick={() => openEdit(hotel)}
                          title={`Edit ${hotel.name}`}
                          aria-label={`Edit ${hotel.name}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className={`hotels-icon-btn grid w-[30px] h-[30px] place-items-center [border:1px_solid_transparent] rounded-[6px] text-muted [transition:background_120ms_ease,_border-color_120ms_ease,_color_120ms_ease] [&:hover:not(:disabled)]:border-line [&:hover:not(:disabled)]:bg-bone [&:hover:not(:disabled)]:text-ink disabled:opacity-35 hotels-icon-btn--danger [&:hover:not(:disabled)]:border-[#f2d2cc] [&:hover:not(:disabled)]:bg-[#fbeae6] [&:hover:not(:disabled)]:text-danger`}
                          onClick={() => void removeHotel(hotel)}
                          disabled={deletingId === hotel.id}
                          title={`Delete ${hotel.name}`}
                          aria-label={`Delete ${hotel.name}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredHotels.length === 0 && (
            <div className={`hotels-empty flex flex-col items-center gap-[7px] pt-[42px] pr-[20px] pb-[42px] pl-[20px] text-faint text-center [&_p]:text-muted [&_p]:text-[13px] [&_button]:mt-[3px] [&_button]:text-green [&_button]:text-[12px] [&_button]:font-bold [&_button]:underline [&_button]:underline-offset-2 flex flex-col items-center gap-[4px] pt-[48px] pr-[16px] pb-[48px] pl-[16px] text-faint text-center [&_b]:text-ink-soft [&_b]:text-[14px] [&_span]:text-[12px]`}>
              <Search size={18} />
              <b>No hotels match this filter</b>
              <span>Try a different search, region or day.</span>
            </div>
          )}
        </section>
      </main>

      {editorOpen && (
        <div
          className={dialogBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeEditor();
          }}
        >
          <form
            className={cn(dialog, dialogMedium)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="hotel-dialog-title"
            onSubmit={saveHotel}
          >
            <button
              type="button"
              className={dialogClose}
              onClick={closeEditor}
              aria-label="Close hotel dialog"
            >
              <X size={16} />
            </button>

            <span className={dialogEyebrow}>
              <Hotel size={12} />
              {editingId ? "Edit hotel" : "New hotel"}
            </span>
            <h2 id="hotel-dialog-title">
              {editingId ? "Update hotel details" : "Add a hotel"}
            </h2>

            <label className={dialogField}>
              <span>Hotel name</span>
              {editingId ? (
                <input
                  type="text"
                  value={form.name}
                  maxLength={120}
                  placeholder="e.g. ARAMA SUITES"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  autoFocus
                />
              ) : (
                <>
                  <GoogleHotelSearch
                    cityId={cityId}
                    value={form.name}
                    placeholder="Search Google hotels, e.g. Taj Yeshwantpur"
                    autoFocus
                    onChange={(next) =>
                      setForm((current) => ({ ...current, name: next }))
                    }
                    onSelectPlace={(place) => {
                      const resolvedRegion = resolveRegionName(
                        place.region,
                        regionNames,
                      );
                      setForm((current) => ({
                        ...current,
                        name: place.name,
                        address: place.address,
                        latitude: String(place.lat),
                        longitude: String(place.lon),
                        ...(resolvedRegion
                          ? { regionName: resolvedRegion }
                          : {}),
                      }));
                      if (place.region && resolvedRegion) {
                        setRegionHint({
                          regionName: resolvedRegion,
                          method: place.region.method,
                        });
                      } else {
                        setRegionHint(null);
                      }
                    }}
                  />
                  <small className={addressHint}>
                    Start typing and pick the hotel from Google — address and
                    coordinates fill in automatically.
                  </small>
                </>
              )}
            </label>

            <label className={dialogField}>
              <span>Address</span>
              <div className={addressRow}>
                <input
                  type="text"
                  value={form.address}
                  maxLength={300}
                  placeholder="Street, area, city"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      address: event.target.value,
                    }))
                  }
                />
                <button
                  type="button"
                  className={addressRowButton}
                  onClick={() => void lookupCoordinates()}
                  disabled={geocoding || !form.address.trim()}
                >
                  <MapPin size={13} />
                  {geocoding ? "Finding…" : "Find coordinates"}
                </button>
              </div>
              <small className={addressHint}>
                Enter the full address and let Google fill the coordinates.
              </small>
            </label>

            {geocodeError && (
              <div className={formErrorClass}>
                <MapPin size={13} />
                {geocodeError}
              </div>
            )}

            <div className={dialogGrid}>
              <div className={dialogField}>
                <span>Region</span>
                <select
                  value={form.regionName}
                  onChange={(event) => {
                    setForm((current) => ({
                      ...current,
                      regionName: event.target.value,
                    }));
                    setRegionHint(null);
                  }}
                >
                  {regionNames.map((region) => (
                    <option key={region} value={region}>
                      {region}
                    </option>
                  ))}
                </select>
                <div className="mt-[2px] flex items-start justify-between gap-2">
                  <small className={addressHint}>
                    {regionHint
                      ? regionHint.method === "nearest"
                        ? "Outside mapped zones — nearest region selected. Verify it."
                        : "Auto-detected from coordinates — change it if needed."
                      : "Auto-detected when you pick a Google result or find coordinates."}
                  </small>
                  {form.latitude.trim() !== "" &&
                    form.longitude.trim() !== "" &&
                    Number.isFinite(Number(form.latitude)) &&
                    Number.isFinite(Number(form.longitude)) && (
                      <button
                        type="button"
                        onClick={() => void detectRegion()}
                        disabled={detectingRegion}
                        className="shrink-0 text-[11px] font-semibold text-green underline underline-offset-2 disabled:opacity-50"
                      >
                        {detectingRegion ? "Detecting…" : "Detect from coordinates"}
                      </button>
                    )}
                </div>
              </div>

              <label className={dialogField}>
                <span>Day plan</span>
                <select
                  value={form.dayPlan}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      dayPlan: event.target.value as HotelDayPlan,
                    }))
                  }
                >
                  {DAY_OPTIONS.map((day) => (
                    <option key={day} value={day}>
                      {DAY_LABELS[day]}
                    </option>
                  ))}
                </select>
              </label>

              <label className={dialogField}>
                <span>Latitude</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={form.latitude}
                  placeholder="12.9716"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      latitude: event.target.value,
                    }))
                  }
                />
              </label>

              <label className={dialogField}>
                <span>Longitude</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={form.longitude}
                  placeholder="77.5946"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      longitude: event.target.value,
                    }))
                  }
                />
              </label>

              <label className={dialogField}>
                <span>Stop minutes</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.stopMins}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      stopMins: event.target.value,
                    }))
                  }
                />
              </label>

              <label className={dialogField}>
                <span>Daily bags</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.loadBags}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      loadBags: event.target.value,
                    }))
                  }
                />
              </label>

              <label className={dialogField}>
                <span>Alternate-day bags</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.alternateLoadBags}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      alternateLoadBags: event.target.value,
                    }))
                  }
                />
              </label>

              <label className={dialogField}>
                <span>Rooms</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.rooms}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      rooms: event.target.value,
                    }))
                  }
                />
              </label>
            </div>

            {formError && (
              <div className={formErrorClass}>
                <X size={13} />
                {formError}
              </div>
            )}

            <div className={dialogActions}>
              <Button variant="ghost" onClick={closeEditor} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? "Saving…" : editingId ? "Save changes" : "Add hotel"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

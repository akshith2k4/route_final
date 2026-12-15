"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Loader2 } from "lucide-react";
import type { RegionLookup } from "../lib/region-lookup";

export type GooglePlaceSelection = {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lon: number;
  /** Suggested operating region resolved from the place coordinates/address. */
  region?: RegionLookup | null;
};

type Suggestion = {
  placeId: string;
  mainText: string;
  secondaryText: string;
  text: string;
};

type GoogleHotelSearchProps = {
  cityId: string;
  value: string;
  onChange: (value: string) => void;
  onSelectPlace: (place: GooglePlaceSelection) => void;
  placeholder?: string;
  autoFocus?: boolean;
  ariaLabel?: string;
};

/**
 * Hotel-name input with Google Places suggestions. Typing searches Google
 * (biased to the city server-side); picking a suggestion fetches its details
 * and hands name/address/coordinates back via onSelectPlace. Manual typing
 * always remains possible if search is unavailable.
 */
export default function GoogleHotelSearch({
  cityId,
  value,
  onChange,
  onSelectPlace,
  placeholder,
  autoFocus = false,
  ariaLabel = "Hotel name",
}: GoogleHotelSearchProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const sessionTokenRef = useRef<string>("");
  if (!sessionTokenRef.current) sessionTokenRef.current = crypto.randomUUID();
  const suppressRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    sessionTokenRef.current = crypto.randomUUID();
    suppressRef.current = null;
    requestSeqRef.current += 1;
  }, [cityId]);

  useEffect(() => {
    const query = value.trim();
    if (query.length < 3 || suppressRef.current === value) {
      setSuggestions([]);
      setSearched(false);
      setLoading(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch(
            `/api/${cityId}/places-autocomplete`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                input: query,
                sessionToken: sessionTokenRef.current,
              }),
            },
          );
          const data = (await response.json().catch(() => null)) as
            | { suggestions?: Suggestion[]; error?: string }
            | null;
          if (seq !== requestSeqRef.current) return;
          if (!response.ok) {
            setSuggestions([]);
            setSearchError(
              data?.error ?? "Google search is unavailable right now.",
            );
          } else {
            setSuggestions(data?.suggestions ?? []);
            setSearchError(null);
          }
          setSearched(true);
          setActiveIndex(-1);
          setOpen(true);
        } catch {
          if (seq !== requestSeqRef.current) return;
          setSuggestions([]);
          setSearchError("Google search is unavailable right now.");
          setSearched(true);
        } finally {
          if (seq === requestSeqRef.current) setLoading(false);
        }
      })();
    }, 250);

    return () => window.clearTimeout(timer);
  }, [cityId, value]);

  async function selectSuggestion(suggestion: Suggestion) {
    if (selecting) return;
    setSelecting(true);
    setSearchError(null);
    try {
      const response = await fetch(`/api/${cityId}/places-details`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeId: suggestion.placeId,
          sessionToken: sessionTokenRef.current,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | {
            place?: {
              placeId: string;
              name: string;
              address: string;
              latitude: number;
              longitude: number;
            };
            region?: RegionLookup | null;
            error?: string;
          }
        | null;
      if (!response.ok || !data?.place) {
        setSearchError(
          data?.error ?? "Could not fetch that place from Google.",
        );
        return;
      }
      const place = data.place;
      suppressRef.current = place.name;
      sessionTokenRef.current = crypto.randomUUID();
      setOpen(false);
      setSuggestions([]);
      onSelectPlace({
        placeId: place.placeId,
        name: place.name,
        address: place.address,
        lat: place.latitude,
        lon: place.longitude,
        region: data.region ?? null,
      });
    } catch {
      setSearchError("Could not fetch that place from Google.");
    } finally {
      setSelecting(false);
    }
  }

  function handleInputChange(next: string) {
    if (suppressRef.current !== null && next !== suppressRef.current) {
      suppressRef.current = null;
    }
    setSearchError(null);
    onChange(next);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && suggestions.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) =>
        current >= suggestions.length - 1 ? 0 : current + 1,
      );
    } else if (event.key === "ArrowUp" && suggestions.length > 0) {
      event.preventDefault();
      setActiveIndex((current) =>
        current <= 0 ? suggestions.length - 1 : current - 1,
      );
    } else if (event.key === "Enter" && open && activeIndex >= 0) {
      const suggestion = suggestions[activeIndex];
      if (suggestion) {
        event.preventDefault();
        void selectSuggestion(suggestion);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  const showDropdown =
    open &&
    (loading || suggestions.length > 0 || searched || searchError !== null);

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setActiveIndex(-1);
        }
      }}
    >
      <input
        type="text"
        value={value}
        maxLength={200}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls="google-hotel-suggestions"
        onChange={(event) => handleInputChange(event.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => {
          if (suggestions.length > 0 || searched) setOpen(true);
        }}
        className="w-full"
      />
      {(loading || selecting) && (
        <Loader2
          size={14}
          className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted"
          aria-hidden="true"
        />
      )}

      {showDropdown && (
        <div
          id="google-hotel-suggestions"
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-[280px] overflow-y-auto rounded-[9px] border border-line-strong bg-paper shadow-[0_10px_28px_rgba(24,36,30,0.16)] py-1"
        >
          {searchError ? (
            <p className="px-3 py-2 text-[12.5px] font-semibold text-[#b45309]">
              {searchError}
              <span className="block font-medium text-faint">
                You can still type the name and address manually.
              </span>
            </p>
          ) : suggestions.length === 0 ? (
            <p className="px-3 py-2 text-[12.5px] text-faint">
              {loading
                ? "Searching Google…"
                : "No Google results — keep typing or enter it manually."}
            </p>
          ) : (
            suggestions.map((suggestion, index) => (
              <button
                key={suggestion.placeId}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={`block w-full px-3 py-2 text-left transition-colors ${
                  index === activeIndex ? "bg-bone" : "hover:bg-bone"
                }`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  void selectSuggestion(suggestion);
                }}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <span className="block truncate text-[13.5px] font-semibold text-ink">
                  {suggestion.mainText}
                </span>
                {suggestion.secondaryText && (
                  <span className="block truncate text-[12px] text-faint">
                    {suggestion.secondaryText}
                  </span>
                )}
              </button>
            ))
          )}
          <div className="border-t border-line px-3 py-1.5 text-right text-[10.5px] font-semibold tracking-[0.04em] text-faint">
            Powered by Google
          </div>
        </div>
      )}
    </div>
  );
}

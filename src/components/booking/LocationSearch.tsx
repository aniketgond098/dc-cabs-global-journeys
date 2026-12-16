import { useEffect, useMemo, useRef, useState } from "react";
import {
  defaultGeocodingProvider,
  type GeocodingProvider,
  type GeocodingSuggestion,
} from "@/lib/map/geocoding";
import { useSiteLanguage } from "@/lib/site-language";
import { ThemedSpinner } from "@/components/site/ThemedSpinner";

export type JourneyLocation = {
  id?: string;
  cityId?: string;
  kind?: "airport";
  label: string;
  context: string;
  coordinates: [number, number] | null;
  bookable: boolean;
  source?: "catalog" | "geocoding" | "custom_address";
};

export type { GeocodingSuggestion };

type SearchScope = "selected_city" | "india";

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cityMatchesSuggestion(cityName: string, suggestion: GeocodingSuggestion) {
  const city = normalize(cityName);
  const aliases =
    city === "bengaluru" || city === "bangalore"
      ? ["bengaluru", "bangalore"]
      : city === "delhi" || city === "new delhi"
        ? ["delhi", "new delhi"]
        : city === "mumbai" || city === "bombay"
          ? ["mumbai", "bombay"]
          : [city];
  const context = normalize(
    [suggestion.city, suggestion.district, suggestion.state].filter(Boolean).join(" "),
  );
  return aliases.some(
    (alias) => context === alias || context.includes(`${alias} `) || context.includes(` ${alias}`),
  );
}

export function LocationSearch({
  label,
  value,
  onChange,
  cityName,
  cityId,
  searchScope = "selected_city",
  placeholder,
  disabled = false,
  disabledMessage,
  geocodingProvider = defaultGeocodingProvider,
}: {
  label: string;
  value: JourneyLocation | null;
  onChange: (location: JourneyLocation | null) => void;
  cityName?: string;
  cityId?: string;
  searchScope?: SearchScope;
  placeholder?: string;
  disabled?: boolean;
  disabledMessage?: string;
  geocodingProvider?: GeocodingProvider;
}) {
  const { t, language } = useSiteLanguage();
  const [query, setQuery] = useState(value?.label ?? "");
  const [suggestions, setSuggestions] = useState<GeocodingSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const cityScoped = searchScope === "selected_city" && Boolean(cityName);

  const scopedSuggestions = useMemo(() => {
    const inIndia = suggestions.filter(
      (suggestion) => !suggestion.country || normalize(suggestion.country) === "india",
    );
    if (!cityScoped || !cityName) return inIndia;
    return inIndia.filter((suggestion) => cityMatchesSuggestion(cityName, suggestion));
  }, [suggestions, cityName, cityScoped]);

  useEffect(() => {
    setQuery(value?.label ?? "");
  }, [value?.id, value?.label]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!open || query.trim().length < 2 || (value && value.label === query)) {
      abortRef.current?.abort();
      setSuggestions([]);
      setSearching(false);
      return;
    }

    let active = true;
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setSuggestions([]);
    setSearchError("");
    setSearching(true);

    const timer = window.setTimeout(() => {
      const geocodeQuery =
        cityScoped && cityName ? `${query.trim()}, ${cityName}, India` : `${query.trim()}, India`;
      void geocodingProvider
        .search(geocodeQuery, controller.signal, language, "IN")
        .then((results) => {
          if (!active) return;
          setSuggestions(results);
          setSearching(false);
        })
        .catch(() => {
          if (!active || controller.signal.aborted) return;
          setSearchError("Place search is temporarily unavailable. Please try again.");
          setSearching(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, retryCount, open, geocodingProvider, cityScoped, cityName, value, language]);

  function selectSuggestion(suggestion: GeocodingSuggestion) {
    const placeContext =
      suggestion.placeFormatted ??
      [suggestion.city, suggestion.district, suggestion.state, suggestion.country]
        .filter(Boolean)
        .join(", ");
    const selected: JourneyLocation = {
      ...(cityId ? { cityId } : {}),
      ...(suggestion.kind ? { kind: suggestion.kind } : {}),
      label: suggestion.name,
      context: placeContext || (cityScoped ? `India · ${cityName}` : "India"),
      coordinates: suggestion.coordinates,
      bookable: false,
      source: "geocoding",
    };
    setQuery(selected.label);
    onChange(selected);
    setOpen(false);
    setSearchError("");
    setSelectionError("");
  }

  function selectTypedAddress() {
    const address = query.trim();
    if (!address) return;
    const selected: JourneyLocation = {
      ...(cityId ? { cityId } : {}),
      ...(/\b(?:airport|aerodrome)\b/i.test(address) ? { kind: "airport" as const } : {}),
      label: address,
      context: cityScoped && cityName ? `${cityName}, India` : "India",
      coordinates: null,
      bookable: false,
      source: "custom_address",
    };
    onChange(selected);
    setOpen(false);
    setSelectionError("Address selected. DC Cabs will validate it before creating a fare.");
  }

  const searchLabel = cityScoped ? `${cityName} locations` : t("Locations across India");

  return (
    <div ref={wrapperRef} className="relative">
      <label className="eyebrow block text-foreground/60" htmlFor={`location-${label}`}>
        {label}
      </label>
      <input
        id={`location-${label}`}
        className="mt-2 w-full border border-border bg-background px-4 py-4 text-base text-foreground outline-none transition focus:border-primary focus:ring-1 focus:ring-primary"
        autoComplete="off"
        disabled={disabled}
        value={query}
        placeholder={
          placeholder ??
          (cityScoped
            ? `${t("Search any address or place in")} ${cityName}…`
            : t("Search any address, city or place in India…"))
        }
        aria-expanded={open}
        aria-controls={`location-options-${label}`}
        role="combobox"
        aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          onChange(null);
          setSearchError("");
          setSelectionError("");
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      />
      {disabled && disabledMessage ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {disabledMessage}
        </p>
      ) : null}
      {open && query.trim().length >= 2 ? (
        <div
          id={`location-options-${label}`}
          role="listbox"
          className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto border border-border bg-charcoal shadow-2xl"
        >
          {scopedSuggestions.length ? (
            <p className="border-b border-border px-4 py-2 text-[0.65rem] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              {searchLabel}
            </p>
          ) : null}
          {scopedSuggestions.map((suggestion) => (
            <button
              type="button"
              role="option"
              aria-selected={false}
              key={suggestion.id}
              onClick={() => selectSuggestion(suggestion)}
              className="block w-full border-b border-border px-4 py-3 text-left transition hover:bg-surface focus:bg-surface focus:outline-none"
            >
              <span className="block text-sm font-semibold text-foreground">{suggestion.name}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {suggestion.placeFormatted ??
                  [suggestion.city, suggestion.district, suggestion.state, suggestion.country]
                    .filter(Boolean)
                    .join(", ")}
              </span>
            </button>
          ))}
          {query.trim().length >= 2 ? (
            <button
              type="button"
              role="option"
              aria-selected={false}
              onClick={selectTypedAddress}
              className="block w-full border-b border-border bg-surface/30 px-4 py-3 text-left transition hover:bg-surface focus:bg-surface focus:outline-none"
            >
              <span className="block text-sm font-semibold text-primary">
                📍 {t("Use “{address}” as an address").replace("{address}", query.trim())}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {cityScoped
                  ? t("The server checks that the address is in the selected city.")
                  : t("The server checks that the address is in India.")}
              </span>
            </button>
          ) : null}
          {!scopedSuggestions.length ? (
            searching ? (
              <ThemedSpinner
                label={t("Searching places…")}
                className="px-4 py-3 text-sm text-muted-foreground"
              />
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">
                {cityScoped
                  ? t("No matching places found in the selected city.")
                  : t("No matching places found in India.")}
              </p>
            )
          ) : null}
          {searchError ? (
            <p role="alert" className="px-4 py-3 text-sm text-muted-foreground">
              {t(searchError)}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => setRetryCount((count) => count + 1)}
              >
                {t("Retry")}
              </button>
            </p>
          ) : null}
        </div>
      ) : null}
      {selectionError ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {t(selectionError)}
        </p>
      ) : null}
    </div>
  );
}

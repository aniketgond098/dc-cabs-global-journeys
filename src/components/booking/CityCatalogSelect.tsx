import { useMemo, useRef, useState } from "react";
import { cityDisplayName, filterSupportedCities } from "@/lib/booking-selection";
import type { SupportedCity } from "@/lib/booking-catalog";
import { useSiteLanguage } from "@/lib/site-language";
import { ThemedSpinner } from "@/components/site/ThemedSpinner";

export function CityCatalogSelect({
  cities,
  selectedCityId,
  loading,
  error,
  onRetry,
  onSelect,
}: {
  cities: SupportedCity[];
  selectedCityId: string;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onSelect: (cityId: string) => void;
}) {
  const { t } = useSiteLanguage();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filtered = useMemo(() => filterSupportedCities(cities, query), [cities, query]);
  const selected = cities.find((city) => city.id === selectedCityId);

  return (
    <div>
      <label htmlFor="booking-city-search" className="eyebrow mb-2 block text-foreground/70">
        {t("City")}
      </label>
      <div
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            // iOS Safari often reports no relatedTarget when a suggestion is tapped.
            // Defer closing so the option's click can select the city first.
            blurTimer.current = setTimeout(() => setOpen(false), 120);
          }
        }}
      >
        <input
          id="booking-city-search"
          name="booking-city-search"
          type="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          inputMode="search"
          enterKeyHint="search"
          value={open ? query : selected ? cityDisplayName(selected) : query}
          disabled={loading || Boolean(error)}
          placeholder={
            loading ? t("Loading supported cities…") : t("Search supported Indian cities")
          }
          aria-expanded={open}
          aria-controls="booking-city-options"
          onFocus={() => {
            if (blurTimer.current) clearTimeout(blurTimer.current);
            setQuery("");
            setOpen(true);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          className="min-w-0 max-w-full w-full border border-border bg-background px-4 py-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
        {open ? (
          <div
            id="booking-city-options"
            role="listbox"
            aria-label={t("Supported Indian cities")}
            className="absolute z-40 mt-1 max-h-56 w-full overflow-y-auto border border-border bg-charcoal shadow-2xl sm:max-h-72"
          >
            {filtered.length ? (
              filtered.map((city) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={city.id === selectedCityId}
                  key={city.id}
                  onClick={() => {
                    if (blurTimer.current) clearTimeout(blurTimer.current);
                    onSelect(city.id);
                    setQuery("");
                    setOpen(false);
                  }}
                  className={`flex min-h-12 w-full items-center justify-between border-b border-border/50 px-4 py-3 text-left text-sm transition hover:bg-surface ${city.id === selectedCityId ? "bg-surface font-semibold text-primary" : "text-foreground"}`}
                >
                  <span>{cityDisplayName(city)}</span>
                  {city.id === selectedCityId ? (
                    <span className="text-xs text-primary">{t("Selected")}</span>
                  ) : null}
                </button>
              ))
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">
                {query
                  ? `${t("No supported city matches")} “${query}”.`
                  : t("No supported Indian cities are available.")}
              </p>
            )}
          </div>
        ) : null}
      </div>
      {loading ? (
        <ThemedSpinner
          label={t("Loading supported cities from the DC Cabs catalog…")}
          className="mt-2 text-xs text-muted-foreground"
        />
      ) : null}
      {error ? (
        <div role="alert" className="mt-3 text-sm text-muted-foreground">
          <p>{t(error)}</p>
          <button type="button" className="mt-2 underline" onClick={onRetry}>
            {t("Retry city catalog")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

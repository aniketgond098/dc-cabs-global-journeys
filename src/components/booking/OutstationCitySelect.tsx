import { useMemo, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";

import type { SupportedCity } from "@/lib/booking-catalog";
import { cityDisplayName, filterSupportedCities } from "@/lib/booking-selection";
import { useSiteLanguage } from "@/lib/site-language";

type CityOption = { label: string; value: string; supported: boolean };

export function OutstationCitySelect({
  cities,
  value,
  onChange,
}: {
  cities: SupportedCity[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useSiteLanguage();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const matches = useMemo(() => filterSupportedCities(cities, value), [cities, value]);
  const exactMatch = matches.some(
    (city) =>
      cityDisplayName(city).toLocaleLowerCase("en") === value.trim().toLocaleLowerCase("en"),
  );
  const options = useMemo<CityOption[]>(() => {
    const suggestions = matches.map((city) => ({
      label: cityDisplayName(city),
      value: cityDisplayName(city),
      supported: true,
    }));
    if (value.trim() && !exactMatch) {
      suggestions.push({ label: value.trim(), value: value.trim(), supported: false });
    }
    return suggestions;
  }, [exactMatch, matches, value]);

  function choose(option: CityOption) {
    onChange(option.value);
    setOpen(false);
    setActiveIndex(0);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open && (event.key === "ArrowDown" || event.key === "Enter")) {
      setOpen(true);
      setActiveIndex(0);
      return;
    }
    if (!open || options.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + options.length) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const selected = options[activeIndex] ?? options[0];
      if (selected) choose(selected);
    }
  }

  return (
    <div className="relative">
      <label htmlFor="outstation-destination-city" className="eyebrow block text-foreground/60">
        {t("Destination")} {t("City")}
      </label>
      <div className="relative mt-2">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          id="outstation-destination-city"
          name="outstation-destination-city"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="outstation-destination-city-options"
          aria-activedescendant={
            open && options.length ? `outstation-city-option-${activeIndex}` : undefined
          }
          autoComplete="off"
          autoCapitalize="words"
          maxLength={120}
          value={value}
          placeholder={t("Search or enter a destination city")}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            onChange(event.target.value);
            setActiveIndex(0);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          className="h-14 w-full border border-border bg-background pl-11 pr-12 text-base text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
        <ChevronDown
          aria-hidden="true"
          className={`pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground transition ${open ? "rotate-180" : ""}`}
        />
      </div>
      {open && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden border border-border bg-charcoal shadow-2xl shadow-black/40">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="eyebrow text-foreground/70">
              {value.trim() ? t("Matching cities") : t("Suggested cities")}
            </p>
            <span className="text-[11px] text-muted-foreground">
              {matches.length} {t("cities found")}
            </span>
          </div>
          {options.length ? (
            <div
              id="outstation-destination-city-options"
              role="listbox"
              aria-label={t("Destination city suggestions")}
              className="max-h-[min(52vh,20rem)] overflow-y-auto overscroll-contain p-1"
            >
              {options.map((option, index) => (
                <button
                  id={`outstation-city-option-${index}`}
                  key={`${option.supported ? "catalog" : "custom"}-${option.value}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                  className={`flex min-h-12 w-full items-center gap-3 px-3 py-3 text-left text-sm transition ${index === activeIndex ? "bg-surface text-foreground" : "text-foreground/85 hover:bg-surface/70"}`}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center border border-border bg-background text-muted-foreground">
                    {option.supported ? (
                      <MapPin className="size-4" />
                    ) : (
                      <Search className="size-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.supported ? (
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {t("Service city")}
                    </span>
                  ) : (
                    <span className="text-[10px] uppercase tracking-wider text-primary">
                      {t("Use destination")}
                    </span>
                  )}
                  {value.trim().toLocaleLowerCase("en") ===
                    option.value.toLocaleLowerCase("en") && (
                    <Check className="size-4 shrink-0 text-primary" />
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="px-4 py-5 text-sm text-muted-foreground">
              {t("Enter a destination city in India.")}
            </p>
          )}
          <p className="border-t border-border px-4 py-3 text-xs leading-5 text-muted-foreground">
            {t("Choose a suggestion or enter any destination city in India.")}
          </p>
        </div>
      )}
    </div>
  );
}

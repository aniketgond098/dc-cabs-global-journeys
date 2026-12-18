import { ArrowUpRight, Briefcase, Check, Users } from "lucide-react";
import { categoryImage, type Category } from "./vehicle-category";
import { useSiteLanguage } from "@/lib/site-language";

export function VehicleCategoryCard({
  category,
  selected,
  onSelect,
  disabled = false,
  fareAvailability,
  disabledReason,
  priority = false,
}: {
  category: Category;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
  fareAvailability?: string;
  disabledReason?: string;
  priority?: boolean;
}) {
  const { t } = useSiteLanguage();

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      disabled={disabled}
      className={`booking-vehicle-card group flex h-full w-full flex-col overflow-hidden border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-55 ${selected ? "is-selected border-primary bg-surface" : "border-border bg-charcoal hover:border-foreground/40"}`}
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden">
        <img
          src={categoryImage(category)}
          alt={t(category.name)}
          referrerPolicy="no-referrer"
          className="booking-vehicle-card__image size-full object-cover opacity-85 transition duration-500 group-hover:scale-[1.035] group-hover:opacity-100"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-transparent" />
        <span
          className="absolute right-3 top-3 grid size-8 place-items-center border border-hairline bg-background"
          aria-hidden="true"
        >
          {selected ? (
            <Check className="size-4 text-primary-tint" />
          ) : (
            <ArrowUpRight className="size-4" />
          )}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h3 className="font-display text-xl font-bold uppercase sm:text-2xl">{t(category.name)}</h3>
        {category.models && category.models.length > 0 ? (
          <p className="mt-1.5 flex min-h-8 flex-wrap gap-x-1 text-xs leading-relaxed text-muted-foreground">
            {category.models.map((model, index) => {
              const unavailable = category.model_availability?.[model] === "unavailable";
              return (
                <span key={model}>
                  {index > 0 ? "· " : ""}
                  {model}
                  {unavailable ? (
                    <span className="font-semibold text-primary">
                      {" "}
                      ({t("Unavailable in this city")})
                    </span>
                  ) : null}
                </span>
              );
            })}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Users className="size-4" /> {t("Up to")} {category.passenger_capacity}{" "}
            {t("passengers")}
          </span>
          {category.luggage_capacity !== null ? (
            <span className="inline-flex items-center gap-1">
              <Briefcase className="size-4" /> {category.luggage_capacity} {t("luggage")}
            </span>
          ) : null}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/70 pt-4">
          <span className="min-w-0 truncate text-[11px] font-medium text-foreground/75">
            {fareAvailability ?? t("Exact model rate checked after journey details")}
          </span>
          <span className="shrink-0 text-xs font-semibold text-primary">
            {selected ? t("Selected") : t("Choose vehicle")}
          </span>
        </div>
        {disabled ? (
          <p className="mt-2 text-[11px] text-muted-foreground">
            {disabledReason ??
              `${t("Not available for")} ${category.passenger_capacity} ${t("passengers.")}`}
          </p>
        ) : null}
      </div>
    </button>
  );
}

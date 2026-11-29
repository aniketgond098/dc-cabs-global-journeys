import { ArrowUpRight, Briefcase, Check, Users } from "lucide-react";
import { categoryImage, type Category } from "./vehicle-category";
import { useSiteLanguage } from "@/lib/site-language";

export function VehicleCategoryCard({
  category,
  selected,
  onSelect,
  disabled = false,
  fareAvailability,
}: {
  category: Category;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
  fareAvailability?: string;
}) {
  const { t } = useSiteLanguage();
  const isPriceOnRequest = category.pricing_type === "price_on_request";
  const isFixedPrice = category.pricing_type === "fixed";

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      disabled={disabled}
      className={`group flex h-full w-full flex-col overflow-hidden border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-55 ${selected ? "border-primary bg-surface" : "border-border bg-charcoal hover:border-foreground/40"}`}
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden">
        <img
          src={categoryImage(category)}
          alt={t(category.name)}
          referrerPolicy="no-referrer"
          className="size-full object-cover opacity-85 transition duration-700 group-hover:scale-105 group-hover:opacity-100"
          loading="lazy"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-transparent" />
        {isPriceOnRequest ? (
          <span className="absolute top-3 left-3 border border-primary/60 bg-background/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-primary">
            {t("Price on Request")}
          </span>
        ) : null}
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
          <p className="mt-1.5 line-clamp-2 min-h-8 text-xs leading-relaxed text-muted-foreground">
            {category.models.join(" · ")}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Users className="size-4" /> {t("Up to")} {category.passenger_capacity} {t("passengers")}
          </span>
          {category.luggage_capacity !== null ? (
            <span className="inline-flex items-center gap-1">
              <Briefcase className="size-4" /> {category.luggage_capacity} {t("luggage")}
            </span>
          ) : null}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/70 pt-4">
          <span className="min-w-0 truncate text-[11px] font-medium text-foreground/75">
            {fareAvailability ??
              (isPriceOnRequest
                ? t("Custom quotation")
                : isFixedPrice
                  ? t("Fixed pricing category")
                  : t("Pricing classification pending"))}
          </span>
          <span className="shrink-0 text-xs font-semibold text-primary">
            {selected ? t("Selected") : isPriceOnRequest ? t("Request quote") : t("Choose vehicle")}
          </span>
        </div>
        {disabled ? (
          <p className="mt-2 text-[11px] text-muted-foreground">
            {t("Not available for")} {category.passenger_capacity} {t("passengers.")}
          </p>
        ) : null}
      </div>
    </button>
  );
}

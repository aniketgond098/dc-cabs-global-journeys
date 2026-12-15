import { businessRegistration } from "@/content/business";
import { useSiteLanguage } from "@/lib/site-language";

type BusinessGstInformationProps = {
  compact?: boolean;
};

export function BusinessGstInformation({ compact = false }: BusinessGstInformationProps) {
  const { t } = useSiteLanguage();
  if (compact) {
    return (
      <div className="mt-5 border-t border-border/70 pt-4 text-xs text-muted-foreground">
        <p>
          {businessRegistration.tradeName} · GSTIN {businessRegistration.gstin}
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby="business-gst-heading" className="border-t border-border">
      <div className="container-x flex flex-col gap-2 py-4 text-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="business-gst-heading"
            className="font-display font-semibold uppercase tracking-wide text-foreground"
          >
            {t("Business & GST Information")}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
            <span className="font-medium text-foreground">DC Cabs</span>
            <span aria-hidden="true">·</span>
            <span>
              {t("GSTIN:")} {businessRegistration.gstin}
            </span>
            <span className="inline-flex items-center border border-emerald-500/25 bg-emerald-500/5 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wider text-emerald-300">
              {t("GST Registered Business")}
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}

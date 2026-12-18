import { useEffect, useState } from "react";
import { Coins } from "lucide-react";
import { homeLanguages } from "@/content/home-language";
import { displayCurrencies, isDisplayCurrency, type DisplayCurrency } from "@/lib/currency";
import { useSiteLanguage } from "@/lib/site-language";
import { ThemedSpinner } from "@/components/site/ThemedSpinner";

type FareLine = [string, number | string | null];
type ExchangeRate = { rate: number; date: string };

const exchangeRateCache = new Map<string, { value: ExchangeRate; expiresAt: number }>();
const exchangeRateRequests = new Map<string, Promise<ExchangeRate>>();

function getExchangeRate(base: string, currency: string): Promise<ExchangeRate> {
  const key = `${base}:${currency}`;
  const cached = exchangeRateCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  if (cached) exchangeRateCache.delete(key);

  const pending = exchangeRateRequests.get(key);
  if (pending) return pending;

  const request = fetch(
    `/api/v1/currency-rate?base=${encodeURIComponent(base)}&currency=${encodeURIComponent(currency)}`,
  )
    .then(async (response) => {
      if (!response.ok) throw new Error("Exchange rate unavailable.");
      const body: unknown = await response.json();
      if (
        typeof body !== "object" ||
        body === null ||
        !("rate" in body) ||
        typeof body.rate !== "number" ||
        !Number.isFinite(body.rate) ||
        !("date" in body) ||
        typeof body.date !== "string"
      ) {
        throw new Error("Exchange rate response was invalid.");
      }
      const value = { rate: body.rate, date: body.date };
      exchangeRateCache.set(key, { value, expiresAt: Date.now() + 5 * 60_000 });
      return value;
    })
    .finally(() => exchangeRateRequests.delete(key));
  exchangeRateRequests.set(key, request);
  return request;
}

function money(value: unknown, currency: string, locale: string, wholeUnits = false) {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    ...(wholeUnits ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  }).format(amount);
}

function titleForComponent(value: string) {
  switch (value) {
    case "baseFare":
      return "Base Fare";
    case "extraDistance":
      return "Extra Kilometres";
    case "distanceFare":
      return "One-way Distance Fare";
    case "initialCharge":
      return "Initial Charge";
    case "extraDuration":
      return "Extra Hours";
    case "driverAllowance":
      return "Driver Allowance";
    case "nightHalt":
      return "Night Halt";
    case "nightCharge":
      return "Night Charge";
    case "tax":
      return "GST";
    case "taxRatePercent":
      return "GST Rate";
    case "subtotal":
      return "Subtotal";
    case "total":
      return "Total";
    default:
      return value.replaceAll(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
  }
}

export function FareCurrencyBreakdown({
  lines,
  quoteCurrency,
  totalAmount,
}: {
  lines: FareLine[];
  quoteCurrency: string;
  totalAmount: number | string | null;
}) {
  const { language, t, currency, setCurrency } = useSiteLanguage();
  const [exchangeRate, setExchangeRate] = useState<{ rate: number; date: string } | null>(null);
  const [rateLoading, setRateLoading] = useState(false);
  const locale = homeLanguages[language].htmlLang;

  useEffect(() => {
    if (currency === quoteCurrency) {
      setExchangeRate(null);
      setRateLoading(false);
      return;
    }
    let active = true;
    const cached = exchangeRateCache.get(`${quoteCurrency}:${currency}`);
    if (cached && cached.expiresAt > Date.now()) {
      setExchangeRate(cached.value);
      setRateLoading(false);
      return () => {
        active = false;
      };
    }
    setRateLoading(true);
    void getExchangeRate(quoteCurrency, currency)
      .then((rate) => {
        if (active) setExchangeRate(rate);
      })
      .catch(() => {
        if (active) setExchangeRate(null);
      })
      .finally(() => {
        if (active) setRateLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currency, quoteCurrency]);

  const converted = exchangeRate !== null;
  const formatAmount = (value: number | string | null) => {
    if (currency === quoteCurrency) return money(value, quoteCurrency, locale);
    if (!converted) return money(value, quoteCurrency, locale);
    const convertedAmount = Number(value) * exchangeRate.rate;
    const displayAmount = currency === "INR" ? convertedAmount : Math.round(convertedAmount);
    return money(displayAmount, currency, locale, currency !== "INR");
  };
  const currencyNames = new Intl.DisplayNames([locale], { type: "currency" });

  return (
    <>
      <div className="mt-4 space-y-1">
        <label
          htmlFor="fare-display-currency"
          className="mb-3 block min-w-0 rounded-lg border border-border/80 bg-background/60 p-3 focus-within:border-primary/60"
        >
          <span className="flex min-w-0 items-center gap-2 text-xs font-semibold">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
              <Coins aria-hidden="true" className="size-4" />
            </span>
            <span className="min-w-0 truncate">{t("Display currency")}</span>
          </span>
          <select
            id="fare-display-currency"
            aria-label={t("Display currency")}
            value={currency}
            onChange={(event) => {
              if (isDisplayCurrency(event.target.value)) {
                setCurrency(event.target.value as DisplayCurrency);
              }
            }}
            className="mt-2 block w-full min-w-0 max-w-full rounded-md border border-border bg-charcoal px-3 py-2.5 text-sm font-semibold text-foreground outline-none transition focus:border-primary"
          >
            {Object.entries(displayCurrencies).map(([code, details]) => (
              <option key={code} value={code}>
                {code} · {currencyNames.of(code) ?? details.label}
              </option>
            ))}
          </select>
        </label>
        {lines.map(([key, value]) => (
          <div
            key={key}
            className={`flex justify-between gap-4 border-b border-border/70 py-3 text-sm ${key === "total" ? "text-base font-bold text-primary" : "text-muted-foreground"}`}
          >
            <span>{t(titleForComponent(key))}</span>
            <span>{key === "taxRatePercent" ? `${value}%` : formatAmount(value)}</span>
          </div>
        ))}
      </div>
      {currency !== quoteCurrency ? (
        <div
          className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          {converted ? (
            <>
              <p className="font-semibold text-foreground">
                {t("Indicative conversion")}: {formatAmount(totalAmount)}
              </p>
              <p className="mt-1">
                1 {quoteCurrency} ={" "}
                {exchangeRate.rate.toLocaleString(locale, {
                  maximumFractionDigits: 6,
                })}{" "}
                {currency} · {exchangeRate.date}
              </p>
              <p className="mt-1 font-medium text-foreground">
                {t("Payment charged in")} {quoteCurrency}
              </p>
            </>
          ) : rateLoading ? (
            <ThemedSpinner label={t("Getting an indicative exchange rate…")} />
          ) : (
            <p>{t("Conversion unavailable")}</p>
          )}
        </div>
      ) : null}
    </>
  );
}

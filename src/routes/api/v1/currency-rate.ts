import { createFileRoute } from "@tanstack/react-router";
import { isDisplayCurrency } from "@/lib/currency";

type CachedRate = { rate: number; date: string; expiresAt: number };
const rateCache = new Map<string, CachedRate>();

export const Route = createFileRoute("/api/v1/currency-rate")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const currency = url.searchParams.get("currency")?.toUpperCase() ?? "";
        const base = url.searchParams.get("base")?.toUpperCase() ?? "INR";
        if (!isDisplayCurrency(currency) || !isDisplayCurrency(base)) {
          return Response.json({ error: "Unsupported display currency." }, { status: 400 });
        }
        if (currency === base) {
          return Response.json(
            {
              base,
              currency,
              rate: 1,
              date: new Date().toISOString().slice(0, 10),
              source: "identity",
            },
            {
              headers: { "cache-control": "public, max-age=3600, s-maxage=3600" },
            },
          );
        }

        const cacheKey = `${base}:${currency}`;
        const cached = rateCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          return Response.json(
            { base, currency, rate: cached.rate, date: cached.date, source: "Frankfurter" },
            {
              headers: { "cache-control": "public, max-age=3600, s-maxage=3600" },
            },
          );
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        try {
          const response = await fetch(
            `https://api.frankfurter.dev/v2/rate/${base.toLowerCase()}/${currency.toLowerCase()}`,
            { signal: controller.signal, headers: { accept: "application/json" } },
          );
          if (!response.ok) throw new Error("Rate provider unavailable.");
          const result: unknown = await response.json();
          if (
            typeof result !== "object" ||
            result === null ||
            !("rate" in result) ||
            typeof result.rate !== "number" ||
            !Number.isFinite(result.rate) ||
            result.rate <= 0 ||
            !("date" in result) ||
            typeof result.date !== "string"
          )
            throw new Error("Rate provider response was invalid.");
          const value = {
            rate: result.rate,
            date: result.date,
            expiresAt: Date.now() + 60 * 60 * 1000,
          };
          rateCache.set(cacheKey, value);
          return Response.json(
            { base, currency, rate: value.rate, date: value.date, source: "Frankfurter" },
            {
              headers: { "cache-control": "public, max-age=3600, s-maxage=3600" },
            },
          );
        } catch {
          return Response.json(
            { error: "An indicative currency rate is temporarily unavailable." },
            {
              status: 503,
              headers: { "cache-control": "no-store" },
            },
          );
        } finally {
          clearTimeout(timeout);
        }
      },
    },
  },
});

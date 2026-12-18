import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { homeLanguages } from "@/content/home-language";
import { useSiteLanguage } from "@/lib/site-language";
import { ThemedSpinner } from "@/components/site/ThemedSpinner";

type BookingConfirmation = {
  booking_reference: string;
  status: string;
  payment_status: string;
  currency_code: string;
  total_amount: number | string;
  pickup_at: string;
  trip_type: string;
  package_tier: string;
  passenger_count: number;
  origin_address?: string | null;
  destination_address?: string | null;
  route_distance_km?: number | string | null;
  route_estimated_duration_hours?: number | string | null;
  customer?: { full_name?: string } | null;
  origin_city?: { name?: string } | null;
  destination_city?: { name?: string } | null;
  vehicle_category?: { name?: string } | null;
};

function packageLabel(value: string, t: (source: string) => string) {
  switch (value) {
    case "4hr_40km":
      return t("Local Rental – 4 Hours / 40 KM");
    case "8hr_80km":
      return t("Local Rental – 8 Hours / 80 KM");
    case "airport_transfer":
      return t("Airport Transfer");
    case "outstation":
      return t("Outstation");
    default:
      return t(value.replaceAll("_", " "));
  }
}

export const Route = createFileRoute("/booking-confirmation")({
  component: BookingConfirmationPage,
});

function BookingConfirmationPage() {
  const { t, language } = useSiteLanguage();
  const locale = homeLanguages[language].htmlLang;
  const bookingId = new URLSearchParams(
    typeof window === "undefined" ? "" : window.location.search,
  ).get("booking_id");
  const [booking, setBooking] = useState<BookingConfirmation | null>(null);
  const [error, setError] = useState("");
  const [statusLoading, setStatusLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setError("");
    setStatusLoading(true);
    if (!bookingId) {
      setError("The booking reference is missing.");
      setStatusLoading(false);
      return;
    }
    const token = sessionStorage.getItem(`dc-payment:${bookingId}`);
    if (!token) {
      setError("This booking status cannot be accessed from this browser session.");
      setStatusLoading(false);
      return;
    }
    const controller = new AbortController();
    let timeout: number | undefined;
    const loadStatus = async (attempt = 0) => {
      try {
        const response = await fetch(
          `/api/v1/payments/status?booking_id=${encodeURIComponent(bookingId)}`,
          {
            headers: { "x-booking-payment-token": token },
            signal: controller.signal,
          },
        );
        const body = (await response.json()) as {
          booking?: BookingConfirmation;
          error?: { message?: string };
        };
        if (!response.ok || !body.booking)
          throw new Error("Booking status could not be loaded.");
        setBooking(body.booking);
        setStatusLoading(false);
        if (
          body.booking.payment_status === "pending" &&
          attempt < 15 &&
          !controller.signal.aborted
        ) {
          timeout = window.setTimeout(() => void loadStatus(attempt + 1), 2_000);
        }
      } catch (cause: unknown) {
        if (!controller.signal.aborted) {
          setError("Booking status could not be loaded.");
          setStatusLoading(false);
        }
      }
    };
    void loadStatus();
    return () => {
      controller.abort();
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [bookingId, retryCount]);

  return (
    <section className="booking-page booking-confirmation container-x min-h-[70vh] py-24 md:py-28">
      <p className="eyebrow text-primary">{t("DC Cabs · Booking update")}</p>
      {booking ? (
        <div className="booking-confirmation__content booking-panel mt-8 max-w-4xl">
          <h1 className="font-display text-5xl font-bold uppercase">
            {booking.payment_status === "paid"
              ? t("Journey confirmed")
              : booking.payment_status === "failed"
                ? t("Payment unsuccessful")
                : t("Payment status")}
          </h1>
          <p className="mt-4 text-muted-foreground">
              {t("Booking")} {booking.booking_reference} · {t(booking.status.replaceAll("_", " "))}
          </p>
          <div className="booking-confirmation__details mt-10 grid gap-4 border-t border-border py-8 sm:grid-cols-2">
            <p>
              <span className="text-muted-foreground">{t("Payment")}</span>
              <br />
              {t(booking.payment_status.replaceAll("_", " "))}
            </p>
            <p>
              <span className="text-muted-foreground">{t("Total")}</span>
              <br />
              {new Intl.NumberFormat(locale, { style: "currency", currency: booking.currency_code }).format(Number(booking.total_amount))}
            </p>
            <p>
              <span className="text-muted-foreground">{t("Pickup")}</span>
              <br />
              {new Date(booking.pickup_at).toLocaleString(locale)}
            </p>
            <p>
              <span className="text-muted-foreground">{t("Route")}</span>
              <br />
              {booking.origin_address ?? booking.origin_city?.name ?? t("Origin")} →{" "}
              {booking.destination_address ?? booking.destination_city?.name ?? t("Destination")}
            </p>
            {booking.route_distance_km !== null && booking.route_distance_km !== undefined ? (
              <p>
                <span className="text-muted-foreground">{t("Driving route estimate")}</span>
                <br />
                {Number(booking.route_distance_km).toFixed(1)} {t("km")}
                {booking.route_estimated_duration_hours !== null &&
                booking.route_estimated_duration_hours !== undefined
                  ? ` · ${t("about")} ${Math.round(Number(booking.route_estimated_duration_hours) * 60)} ${t("min")}`
                  : ""}
              </p>
            ) : null}
            <p>
              <span className="text-muted-foreground">{t("Vehicle")}</span>
              <br />
              {booking.vehicle_category?.name
                ? t(booking.vehicle_category.name)
                : packageLabel(booking.package_tier, t)}
            </p>
            <p>
              <span className="text-muted-foreground">{t("Guest")}</span>
              <br />
              {booking.customer?.full_name ?? t("Guest")} · {booking.passenger_count} {t("passengers")}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {booking.payment_status === "pending"
              ? t("The payment provider is still updating this booking. This page checks automatically; you can also check again below.")
              : booking.payment_status === "failed"
                ? t("This booking has not been confirmed as paid. Contact DC Cabs for help before making another payment attempt.")
                : t("Your payment has been recorded by the DC Cabs booking service.")}
          </p>
          {booking.payment_status === "pending" || booking.payment_status === "failed" ? (
            <button
              type="button"
              onClick={() => {
                setBooking(null);
                setStatusLoading(true);
                setRetryCount((count) => count + 1);
              }}
              className="mt-5 border border-border px-5 py-3 text-xs font-semibold uppercase tracking-[0.2em]"
            >
              {t("Check payment status again")}
            </button>
          ) : null}
          <Link
            to="/contact"
            className="mt-6 inline-block border border-border px-5 py-3 text-xs font-semibold uppercase tracking-[0.2em]"
          >
            {t("Contact support")}
          </Link>
        </div>
      ) : (
        <div className="booking-confirmation__loading booking-panel mt-8 max-w-2xl">
          {error ? (
            <p role="alert" className="text-muted-foreground">{t(error)}</p>
          ) : statusLoading ? (
            <ThemedSpinner label={t("Loading the latest booking status…")} size="md" />
          ) : null}
          {error ? (
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="mt-5 border border-border px-5 py-3 text-xs font-semibold uppercase tracking-[0.2em]"
            >
              {t("Retry status lookup")}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}

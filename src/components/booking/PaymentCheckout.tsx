import { useEffect, useState } from "react";
import { BusinessGstInformation } from "@/components/site/BusinessGstInformation";
import { ThemedSpinner } from "@/components/site/ThemedSpinner";
import { useSiteLanguage } from "@/lib/site-language";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, callback: (response: unknown) => void) => void;
    };
  }
}

type BookingPayment = {
  id: string;
  bookingReference: string;
  currency: string;
  subtotal?: number;
  tax?: number;
  total: number;
  paymentAccessToken: string;
  customer?: { fullName?: string; email?: string; phone?: string };
};

type GatewayOrder = {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  bookingReference: string;
};
type CheckoutResponse = {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
};

let checkoutScriptPromise: Promise<void> | null = null;

async function ensureCheckoutScript(): Promise<void> {
  if (window.Razorpay) return;
  if (!checkoutScriptPromise) {
    checkoutScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
      );
      const script = existing ?? document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Checkout could not be loaded."));
      if (!existing) document.head.append(script);
    }).catch((error: unknown) => {
      checkoutScriptPromise = null;
      throw error;
    });
  }
  await checkoutScriptPromise;
}

export function PaymentCheckout({ booking }: { booking: BookingPayment }) {
  const { t } = useSiteLanguage();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [statusCheckAvailable, setStatusCheckAvailable] = useState(false);
  const statusHref = `/booking-confirmation?booking_id=${encodeURIComponent(booking.id)}`;

  useEffect(() => {
    // Prepare the hosted checkout while the customer reviews this payment step.
    // No payment order is created until they press the secure payment button.
    void ensureCheckoutScript().catch(() => undefined);
  }, []);

  async function startCheckout() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setStatusCheckAvailable(false);
    try {
      sessionStorage.setItem(`dc-payment:${booking.id}`, booking.paymentAccessToken);
      const response = await fetch("/api/v1/payments/create-order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookingId: booking.id,
          paymentAccessToken: booking.paymentAccessToken,
        }),
      });
      const result = (await response.json()) as GatewayOrder | { error?: { message?: string } };
      if (!response.ok || !("orderId" in result)) {
        throw new Error("Payment could not be started.");
      }
      await ensureCheckoutScript();
      if (!window.Razorpay) throw new Error("Checkout could not be loaded.");
      const gateway = new window.Razorpay({
        key: result.keyId,
        order_id: result.orderId,
        amount: result.amount,
        currency: result.currency,
        name: "DC Cabs",
        description: `Booking ${result.bookingReference}`,
        prefill: {
          name: booking.customer?.fullName,
          email: booking.customer?.email,
          contact: booking.customer?.phone,
        },
        theme: { color: "#c8102e" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (checkout: CheckoutResponse) => {
          try {
            const verified = await fetch("/api/v1/payments/verify", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                bookingId: booking.id,
                paymentAccessToken: booking.paymentAccessToken,
                orderId: checkout.razorpay_order_id,
                paymentId: checkout.razorpay_payment_id,
                signature: checkout.razorpay_signature,
              }),
            });
            if (verified.ok) {
              window.location.assign(statusHref);
              return;
            }
            setMessage(
              "Payment verification has not completed. Check the secure booking status before trying payment again.",
            );
            setStatusCheckAvailable(true);
          } catch {
            setMessage(
              "We could not reach the verification service. Check the secure booking status before trying payment again.",
            );
            setStatusCheckAvailable(true);
          } finally {
            setBusy(false);
          }
        },
      });
      gateway.on("payment.failed", () => {
        setMessage("Payment did not complete. You can try again while this booking remains valid.");
        setBusy(false);
      });
      gateway.open();
    } catch (error) {
      setMessage("Payment could not be started.");
      setBusy(false);
    }
  }

  return (
    <div className="booking-payment-card border border-border bg-charcoal p-6">
      <p className="eyebrow text-primary">{t("Secure payment")}</p>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t("Total payable")}
      </p>
      <p className="mt-1 font-display text-3xl font-bold">
        {booking.currency} {booking.total.toFixed(2)}
      </p>
      {booking.subtotal !== undefined && booking.tax !== undefined ? (
        <dl className="mt-4 space-y-2 border-t border-border/70 pt-4 text-sm">
          <div className="flex justify-between gap-4 text-muted-foreground">
            <dt>{t("Fare subtotal")}</dt>
            <dd>
              {booking.currency} {booking.subtotal.toFixed(2)}
            </dd>
          </div>
          <div className="flex justify-between gap-4 text-muted-foreground">
            <dt>{t("GST")}</dt>
            <dd>
              {booking.currency} {booking.tax.toFixed(2)}
            </dd>
          </div>
        </dl>
      ) : null}
      <p className="mt-2 text-sm text-muted-foreground">
        {t("Booking")} {booking.bookingReference}
      </p>
      <BusinessGstInformation compact />
      <button
        type="button"
        onClick={() => void startCheckout()}
        disabled={busy}
        className="mt-6 w-full bg-primary px-5 py-4 text-xs font-bold uppercase tracking-[0.2em] text-primary-foreground disabled:opacity-50"
      >
        {busy ? (
          <ThemedSpinner label={t("Opening secure checkout…")} tone="inverse" />
        ) : (
          t("Pay securely")
        )}
      </button>
      {message ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {t(message)}
        </p>
      ) : null}
      {statusCheckAvailable ? (
        <a
          href={statusHref}
          className="mt-4 inline-block text-xs font-semibold uppercase tracking-wider text-primary underline"
        >
          {t("Check secure booking status")}
        </a>
      ) : null}
    </div>
  );
}

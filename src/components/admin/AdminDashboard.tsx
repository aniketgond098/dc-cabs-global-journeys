import { useEffect, useMemo, useState, type ButtonHTMLAttributes, type FormEvent } from "react";
import {
  ArrowDownToLine,
  BadgeIndianRupee,
  CarFront,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LoaderCircle,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getAdminAuthClient } from "@/lib/admin-auth-client";
import { cn } from "@/lib/utils";

type AdminIdentity = { id: string; email: string | null; role: "admin" };
type BookingRow = {
  id: string;
  booking_reference: string;
  quote_id: string;
  created_at: string;
  updated_at: string;
  trip_type: string;
  package_tier: string;
  pickup_at: string;
  passenger_count: number;
  trip_days: number;
  origin_address: string | null;
  destination_address: string | null;
  originCity: string | null;
  destinationCity: string | null;
  originLocation: { name: string; address: string | null } | null;
  destinationLocation: { name: string; address: string | null } | null;
  route_distance_km: number | null;
  route_estimated_duration_hours: number | null;
  route_metric_source: string | null;
  confirmed_at: string | null;
  driver_assigned_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  payment_pending_expires_at: string;
  currency_code: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  pricing_snapshot: unknown;
  status: string;
  payment_status: string;
  special_instructions: string | null;
  assigned_vehicle_id: string | null;
  customer: { full_name: string; email: string; phone: string; company_name: string | null } | null;
  vehicleCategory: { name: string; code: string; models: string[] } | null;
  payment: {
    status: string;
    amount_due: number;
    amount_paid: number;
    amount_refunded: number;
  } | null;
};

type CatalogCity = { id: string; name: string; timezone: string; is_active: boolean };
type CategoryRecord = {
  id: string;
  code: string;
  name: string;
  passenger_capacity: number;
  luggage_capacity: number | null;
  models: string[];
  pricing_type: "fixed" | "price_on_request" | "unclassified";
  display_order: number;
  is_active: boolean;
};
type CityAvailability = { city_id: string; vehicle_category_id: string; is_available: boolean };
type CatalogPayload = {
  categories: CategoryRecord[];
  cities: CatalogCity[];
  availability: CityAvailability[];
};
type CategoryDraft = {
  id?: string;
  code: string;
  name: string;
  passengerCapacity: string;
  luggageCapacity: string;
  models: string;
  pricingType: CategoryRecord["pricing_type"];
  displayOrder: string;
  isActive: boolean;
  cityAvailability: Record<string, boolean>;
};

type AdminApiError = { error?: { code?: string; message?: string } };

const emptyDraft = (): CategoryDraft => ({
  code: "",
  name: "",
  passengerCapacity: "",
  luggageCapacity: "",
  models: "",
  pricingType: "unclassified",
  displayOrder: "0",
  isActive: true,
  cityAvailability: {},
});

function readError(payload: AdminApiError, fallback: string): string {
  return typeof payload.error?.message === "string" ? payload.error.message : fallback;
}

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function displayDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function packageLabel(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function routeLabel(booking: BookingRow): string {
  const from =
    booking.origin_address ||
    booking.originLocation?.address ||
    booking.originLocation?.name ||
    booking.originCity ||
    "Pickup not recorded";
  const to =
    booking.destination_address ||
    booking.destinationLocation?.address ||
    booking.destinationLocation?.name ||
    booking.destinationCity ||
    "Destination not recorded";
  return `${from} → ${to}`;
}

async function apiRequest<T>(
  client: SupabaseClient,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session?.access_token) throw new Error("Admin session expired. Sign in again.");
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      authorization: `Bearer ${session.access_token}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const payload = (await response.json().catch(() => ({}))) as T & AdminApiError;
  if (!response.ok)
    throw new Error(readError(payload, "The admin request could not be completed."));
  return payload;
}

function Button({ children, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex min-h-10 items-center justify-center gap-2 border border-border px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] transition hover:border-primary/50 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      {children}
    </button>
  );
}

function StatusPill({ value }: { value: string }) {
  const good = ["paid", "confirmed", "completed", "driver_assigned"].includes(value);
  const warning = ["payment_pending", "pending", "in_progress"].includes(value);
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide",
        good
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          : warning
            ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
            : "border-border bg-background text-muted-foreground",
      )}
    >
      {packageLabel(value)}
    </span>
  );
}

export function AdminDashboard() {
  const [phase, setPhase] = useState<"checking" | "signed_out" | "authorized">("checking");
  const [identity, setIdentity] = useState<AdminIdentity | null>(null);
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [tab, setTab] = useState<"bookings" | "categories">("bookings");
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [bookingTotal, setBookingTotal] = useState(0);
  const [bookingPage, setBookingPage] = useState(1);
  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingStatus, setBookingStatus] = useState("");
  const [bookingTripType, setBookingTripType] = useState("");
  const [bookingsBusy, setBookingsBusy] = useState(false);
  const [catalog, setCatalog] = useState<CatalogPayload | null>(null);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryMessage, setCategoryMessage] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const canUseAdmin = phase === "authorized" && Boolean(identity && client);

  async function verifyExistingSession(authClient: SupabaseClient) {
    const {
      data: { session },
    } = await authClient.auth.getSession();
    if (!session?.access_token) {
      setPhase("signed_out");
      return;
    }
    const response = await fetch("/api/v1/admin/session", {
      headers: { authorization: `Bearer ${session.access_token}` },
      cache: "no-store",
      credentials: "same-origin",
    });
    const payload = (await response.json().catch(() => ({}))) as {
      user?: AdminIdentity;
      error?: { message?: string };
    };
    if (!response.ok || !payload.user) {
      await authClient.auth.signOut();
      setLoginError(
        response.status === 403
          ? "This account does not have admin access."
          : (payload.error?.message ?? "Admin sign-in could not be verified."),
      );
      setPhase("signed_out");
      return;
    }
    setIdentity(payload.user);
    setClient(authClient);
    setPhase("authorized");
  }

  useEffect(() => {
    let active = true;
    try {
      const authClient = getAdminAuthClient();
      authClient.auth
        .getSession()
        .then(async ({ data: { session } }) => {
          if (!active) return;
          if (!session?.access_token) {
            setClient(authClient);
            setPhase("signed_out");
            return;
          }
          await verifyExistingSession(authClient);
        })
        .catch(() => {
          if (active) {
            setSetupError(
              "Could not connect to the sign-in service. Check the Supabase public URL and publishable key configuration.",
            );
            setPhase("signed_out");
          }
        });
    } catch (error) {
      setSetupError(
        error instanceof Error
          ? error.message
          : "Admin sign-in is not configured for this deployment.",
      );
      setPhase("signed_out");
    }
    return () => {
      active = false;
    };
    // Only the initial browser auth state is restored here.
  }, []);

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const authClient = client ?? getAdminAuthClient();
      const { error } = await authClient.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error("Email or password was not accepted.");
      await verifyExistingSession(authClient);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Admin sign-in failed.");
      setPhase("signed_out");
    } finally {
      setLoginBusy(false);
      setPassword("");
    }
  }

  async function signOut() {
    try {
      await client?.auth.signOut();
    } catch {
      /* Local session is cleared below. */
    }
    setIdentity(null);
    setPhase("signed_out");
    setBookings([]);
    setCatalog(null);
    setDraft(null);
  }

  async function loadBookings() {
    if (!client) return;
    setBookingsBusy(true);
    setPageError(null);
    try {
      const query = new URLSearchParams({ page: String(bookingPage), page_size: "25" });
      if (bookingStatus) query.set("status", bookingStatus);
      if (bookingTripType) query.set("trip_type", bookingTripType);
      if (bookingSearch.trim()) query.set("search", bookingSearch.trim());
      const payload = await apiRequest<{ data: BookingRow[]; total: number }>(
        client,
        `/api/v1/admin/bookings?${query}`,
      );
      setBookings(payload.data);
      setBookingTotal(payload.total);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Bookings could not be loaded.");
    } finally {
      setBookingsBusy(false);
    }
  }

  async function loadCatalog() {
    if (!client) return;
    setCatalogBusy(true);
    setCatalogError(null);
    try {
      setCatalog(await apiRequest<CatalogPayload>(client, "/api/v1/admin/vehicle-categories"));
    } catch (error) {
      setCatalogError(
        error instanceof Error ? error.message : "The vehicle catalog could not be loaded.",
      );
    } finally {
      setCatalogBusy(false);
    }
  }

  useEffect(() => {
    if (!canUseAdmin) return;
    if (tab === "bookings") void loadBookings();
    else void loadCatalog();
    // Load only when switching dashboard section or booking filters/page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseAdmin, tab, bookingPage, bookingStatus, bookingTripType, bookingSearch]);

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !draft) return;
    setSavingCategory(true);
    setCategoryMessage(null);
    setCatalogError(null);
    const payloadCategory = {
      code: draft.code.trim(),
      name: draft.name.trim(),
      passengerCapacity: Number(draft.passengerCapacity),
      luggageCapacity: draft.luggageCapacity.trim() === "" ? null : Number(draft.luggageCapacity),
      models: draft.models
        .split(/[\n,]/)
        .map((model) => model.trim())
        .filter(Boolean),
      pricingType: draft.pricingType,
      displayOrder: Number(draft.displayOrder),
      isActive: draft.isActive,
      cityAvailability: (catalog?.cities ?? []).map((city) => ({
        cityId: city.id,
        isAvailable: Boolean(draft.cityAvailability[city.id]),
      })),
    };
    try {
      await apiRequest(client, "/api/v1/admin/vehicle-categories", {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify(
          draft.id
            ? { action: "update", id: draft.id, category: payloadCategory }
            : { action: "create", category: payloadCategory },
        ),
      });
      setDraft(null);
      setCategoryMessage("Vehicle category saved.");
      await loadCatalog();
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : "The category could not be saved.");
    } finally {
      setSavingCategory(false);
    }
  }

  function editCategory(category: CategoryRecord) {
    const active = new Set(
      (catalog?.availability ?? [])
        .filter((entry) => entry.vehicle_category_id === category.id && entry.is_available)
        .map((entry) => entry.city_id),
    );
    setDraft({
      id: category.id,
      code: category.code,
      name: category.name,
      passengerCapacity: String(category.passenger_capacity),
      luggageCapacity: category.luggage_capacity === null ? "" : String(category.luggage_capacity),
      models: category.models.join("\n"),
      pricingType: category.pricing_type,
      displayOrder: String(category.display_order),
      isActive: category.is_active,
      cityAvailability: Object.fromEntries(
        (catalog?.cities ?? []).map((city) => [city.id, active.has(city.id)]),
      ),
    });
  }

  async function deactivateCategory(category: CategoryRecord) {
    if (
      !client ||
      !window.confirm(
        `Deactivate ${category.name}? Existing bookings and price history will be retained.`,
      )
    )
      return;
    setCatalogError(null);
    try {
      await apiRequest(client, "/api/v1/admin/vehicle-categories", {
        method: "DELETE",
        body: JSON.stringify({ action: "deactivate", id: category.id }),
      });
      setCategoryMessage(`${category.name} was deactivated. Historical bookings were retained.`);
      if (draft?.id === category.id) setDraft(null);
      await loadCatalog();
    } catch (error) {
      setCatalogError(
        error instanceof Error ? error.message : "The category could not be deactivated.",
      );
    }
  }

  const pages = useMemo(() => Math.max(1, Math.ceil(bookingTotal / 25)), [bookingTotal]);

  if (phase === "checking") {
    return (
      <div className="container-x flex min-h-[70vh] items-center justify-center">
        <p className="flex items-center gap-3 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin text-primary" />
          Checking admin access
        </p>
      </div>
    );
  }

  if (!canUseAdmin) {
    return (
      <section className="container-x grid min-h-[75vh] items-center py-28">
        <div className="mx-auto grid w-full max-w-4xl overflow-hidden border border-border bg-charcoal md:grid-cols-[1.1fr_0.9fr]">
          <div className="p-7 sm:p-10 md:p-12">
            <p className="eyebrow flex items-center gap-3">
              <span className="h-px w-8 bg-primary" />
              Restricted area
            </p>
            <h1 className="font-display mt-5 text-4xl font-bold uppercase sm:text-5xl">
              Admin access
            </h1>
            <p className="mt-4 max-w-md text-sm leading-6 text-muted-foreground">
              Sign in with an administrator account issued for DC Cabs. Access is checked against
              the server-managed admin list.
            </p>
            <form className="mt-8 space-y-4" onSubmit={submitLogin}>
              <label className="block text-xs font-medium text-muted-foreground">
                Email
                <input
                  autoComplete="username"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-2 h-12 w-full border border-border bg-background px-4 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
              <label className="block text-xs font-medium text-muted-foreground">
                Password
                <input
                  autoComplete="current-password"
                  type="password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-2 h-12 w-full border border-border bg-background px-4 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
              {(setupError || loginError) && (
                <p
                  role="alert"
                  className="border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  {setupError ?? loginError}
                </p>
              )}
              <button
                disabled={loginBusy || Boolean(setupError)}
                className="flex min-h-12 w-full items-center justify-center gap-2 bg-primary px-5 text-xs font-bold uppercase tracking-[0.15em] text-primary-foreground disabled:opacity-50"
              >
                {loginBusy ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <ShieldCheck className="size-4" />
                )}
                {loginBusy ? "Verifying access" : "Sign in securely"}
              </button>
            </form>
            <p className="mt-5 text-xs leading-5 text-muted-foreground">
              An active administrator profile is required. Creating a Supabase login alone does not
              grant admin access.
            </p>
          </div>
          <div className="hidden border-l border-border bg-background/60 p-10 md:block">
            <div className="flex size-12 items-center justify-center border border-primary/30 bg-primary/10 text-primary">
              <ShieldCheck className="size-5" />
            </div>
            <h2 className="mt-6 font-display text-xl font-bold uppercase">Protected by role</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Every admin data request validates the Supabase user token and active admin profile on
              the server. Browser route access alone never grants permission.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="container-x min-h-screen pb-20 pt-28 sm:pt-32">
      <header className="mb-8 flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow flex items-center gap-3">
            <span className="h-px w-8 bg-primary" />
            Operations console
          </p>
          <h1 className="font-display mt-3 text-3xl font-bold uppercase sm:text-4xl">
            DC Cabs admin
          </h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
            <UserRound className="size-4" />
            {identity?.email}
          </p>
        </div>
        <Button onClick={() => void signOut()}>
          <LogOut className="size-4" />
          Sign out
        </Button>
      </header>

      <p className="mb-7 border-l-2 border-primary bg-charcoal px-4 py-3 text-xs leading-5 text-muted-foreground">
        This panel currently covers booking review and vehicle-category catalog management.
        Marketing page copy, translations and images remain source-controlled; pricing and payment
        status are not editable here.
      </p>

      <div className="mb-7 flex flex-wrap gap-2" role="tablist" aria-label="Admin sections">
        <button
          role="tab"
          aria-selected={tab === "bookings"}
          onClick={() => setTab("bookings")}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 border px-4 text-xs font-semibold uppercase tracking-wider transition",
            tab === "bookings"
              ? "border-primary bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          <ClipboardList className="size-4" />
          Bookings
        </button>
        <button
          role="tab"
          aria-selected={tab === "categories"}
          onClick={() => setTab("categories")}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 border px-4 text-xs font-semibold uppercase tracking-wider transition",
            tab === "categories"
              ? "border-primary bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          <CarFront className="size-4" />
          Vehicle categories
        </button>
      </div>

      {pageError && (
        <p
          role="alert"
          className="mb-5 border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {pageError}
        </p>
      )}
      {categoryMessage && (
        <p
          role="status"
          className="mb-5 border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
        >
          {categoryMessage}
        </p>
      )}

      {tab === "bookings" ? (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-4 border border-border bg-charcoal p-4 sm:flex-row sm:items-end">
            <div>
              <p className="eyebrow">Booking records</p>
              <p className="mt-2 text-sm text-muted-foreground">
                {bookingTotal.toLocaleString()} records · newest first · payment data is limited to
                status and amounts
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filter by booking status"
                value={bookingStatus}
                onChange={(event) => {
                  setBookingPage(1);
                  setBookingStatus(event.target.value);
                }}
                className="h-10 min-w-40 border border-border bg-background px-3 text-xs text-foreground"
              >
                <option value="">All statuses</option>
                {[
                  "payment_pending",
                  "confirmed",
                  "driver_assigned",
                  "in_progress",
                  "completed",
                  "cancelled",
                  "abandoned_unpaid",
                  "refund_processed",
                ].map((value) => (
                  <option key={value} value={value}>
                    {packageLabel(value)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by trip type"
                value={bookingTripType}
                onChange={(event) => {
                  setBookingPage(1);
                  setBookingTripType(event.target.value);
                }}
                className="h-10 min-w-40 border border-border bg-background px-3 text-xs text-foreground"
              >
                <option value="">All trip types</option>
                {["local", "airport_transfer", "outstation", "point_to_point", "tour"].map(
                  (value) => (
                    <option key={value} value={value}>
                      {packageLabel(value)}
                    </option>
                  ),
                )}
              </select>
              <input
                aria-label="Search booking reference"
                placeholder="Booking reference"
                value={bookingSearch}
                onChange={(event) => {
                  setBookingPage(1);
                  setBookingSearch(event.target.value);
                }}
                className="h-10 min-w-40 border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground"
              />
              <Button onClick={() => void loadBookings()} disabled={bookingsBusy}>
                <RefreshCw className={cn("size-4", bookingsBusy && "animate-spin")} />
                Refresh
              </Button>
            </div>
          </div>
          {bookingsBusy ? (
            <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin text-primary" />
              Loading booking records
            </div>
          ) : bookings.length === 0 ? (
            <div className="border border-border bg-charcoal px-5 py-12 text-center text-sm text-muted-foreground">
              No bookings match these filters.
            </div>
          ) : (
            <div className="space-y-3">
              {bookings.map((booking) => (
                <details key={booking.id} className="group border border-border bg-charcoal">
                  <summary className="grid cursor-pointer list-none gap-3 p-4 transition hover:bg-background/40 sm:grid-cols-[1.2fr_1.8fr_1fr_auto] sm:items-center sm:p-5">
                    <div>
                      <p className="font-semibold text-foreground">{booking.booking_reference}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {displayDate(booking.created_at as string)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm">
                        {booking.customer?.full_name ?? "Customer unavailable"}
                      </p>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {routeLabel(booking)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <StatusPill value={booking.status} />
                      <StatusPill value={booking.payment_status} />
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:block sm:text-right">
                      <p className="font-semibold">
                        {formatMoney(Number(booking.total_amount), booking.currency_code)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {booking.vehicleCategory?.name ?? "Vehicle category"}
                      </p>
                    </div>
                  </summary>
                  <div className="grid gap-6 border-t border-border p-4 text-sm sm:grid-cols-2 sm:p-5">
                    <div className="space-y-3">
                      <h3 className="font-semibold uppercase tracking-wide">Guest & journey</h3>
                      <p className="break-all text-xs">
                        <span className="text-muted-foreground">Booking ID / Quote ID: </span>
                        {booking.id} / {booking.quote_id}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Email: </span>
                        {booking.customer?.email ?? "—"}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Phone: </span>
                        {booking.customer?.phone ?? "—"}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Company: </span>
                        {booking.customer?.company_name ?? "—"}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Route: </span>
                        {routeLabel(booking)}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Pickup: </span>
                        {displayDate(booking.pickup_at)}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Trip: </span>
                        {packageLabel(booking.trip_type)} · {packageLabel(booking.package_tier)} ·{" "}
                        {booking.passenger_count} passengers · {booking.trip_days} day(s)
                      </p>
                      <p>
                        <span className="text-muted-foreground">Created / payment expiry: </span>
                        {displayDate(booking.created_at)} ·{" "}
                        {displayDate(booking.payment_pending_expires_at)}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Last updated: </span>
                        {displayDate(booking.updated_at)}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Vehicle: </span>
                        {booking.vehicleCategory?.name ?? "—"}
                        {booking.vehicleCategory?.models?.length
                          ? ` · ${booking.vehicleCategory.models.join(", ")}`
                          : ""}
                      </p>
                      {booking.special_instructions && (
                        <p>
                          <span className="text-muted-foreground">Instructions: </span>
                          {booking.special_instructions}
                        </p>
                      )}
                      {booking.cancellation_reason && (
                        <p>
                          <span className="text-muted-foreground">Cancellation reason: </span>
                          {booking.cancellation_reason}
                        </p>
                      )}
                    </div>
                    <div className="space-y-3">
                      <h3 className="font-semibold uppercase tracking-wide">
                        Fare & payment status
                      </h3>
                      <p>
                        <span className="text-muted-foreground">Base subtotal: </span>
                        {formatMoney(Number(booking.subtotal), booking.currency_code)}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Tax recorded: </span>
                        {formatMoney(Number(booking.tax_amount), booking.currency_code)}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Total: </span>
                        {formatMoney(Number(booking.total_amount), booking.currency_code)}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Payment: </span>
                        {booking.payment?.status ?? booking.payment_status}; due{" "}
                        {booking.payment
                          ? formatMoney(Number(booking.payment.amount_due), booking.currency_code)
                          : "—"}
                        , paid{" "}
                        {booking.payment
                          ? formatMoney(Number(booking.payment.amount_paid), booking.currency_code)
                          : "—"}
                        {booking.payment
                          ? ` · refunded ${formatMoney(Number(booking.payment.amount_refunded), booking.currency_code)}`
                          : ""}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Route distance/ETA: </span>
                        {booking.route_distance_km == null
                          ? "—"
                          : `${Number(booking.route_distance_km).toFixed(1)} km`}
                        {booking.route_estimated_duration_hours == null
                          ? ""
                          : ` · ${Math.round(Number(booking.route_estimated_duration_hours) * 60)} min estimated`}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Route metric source: </span>
                        {booking.route_metric_source ?? "Not recorded"}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Lifecycle timestamps: </span>
                        {[
                          booking.confirmed_at && `confirmed ${displayDate(booking.confirmed_at)}`,
                          booking.driver_assigned_at &&
                            `driver assigned ${displayDate(booking.driver_assigned_at)}`,
                          booking.started_at && `started ${displayDate(booking.started_at)}`,
                          booking.completed_at && `completed ${displayDate(booking.completed_at)}`,
                          booking.cancelled_at && `cancelled ${displayDate(booking.cancelled_at)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "None"}
                      </p>
                      {booking.assigned_vehicle_id && (
                        <p>
                          <span className="text-muted-foreground">Assigned vehicle record: </span>
                          {booking.assigned_vehicle_id}
                        </p>
                      )}
                      <details className="border-t border-border pt-3">
                        <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          <ArrowDownToLine className="size-3.5" />
                          Pricing snapshot
                        </summary>
                        <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-background p-3 text-[11px] text-muted-foreground">
                          {JSON.stringify(booking.pricing_snapshot, null, 2)}
                        </pre>
                      </details>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button
              disabled={bookingPage <= 1 || bookingsBusy}
              onClick={() => setBookingPage((page) => Math.max(1, page - 1))}
            >
              <ChevronLeft className="size-4" />
              Previous
            </Button>
            <span className="min-w-24 text-center text-xs text-muted-foreground">
              Page {bookingPage} of {pages}
            </span>
            <Button
              disabled={bookingPage >= pages || bookingsBusy}
              onClick={() => setBookingPage((page) => Math.min(pages, page + 1))}
            >
              Next
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <p className="border-l-2 border-primary pl-3 text-xs leading-5 text-muted-foreground">
            Booking status and payment status are read-only here. Existing booking and payment
            workflows remain authoritative.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-4 border border-border bg-charcoal p-4 sm:flex-row sm:items-center">
            <div>
              <p className="eyebrow">Catalog control</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Edit category identity, models, passenger/luggage capacities, pricing classification
                and city availability.
              </p>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => void loadCatalog()} disabled={catalogBusy}>
                <RefreshCw className={cn("size-4", catalogBusy && "animate-spin")} />
                Refresh
              </Button>
              <Button
                onClick={() => {
                  setCategoryMessage(null);
                  setCatalogError(null);
                  setDraft({
                    ...emptyDraft(),
                    cityAvailability: Object.fromEntries(
                      (catalog?.cities ?? []).map((city) => [city.id, false]),
                    ),
                  });
                }}
              >
                <Plus className="size-4" />
                Add category
              </Button>
            </div>
          </div>
          {catalogError && (
            <p
              role="alert"
              className="border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
            >
              {catalogError}
            </p>
          )}
          {catalogBusy && !catalog ? (
            <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin text-primary" />
              Loading catalog
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-3">
                {(catalog?.categories ?? []).map((category) => (
                  <article
                    key={category.id}
                    className="border border-border bg-charcoal p-4 sm:p-5"
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-lg font-bold uppercase">
                            {category.name}
                          </h2>
                          <StatusPill value={category.is_active ? "active" : "inactive"} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {category.code} · {category.passenger_capacity} passengers
                          {category.luggage_capacity === null
                            ? ""
                            : ` · ${category.luggage_capacity} luggage`}
                        </p>
                        <p className="mt-2 text-sm">
                          {category.models.length ? (
                            category.models.join(" · ")
                          ) : (
                            <span className="text-muted-foreground">No models listed</span>
                          )}
                        </p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Pricing type: {packageLabel(category.pricing_type)} · display order{" "}
                          {category.display_order}
                        </p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Available in:{" "}
                          {(catalog?.availability ?? [])
                            .filter(
                              (entry) =>
                                entry.vehicle_category_id === category.id && entry.is_available,
                            )
                            .map(
                              (entry) =>
                                catalog?.cities.find((city) => city.id === entry.city_id)?.name,
                            )
                            .filter(Boolean)
                            .join(", ") || "No cities"}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button onClick={() => editCategory(category)}>
                          <Pencil className="size-3.5" />
                          Edit
                        </Button>
                        {category.is_active && (
                          <Button
                            className="hover:border-destructive/50 hover:text-destructive"
                            onClick={() => void deactivateCategory(category)}
                          >
                            Deactivate
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
                {!catalog?.categories.length && !catalogBusy && (
                  <p className="border border-border bg-charcoal p-10 text-center text-sm text-muted-foreground">
                    No vehicle categories found.
                  </p>
                )}
              </div>

              <Dialog
                open={Boolean(draft)}
                onOpenChange={(open) => {
                  if (!open && !savingCategory) setDraft(null);
                }}
              >
                <DialogContent className="!left-1/2 !top-2 flex h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-none translate-y-0 flex-col gap-0 overflow-hidden border-border bg-charcoal p-0 sm:!top-1/2 sm:h-auto sm:max-h-[calc(100dvh-3rem)] sm:max-w-3xl sm:translate-y-[-50%]">
                  {draft && (
                    <form onSubmit={saveCategory} className="flex min-h-0 flex-1 flex-col">
                      <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-14 text-left sm:px-6 sm:py-5 sm:pr-14">
                        <p className="eyebrow">{draft.id ? "Edit record" : "New record"}</p>
                        <DialogTitle className="font-display mt-2 text-xl font-bold uppercase text-foreground">
                          {draft.id ? "Vehicle category" : "Add category"}
                        </DialogTitle>
                        <DialogDescription>
                          Update the catalogue details and availability for this category.
                        </DialogDescription>
                      </DialogHeader>

                      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <label className="text-xs text-muted-foreground">
                            Code
                            <input
                              required
                              value={draft.code}
                              onChange={(event) =>
                                setDraft({ ...draft, code: event.target.value.toUpperCase() })
                              }
                              className="mt-2 h-10 w-full border border-border bg-background px-3 text-sm text-foreground"
                            />
                          </label>
                          <label className="text-xs text-muted-foreground">
                            Display name
                            <input
                              required
                              value={draft.name}
                              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                              className="mt-2 h-10 w-full border border-border bg-background px-3 text-sm text-foreground"
                            />
                          </label>
                          <label className="text-xs text-muted-foreground">
                            Passenger capacity
                            <input
                              required
                              type="number"
                              min="1"
                              max="100"
                              value={draft.passengerCapacity}
                              onChange={(event) =>
                                setDraft({ ...draft, passengerCapacity: event.target.value })
                              }
                              className="mt-2 h-10 w-full border border-border bg-background px-3 text-sm text-foreground"
                            />
                          </label>
                          <label className="text-xs text-muted-foreground">
                            Luggage capacity
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={draft.luggageCapacity}
                              onChange={(event) =>
                                setDraft({ ...draft, luggageCapacity: event.target.value })
                              }
                              className="mt-2 h-10 w-full border border-border bg-background px-3 text-sm text-foreground"
                            />
                          </label>
                          <label className="text-xs text-muted-foreground sm:col-span-2">
                            Models, one per line
                            <textarea
                              rows={4}
                              value={draft.models}
                              onChange={(event) =>
                                setDraft({ ...draft, models: event.target.value })
                              }
                              className="mt-2 w-full border border-border bg-background px-3 py-2 text-sm text-foreground"
                            />
                          </label>
                          <label className="text-xs text-muted-foreground">
                            Pricing classification
                            <select
                              value={draft.pricingType}
                              onChange={(event) =>
                                setDraft({
                                  ...draft,
                                  pricingType: event.target.value as CategoryRecord["pricing_type"],
                                })
                              }
                              className="mt-2 h-10 w-full border border-border bg-background px-3 text-sm text-foreground"
                            >
                              <option value="unclassified">Unclassified</option>
                              <option value="fixed">Fixed price</option>
                              <option value="price_on_request">Price on request</option>
                            </select>
                          </label>
                          <label className="text-xs text-muted-foreground">
                            Display order
                            <input
                              required
                              type="number"
                              min="0"
                              value={draft.displayOrder}
                              onChange={(event) =>
                                setDraft({ ...draft, displayOrder: event.target.value })
                              }
                              className="mt-2 h-10 w-full border border-border bg-background px-3 text-sm text-foreground"
                            />
                          </label>
                        </div>
                        <label className="flex items-center gap-3 border border-border bg-background p-3 text-sm">
                          <input
                            type="checkbox"
                            checked={draft.isActive}
                            onChange={(event) =>
                              setDraft({ ...draft, isActive: event.target.checked })
                            }
                            className="size-4 accent-primary"
                          />
                          Active in catalog
                        </label>
                        <fieldset className="border-t border-border pt-4">
                          <legend className="text-xs font-semibold uppercase tracking-wide">
                            City availability
                          </legend>
                          <div className="mt-3 grid max-h-48 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                            {(catalog?.cities ?? []).map((city) => (
                              <label
                                key={city.id}
                                className="flex items-center gap-2 text-xs text-muted-foreground"
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(draft.cityAvailability[city.id])}
                                  onChange={(event) =>
                                    setDraft({
                                      ...draft,
                                      cityAvailability: {
                                        ...draft.cityAvailability,
                                        [city.id]: event.target.checked,
                                      },
                                    })
                                  }
                                  className="size-4 accent-primary"
                                />
                                {city.name}
                                {!city.is_active ? " · inactive city" : ""}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                        <p className="text-xs leading-5 text-muted-foreground">
                          Category changes do not create or change prices. Online quotes still
                          require an approved, active pricing rule. Deactivation preserves history.
                        </p>
                      </div>

                      <DialogFooter className="sticky bottom-0 grid shrink-0 grid-cols-2 gap-3 border-t border-border bg-charcoal p-4 sm:px-6">
                        <Button
                          type="button"
                          disabled={savingCategory}
                          onClick={() => setDraft(null)}
                        >
                          Close
                        </Button>
                        <button
                          type="submit"
                          disabled={savingCategory}
                          className="flex min-h-11 items-center justify-center gap-2 bg-primary px-4 text-xs font-bold uppercase tracking-[0.12em] text-primary-foreground disabled:opacity-50"
                        >
                          {savingCategory ? (
                            <LoaderCircle className="size-4 animate-spin" />
                          ) : (
                            <BadgeIndianRupee className="size-4" />
                          )}
                          {savingCategory ? "Saving" : "Save changes"}
                        </button>
                      </DialogFooter>
                    </form>
                  )}
                </DialogContent>
              </Dialog>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

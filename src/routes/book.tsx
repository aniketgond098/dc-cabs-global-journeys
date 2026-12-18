import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { FareCurrencyBreakdown } from "@/components/booking/FareCurrencyBreakdown";
import { BookingRouteMap, type RouteEstimate } from "@/components/booking/BookingRouteMap";
import { preloadBookingRouteMap } from "@/lib/booking-map-loader";
import { calculateTrafficAwareDuration } from "@/lib/map/routing";
import { formatKilometres } from "@/lib/formatting";
import { BookingProgress } from "@/components/booking/BookingProgress";
import { JourneyLocation, LocationSearch } from "@/components/booking/LocationSearch";
import { PaymentCheckout } from "@/components/booking/PaymentCheckout";
import { ThemedSpinner } from "@/components/site/ThemedSpinner";
import { VehicleCategoryCard } from "@/components/booking/VehicleCategoryCard";
import { CityCatalogSelect } from "@/components/booking/CityCatalogSelect";
import {
  canUseOnlineCheckout,
  hasAvailableCatalogModel,
  type Category,
} from "@/components/booking/vehicle-category";
import { canContinueJourney } from "@/lib/booking-journey";
import { useSiteLanguage } from "@/lib/site-language";
import { homeLanguages } from "@/content/home-language";
import {
  fetchBookingCatalog,
  isLocalCatalogMockEnabled,
  loadSupportedCities,
  type SupportedCity,
} from "@/lib/booking-catalog";
import {
  buildQuoteRequestPayload,
  hasUnsupportedIntermediateStops,
} from "@/lib/booking-request";
import { validateCustomerDetails } from "@/lib/booking-customer-details";
import { dateInTimeZone, pickupDateTimeToIso } from "@/lib/booking-time";
import {
  canContinueRideSelection,
  categoryFareAvailability,
  cityDisplayName,
  cityHasApprovedOnlineRateCard,
} from "@/lib/booking-selection";

type TripType = "local" | "outstation" | "airport_transfer";
type Quote = {
  quoteId: string;
  expiresAt: string;
  pricing: {
    currency?: string;
    components?: Record<string, number | string | null>;
    allowances?: Record<string, number | null>;
    inputs?: Record<string, number | string | boolean | null>;
    effectivePackageTier?: string;
    chargeScope?: string;
  };
};
type Booking = {
  id: string;
  bookingReference: string;
  currency: string;
  subtotal?: number;
  tax?: number;
  total: number;
  paymentAccessToken?: string;
  customer: { fullName: string; email: string; phone: string };
};

const packages: Record<TripType, { value: string; label: string }[]> = {
  local: [{ value: "8hr_80km", label: "Local Rental – 8 Hours / 80 KM" }],
  outstation: [{ value: "outstation", label: "Outstation" }],
  airport_transfer: [{ value: "airport_transfer", label: "Airport Transfer" }],
};

const bookingCatalogCache = new Map<string, { categories: Category[]; expiresAt: number }>();
let supportedCitiesCache: { cities: SupportedCity[]; expiresAt: number } | null = null;

function todayDate(timeZone?: string) {
  if (timeZone) return dateInTimeZone(new Date(), timeZone);
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function JourneyRow({
  label,
  value,
  onEdit,
}: {
  label: string;
  value: string;
  onEdit: () => void;
}) {
  const { t } = useSiteLanguage();
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border py-4">
      <div>
        <p className="eyebrow">{label}</p>
        <p className="mt-2 text-sm">{value}</p>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="text-xs uppercase tracking-widest text-primary hover:text-primary-tint"
      >
        {t("Edit")}
      </button>
    </div>
  );
}

export const Route = createFileRoute("/book")({
  head: () => ({
    meta: [
      { title: "Plan Your Journey | DC Cabs" },
      {
        name: "description",
        content:
          "Choose your journey, chauffeur category and travel details to receive a server-generated DC Cabs fare.",
      },
    ],
  }),
  component: BookingPage,
});

function BookingPage() {
  const { language, t } = useSiteLanguage();
  const [step, setStep] = useState(0);
  const [hasVisitedJourney, setHasVisitedJourney] = useState(false);
  const previousStepRef = useRef(step);
  const [cityId, setCityId] = useState("");
  const [cities, setCities] = useState<SupportedCity[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(true);
  const [citiesError, setCitiesError] = useState("");
  const [cityCatalogRetry, setCityCatalogRetry] = useState(0);
  const [tripType, setTripType] = useState<TripType>("local");
  const [packageTier, setPackageTier] = useState("8hr_80km");
  const [outstationDestinationCity, setOutstationDestinationCity] = useState("");
  const pickupOnlyLocalEightHour = tripType === "local" && packageTier === "8hr_80km";
  const [pickup, setPickup] = useState<JourneyLocation | null>(null);
  const [stops, setStops] = useState<JourneyLocation[]>([]);
  const [destination, setDestination] = useState<JourneyLocation | null>(null);
  const [routeEstimate, setRouteEstimate] = useState<RouteEstimate | null>(null);
  const [pickupDate, setPickupDate] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [passengers, setPassengers] = useState(2);
  const [tripDays, setTripDays] = useState(1);
  const [nightHaltCount, setNightHaltCount] = useState(0);
  const [vehicleId, setVehicleId] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoryRetry, setCategoryRetry] = useState(0);
  const [categoriesError, setCategoriesError] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [instructions, setInstructions] = useState("");
  const [airportFlightNumber, setAirportFlightNumber] = useState("");
  const [showCustomerErrors, setShowCustomerErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pricingUnavailable, setPricingUnavailable] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");

  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    const target = document.getElementById(`booking-step-${step}`);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      target.scrollIntoView?.({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [step]);

  useEffect(() => {
    const controller = new AbortController();
    const cached = supportedCitiesCache;
    if (cityCatalogRetry === 0 && cached && cached.expiresAt > Date.now()) {
      setCities(cached.cities);
      setCitiesError("");
      setCitiesLoading(false);
      return () => controller.abort();
    }
    setCitiesLoading(true);
    setCitiesError("");

    void (async () => {
      try {
        const activeCities = await loadSupportedCities((input, init) =>
          fetchBookingCatalog(input, { ...init, signal: controller.signal }),
        );
        supportedCitiesCache = {
          cities: activeCities,
          expiresAt: Date.now() + 60_000,
        };
        setCities(activeCities);
        if (!activeCities.length)
          setCitiesError("No cities are currently available for online booking.");
      } catch (cause) {
        if (!controller.signal.aborted) {
          setCitiesError("Supported cities could not be loaded.");
        }
      } finally {
        if (!controller.signal.aborted) setCitiesLoading(false);
      }
    })();
    return () => controller.abort();
  }, [cityCatalogRetry]);

  function handleSelectCity(newCityId: string) {
    if (cityId !== newCityId) {
      setCityId(newCityId);
      setCategories([]);
      setVehicleId("");
      setVehicleModel("");
      setCategoryRetry(0);
      setCategoriesError("");
      setPickup(null);
      setAirportFlightNumber("");
      setStops([]);
      setDestination(null);
      setRouteEstimate(null);
      invalidateQuote();
    }
  }

  const selectedCity = cities.find((c) => c.id === cityId);
  const pickupAt = useMemo(() => {
    if (!pickupDate || !pickupTime || !selectedCity?.timezone) return "";
    return pickupDateTimeToIso(pickupDate, pickupTime, selectedCity.timezone);
  }, [pickupDate, pickupTime, selectedCity?.timezone]);

  const trafficEstimate = useMemo(() => {
    if (!routeEstimate) return null;
    return calculateTrafficAwareDuration(
      routeEstimate.distanceKm,
      routeEstimate.durationHours,
      pickupAt || undefined,
    );
  }, [routeEstimate, pickupAt]);

  const selectedCategory = categories.find((category) => category.id === vehicleId) ?? null;
  const selectedVehicleModel = (() => {
    if (!selectedCategory) return "";
    if (selectedCategory.models?.includes(vehicleModel)) {
      return selectedCategory.model_availability?.[vehicleModel] === "unavailable"
        ? ""
        : vehicleModel;
    }
    const availableModels = (selectedCategory.models ?? []).filter(
      (model) => selectedCategory.model_availability?.[model] !== "unavailable",
    );
    return availableModels[0] ?? "";
  })();
  const selectedVehicleLabel = selectedCategory
    ? `${selectedCategory.name}${selectedVehicleModel ? ` · ${selectedVehicleModel}` : ""}`
    : "";
  const airportFlightNumberRequired =
    tripType === "airport_transfer" &&
    (pickup?.kind === "airport" ||
      /\b(?:airport|aerodrome)\b/i.test(`${pickup?.label ?? ""} ${pickup?.context ?? ""}`));
  const customerErrors = validateCustomerDetails({ name, email, phone });
  const customerDetailsValid =
    Object.keys(customerErrors).length === 0 &&
    (!airportFlightNumberRequired || airportFlightNumber.trim().length > 0);

  // Auto-clear invalid vehicle selection if passenger count changes beyond category capacity
  useEffect(() => {
    if (selectedCategory && selectedCategory.passenger_capacity < passengers) {
      setVehicleId("");
      setVehicleModel("");
      invalidateQuote();
      setMessage("The selected vehicle no longer fits your passenger count. Please choose another category.");
    }
  }, [passengers, selectedCategory]);

  useEffect(() => {
    if (
      vehicleId &&
      !categoriesLoading &&
      !categoriesError &&
      selectedCategory &&
      !hasAvailableCatalogModel(selectedCategory)
    ) {
      setVehicleId("");
      setVehicleModel("");
      invalidateQuote();
      setMessage("No approved rates for this vehicle in the selected city.");
    }
  }, [categoriesError, categoriesLoading, selectedCategory, vehicleId]);

  useEffect(() => {
    if (
      vehicleModel &&
      selectedCategory?.models?.includes(vehicleModel) &&
      selectedCategory.model_availability?.[vehicleModel] === "unavailable"
    ) {
      setVehicleModel("");
      invalidateQuote();
      setMessage(t("The selected model is unavailable in this city. Choose another model."));
    }
  }, [selectedCategory, t, vehicleModel]);

  useEffect(() => {
    if (vehicleId && !categoriesLoading && !categoriesError && !selectedCategory) {
      setVehicleId("");
      setVehicleModel("");
      invalidateQuote();
      setMessage("That category is not available for the selected city and pickup time. Please choose another category.");
    }
  }, [categories, categoriesLoading, categoriesError, selectedCategory, vehicleId]);

  const quoteExpired = Boolean(quote && secondsLeft <= 0);
  const pickupLabel = pickup?.label ?? "Pickup location";
  const destinationLabel = pickupOnlyLocalEightHour
    ? "Local use as per guest instructions"
    : tripType === "outstation"
      ? outstationDestinationCity.trim() || "Destination city"
      : (destination?.label ?? "Destination");
  const intermediateStopsText = stops
    .map((s) => s.label.trim())
    .filter(Boolean)
    .join(" → ");
  const enquiryRoute = pickupOnlyLocalEightHour
    ? `${pickupLabel} · Local use as per guest instructions`.slice(0, 250)
    : intermediateStopsText
    ? `${pickupLabel} → ${intermediateStopsText} → ${destinationLabel}`.slice(0, 250)
    : `${pickupLabel} → ${destinationLabel}`.slice(0, 200);
  const tripTypeLabel =
    tripType === "airport_transfer"
      ? "Airport transfer"
      : tripType === "outstation"
        ? "Outstation"
        : "Local";
  const fareLineOrder: Record<string, number> = {
    baseFare: 10,
    initialCharge: 10,
    distanceFare: 20,
    extraDistance: 30,
    extraDuration: 40,
    driverAllowance: 50,
    nightHalt: 60,
    nightCharge: 70,
    subtotal: 80,
    tax: 90,
    total: 100,
  };
  const quoteLines = quote?.pricing.components
    ? Object.entries(quote.pricing.components)
        .sort(([left], [right]) => (fareLineOrder[left] ?? 75) - (fareLineOrder[right] ?? 75))
        .filter(
          ([key, val]) =>
            key !== "taxRatePercent" &&
            !(quote.pricing.chargeScope === "garage_distance_charge_only" && key === "subtotal") &&
            !(quote.pricing.chargeScope === "garage_distance_charge_only" && key === "distanceFare") &&
            (key === "total" ||
              (key === "baseFare" && typeof val === "number" && val > 0) ||
              (typeof val === "number" && val > 0)),
        )
        .map(([key, value]) => [
          quote.pricing.chargeScope === "garage_distance_charge_only" && key === "baseFare"
            ? "initialCharge"
            : key,
          value,
        ] as [string, number | string | null])
    : [];

  useEffect(() => {
    if (!quote) return;
    const update = () =>
      setSecondsLeft(Math.max(0, Math.ceil((Date.parse(quote.expiresAt) - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [quote]);

  useEffect(() => {
    if (!cityId) {
      setCategories([]);
      setVehicleId("");
      setVehicleModel("");
      return;
    }
    const cached = bookingCatalogCache.get(cityId);
    if (categoryRetry === 0 && cached && cached.expiresAt > Date.now()) {
      setCategories(cached.categories);
      setCategoriesLoading(false);
      setCategoriesError("");
      if (cached.categories.length > 0) preloadBookingRouteMap();
      return;
    }
    const controller = new AbortController();
    setCategoriesLoading(true);
    setCategoriesError("");
    const params = new URLSearchParams({ city_id: cityId });
    void fetchBookingCatalog(`/api/v1/catalog/vehicle-categories?${params}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = (await response.json()) as {
          data?: { vehicle_categories?: Category }[];
          error?: { message?: string };
        };
        if (!response.ok || !Array.isArray(result.data)) throw new Error("Vehicle categories could not be loaded.");
        const loadedCategories = result.data
          .map((entry) => entry.vehicle_categories)
          .filter((entry): entry is Category => Boolean(entry));
        bookingCatalogCache.set(cityId, {
          categories: loadedCategories,
          expiresAt: Date.now() + 60_000,
        });
        setCategories(loadedCategories);
        if (loadedCategories.length > 0) preloadBookingRouteMap();
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setCategoriesError("Vehicle categories could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      });
    return () => controller.abort();
  }, [cityId, categoryRetry]);

  function invalidateQuote() {
    setQuote(null);
    setBooking(null);
    setIdempotencyKey("");
    setPricingUnavailable(false);
    setMessage("");
  }

  function setTrip(value: TripType) {
    setTripType(value);
    setPackageTier(packages[value][0]?.value ?? "custom");
    setDestination(null);
    setOutstationDestinationCity("");
    setAirportFlightNumber("");
    if (value !== "local") {
      setStops([]);
    }
    setRouteEstimate(null);
    invalidateQuote();
  }

  function addStop() {
    if (stops.length >= 5) return;
    setStops((prev) => [...prev, { label: "", context: "", coordinates: null, bookable: false }]);
    setRouteEstimate(null);
    invalidateQuote();
  }

  function updateStop(index: number, location: JourneyLocation | null) {
    setStops((prev) => {
      const copy = [...prev];
      if (location) copy[index] = location;
      else copy.splice(index, 1);
      return copy;
    });
    setRouteEstimate(null);
    invalidateQuote();
  }

  function removeStop(index: number) {
    setStops((prev) => prev.filter((_, i) => i !== index));
    setRouteEstimate(null);
    invalidateQuote();
  }

  function moveStop(index: number, direction: "up" | "down") {
    setStops((prev) => {
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index]!;
      copy[index] = copy[targetIndex]!;
      copy[targetIndex] = temp;
      return copy;
    });
    setRouteEstimate(null);
    invalidateQuote();
  }

  async function requestQuote(advanceToGuestDetails = false) {
    if (isLocalCatalogMockEnabled()) {
      setPricingUnavailable(true);
      setMessage(
        "Local mock catalog is active. Fare requests, bookings and payments are disabled; no request was sent.",
      );
      if (advanceToGuestDetails) setStep(3);
      return;
    }
    if (
      !pickup?.cityId ||
      (!pickupOnlyLocalEightHour && tripType === "outstation" && !outstationDestinationCity.trim()) ||
      (!pickupOnlyLocalEightHour && tripType !== "outstation" && !destination?.cityId) ||
      (!pickupOnlyLocalEightHour && tripType !== "outstation" && !destination) ||
      !pickupAt ||
      !vehicleId
    ) {
      if (advanceToGuestDetails) setStep(3);
      return;
    }
    if (!selectedVehicleModel) {
      setMessage("No available vehicle model is configured for this category.");
      if (advanceToGuestDetails) setStep(3);
      return;
    }
    if (hasUnsupportedIntermediateStops(stops)) {
      setMessage(
        "Online quotes currently support journeys with one pickup and one destination only. Remove every intermediate stop before requesting a fare.",
      );
      if (advanceToGuestDetails) setStep(3);
      return;
    }
    setBusy(true);
    setMessage("");
    setPricingUnavailable(false);
    if (advanceToGuestDetails) setStep(4);
    try {
      const response = await fetch("/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          buildQuoteRequestPayload({
            tripType,
            packageTier,
            originCityId: pickup.cityId,
            originAddress: [pickup.label, pickup.context].filter(Boolean).join(", "),
            ...(pickup.id ? { originLocationId: pickup.id } : {}),
            ...(!pickupOnlyLocalEightHour && tripType !== "outstation"
              ? { destinationCityId: destination!.cityId }
              : {}),
            ...(!pickupOnlyLocalEightHour
              ? {
                  destinationAddress:
                    tripType === "outstation"
                      ? `${outstationDestinationCity.trim()}, India`
                      : [destination!.label, destination!.context].filter(Boolean).join(", "),
                }
              : {}),
            ...(!pickupOnlyLocalEightHour && destination?.id
              ? { destinationLocationId: destination.id }
              : {}),
            pickupAt,
            vehicleCategoryId: vehicleId,
            vehicleModel: selectedVehicleModel,
            passengerCount: passengers,
            tripDays,
            nightHaltCount: tripType === "outstation" ? nightHaltCount : 0,
          }),
        ),
      });
      let result: (Quote | { error?: { code?: string; message?: string } }) | null = null;
      try {
        result = (await response.json()) as Quote | { error?: { code?: string; message?: string } };
      } catch {
        result = null;
      }

      if (!response.ok || !result || !("quoteId" in result)) {
        const apiError = result && "error" in result ? result.error : undefined;
        if (apiError?.code === "online_pricing_unavailable") {
          setPricingUnavailable(true);
          setMessage(
            "Online fares aren't available for this journey yet. Request a quote from our team.",
          );
        } else {
          const requiresUntrustedRouteMetrics = /estimated (distance|duration) is required/i.test(
            apiError?.message ?? "",
          );
          if (requiresUntrustedRouteMetrics) setPricingUnavailable(true);
          setMessage(
            requiresUntrustedRouteMetrics
              ? "Online pricing for this rate requires route distance or duration that cannot currently be validated securely. No fare was created; contact our team for a quote."
              : "A fare could not be created. Please review your journey and try again.",
          );
        }
        if (advanceToGuestDetails) setStep(3);
        return;
      }
      setQuote(result);
      if (advanceToGuestDetails) setStep(4);
    } catch (err) {
      console.error("[book] quote request failed:", err);
      setMessage("We could not reach the fare service. Please try again.");
      if (advanceToGuestDetails) setStep(3);
    } finally {
      setBusy(false);
    }
  }

  async function createBooking() {
    if (isLocalCatalogMockEnabled()) return;
    if (
      !cityHasApprovedOnlineRateCard(selectedCity) ||
      !selectedVehicleModel ||
      !quote ||
      quoteExpired ||
      busy
    )
      return;
    if (!customerDetailsValid) {
      setShowCustomerErrors(true);
      setStep(4);
      return;
    }
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({
          quoteId: quote.quoteId,
          customer: {
            fullName: name,
            email,
            phone,
            ...(company.trim() ? { companyName: company.trim() } : {}),
          },
          ...(pickupOnlyLocalEightHour || airportFlightNumberRequired || instructions.trim()
            ? {
                specialInstructions: [
                  pickupOnlyLocalEightHour ? "Local use as per guest instructions." : "",
                  airportFlightNumberRequired
                    ? `Airport pickup flight number: ${airportFlightNumber.trim()}`
                    : "",
                  instructions.trim(),
                ]
                  .filter(Boolean)
                  .join(" "),
              }
            : {}),
        }),
      });
      const result = (await response.json()) as { booking?: Booking; error?: { message?: string } };
      if (!response.ok || !result.booking)
        throw new Error(result.error?.message ?? "Your booking could not be created.");
      setBooking({ ...result.booking, customer: { fullName: name, email, phone } });
      setStep(6);
    } catch (cause) {
      setMessage("Your booking could not be created. Try again safely.");
    } finally {
      setBusy(false);
    }
  }

  const stopsValid =
    tripType !== "local" || stops.every((s) => Boolean(s.cityId && s.label.trim()));
  const journeyReady =
    canContinueJourney({
      pickup,
      destination:
        pickupOnlyLocalEightHour || tripType === "outstation" ? null : destination,
      ...(tripType === "outstation" && outstationDestinationCity.trim()
        ? { destinationCity: outstationDestinationCity.trim() }
        : {}),
      pickupAt,
      categoriesError,
      pickupOnly: pickupOnlyLocalEightHour,
    }) &&
    stopsValid &&
    !categoriesLoading &&
    (categories.length === 0 || Boolean(selectedCategory && selectedVehicleModel));
  const rideSelectionReady = canContinueRideSelection({
    cityId,
    citiesLoading,
    citiesError,
    categories,
    categoriesLoading,
    categoriesError,
    selectedCategory,
    passengers,
  });
  const rentalInputValidation: { valid: boolean; message?: string } = { valid: true };
  const canRequestOnlineFare = Boolean(
    cityHasApprovedOnlineRateCard(selectedCity) &&
    selectedCategory &&
    selectedVehicleModel,
  );
  const bookingStepForProgress = [0, 1, 3, 4, 5, 6] as const;
  const progressStep = step === 0 || step === 1 ? step : step - 1;
  const canNavigateToStep = (targetIndex: number) => {
    const currentProgressStep = progressStep;
    if (targetIndex === currentProgressStep) return true;
    if (booking) return false;
    if (targetIndex < currentProgressStep) return true;
    if (targetIndex > currentProgressStep + 1) return false;
    if (targetIndex === 1) return rideSelectionReady;
    if (targetIndex === 2) return journeyReady;
    if (targetIndex === 3) return Boolean(canRequestOnlineFare && quote && !quoteExpired);
    if (targetIndex === 4)
      return Boolean(canRequestOnlineFare && quote && !quoteExpired && customerDetailsValid);
    return false;
  };

  return (
    <section id="booking-flow" className="booking-page container-x min-h-[75vh] py-20 md:py-28">
      <div className="booking-shell mx-auto max-w-6xl">
        <p className="eyebrow flex items-center gap-3 text-primary">
          <span className="h-px w-8 bg-primary" /> DC Cabs · {t("Online booking")}
        </p>
        <div className="booking-heading mt-6 grid gap-8 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <h1 className="font-display text-[clamp(2.25rem,7vw,6rem)] font-extrabold uppercase">
              {t("Plan your journey")}
            </h1>
            <p className="mt-5 max-w-2xl leading-relaxed text-muted-foreground">
              {t("Choose your journey, vehicle and travel details. We’ll return a fare from the DC Cabs booking service.")}
            </p>
          </div>
          <p className="eyebrow text-foreground/60">{t("Premium mobility, thoughtfully arranged")}</p>
        </div>

        <div className="mt-10">
          <BookingProgress
            step={progressStep}
            canNavigateToStep={canNavigateToStep}
            onStep={(nextStep) => {
              const targetStep = bookingStepForProgress[nextStep];
              if (targetStep !== undefined && canNavigateToStep(nextStep)) setStep(targetStep);
            }}
          />
        </div>

        {message ? (
          <div
            role="status"
            className={`mt-6 border p-4 text-sm ${pricingUnavailable ? "border-primary/50 bg-charcoal" : "border-border bg-charcoal"}`}
          >
            {pricingUnavailable ? (
              <p className="eyebrow text-primary">{t("Online fare unavailable")}</p>
            ) : null}
            <p className="mt-1">{t(message)}</p>
            {pricingUnavailable ? (
              <Link
                to="/contact"
                search={{
                  type: "Other",
                  ...(selectedVehicleLabel ? { vehicle: selectedVehicleLabel } : {}),
                  route: enquiryRoute,
                  date: pickupDate,
                  travelers: String(passengers),
                  message: `Online fare unavailable for ${tripTypeLabel.toLowerCase()}. Pickup time: ${pickupTime}. Vehicle: ${selectedVehicleLabel || "Not selected"}.`,
                }}
                className="mt-4 inline-block text-xs font-bold uppercase tracking-[0.18em] text-primary underline underline-offset-4"
              >
                {t("Request a quote from our team")}
              </Link>
            ) : null}
          </div>
        ) : null}

        {step === 0 ? (
          <div className="booking-step booking-step--selection mt-8 space-y-7">
            <div className="booking-step-heading flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
              <div>
                <p className="eyebrow text-primary">{t("Step 01 · Ride selection")}</p>
                <h2 className="font-display mt-3 text-3xl font-bold uppercase">{t("Choose your ride")}</h2>
                <p className="mt-2 max-w-xl text-sm text-muted-foreground">
                  {t("Set your city and group size, then choose the vehicle that suits your journey.")}
                </p>
              </div>
            </div>

            <div className="booking-selection-controls grid gap-5 border border-border bg-charcoal p-4 sm:grid-cols-[minmax(0,1fr)_minmax(16rem,0.48fr)] sm:items-start sm:p-5">
              <div className="min-w-0">
                <CityCatalogSelect
                  cities={cities}
                  selectedCityId={cityId}
                  loading={citiesLoading}
                  error={citiesError}
                  onRetry={() => setCityCatalogRetry((count) => count + 1)}
                  onSelect={handleSelectCity}
                />
              </div>

              <div className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="eyebrow text-foreground/70">{t("Passengers")}</p>
                  <span className="text-xs text-muted-foreground">{t("Including children")}</span>
                </div>
                <div className="flex h-14 items-center justify-between border border-border bg-background px-2">
                  <button
                    type="button"
                    aria-label={t("Remove one passenger")}
                    disabled={passengers <= 1}
                    onClick={() => {
                      setPassengers((count) => Math.max(1, count - 1));
                      invalidateQuote();
                    }}
                    className="grid size-10 place-items-center text-xl transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    −
                  </button>
                  <span aria-live="polite" className="text-sm font-semibold">
                    {passengers} {passengers === 1 ? t("passenger") : t("passengers")}
                  </span>
                  <button
                    type="button"
                    aria-label={t("Add one passenger")}
                    disabled={passengers >= 50}
                    onClick={() => {
                      setPassengers((count) => Math.min(50, count + 1));
                      invalidateQuote();
                    }}
                    className="grid size-10 place-items-center text-xl transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div id="booking-step-0" className="booking-vehicle-section space-y-4 scroll-mt-28">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
                <div>
                  <p className="eyebrow text-primary">{t("Available vehicles")}</p>
                  <h3 className="font-display mt-2 text-2xl font-bold uppercase">
                    {t("Choose a category")}
                  </h3>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {categoriesLoading ? (
                    <ThemedSpinner label={t("Loading vehicles…")} className="text-xs" />
                  ) : categoriesError ? null : categories.length > 0 ? (
                    <span>{categories.length} {t("categories")}</span>
                  ) : null}
                  {selectedCategory ? (
                    <span className="border border-primary/50 px-3 py-2 text-primary">
                      {t("Selected ·")} {t(selectedCategory.name)}
                    </span>
                  ) : null}
                </div>
              </div>
              {categoriesLoading ? (
                <div className="border border-border p-6">
                  <ThemedSpinner
                    label={t("Loading vehicle categories from the DC Cabs catalog…")}
                    className="text-sm text-muted-foreground"
                  />
                </div>
              ) : null}
              {!categoriesLoading && categoriesError ? (
                <div role="alert" className="border border-border p-5 text-sm">
                  <p>{t(categoriesError)}</p>
                  <button
                    type="button"
                    onClick={() => setCategoryRetry((attempt) => attempt + 1)}
                    className="mt-3 underline"
                  >
                    {t("Retry vehicle catalog")}
                  </button>
                </div>
              ) : null}
              {!categoriesLoading && !categoriesError && cityId && categories.length === 0 ? (
                <div role="status" className="border border-border p-6 text-sm">
                  <p className="font-semibold">
                    {t("No vehicle categories are configured for this city yet.")}
                  </p>
                  <p className="mt-2 text-muted-foreground">
                    {t("We can’t show a category as available without an active city catalog entry. You can continue with journey details to request a custom arrangement.")}
                  </p>
                </div>
              ) : null}
              {!cityId && !citiesLoading && !citiesError ? (
                <p className="border border-border p-6 text-sm text-muted-foreground">
                  {t("Select a supported city to load its active vehicle catalog.")}
                </p>
              ) : null}
              {categories.length > 0 ? (
                <div className="booking-vehicle-grid grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {categories.map((category, index) => (
                    <VehicleCategoryCard
                      key={category.id}
                      category={category}
                      priority={index === 0}
                      selected={vehicleId === category.id}
                      disabled={
                        category.passenger_capacity < passengers ||
                        !hasAvailableCatalogModel(category)
                      }
                      {...(!hasAvailableCatalogModel(category)
                        ? {
                            disabledReason: t(
                              "No approved rates for this vehicle in the selected city.",
                            ),
                          }
                        : {})}
                      fareAvailability={t(categoryFareAvailability(selectedCity, category))}
                      onSelect={() => {
                        if (
                          category.passenger_capacity < passengers ||
                          !hasAvailableCatalogModel(category)
                        ) return;
                        setVehicleId(category.id);
                        const availableModels = (category.models ?? []).filter(
                          (model) => category.model_availability?.[model] !== "unavailable",
                        );
                        setVehicleModel(availableModels[0] ?? "");
                        setHasVisitedJourney(true);
                        invalidateQuote();
                        setMessage("");
                        setStep(1);
                      }}
                    />
                  ))}
                </div>
              ) : null}
            </div>

          </div>
        ) : null}

        {step === 1 || hasVisitedJourney ? (
          <div className={`booking-step booking-step--journey ${step === 1 ? "" : "hidden"}`}>
            <div className="booking-step-heading mb-8 flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
              <div>
                <p className="eyebrow text-primary">{t("Step 02 · Journey details")}</p>
                <h2 className="font-display mt-3 text-3xl font-bold uppercase">{t("Add your journey")}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {cityDisplayName(selectedCity ?? { name: "Selected city" })} · {passengers}{" "}
                  {t(passengers === 1 ? "passenger" : "passengers")} · {selectedCategory?.name ?? t("No category selected")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(0)}
                className="text-left text-xs uppercase tracking-widest text-primary"
              >
                {t("Edit ride selection")}
              </button>
            </div>
            <div className="booking-journey-layout mt-8 grid gap-8 lg:grid-cols-[1fr_0.95fr]">
              <div
                id="booking-step-1"
                className="booking-panel booking-journey-form space-y-8 scroll-mt-28"
              >
                <div>
                  <p className="eyebrow mb-3">{t("Trip type")}</p>
                  <div className="booking-choice-grid grid gap-3 sm:grid-cols-3">
                    {(["local", "outstation", "airport_transfer"] as TripType[]).map((type) => (
                      <button
                        type="button"
                        key={type}
                        aria-pressed={tripType === type}
                        onClick={() => setTrip(type)}
                        className={`booking-choice border px-4 py-4 text-left text-xs font-semibold uppercase tracking-[0.13em] transition ${tripType === type ? "is-active border-primary bg-surface text-foreground" : "border-border bg-charcoal text-muted-foreground hover:text-foreground"}`}
                      >
                        {type === "airport_transfer" ? t("Airport transfer") : t(type)}
                      </button>
                    ))}
                  </div>
                </div>

                {tripType === "local" ? (
                  <div className="space-y-5">
                    <div>
                      <div className="border border-primary/40 bg-surface/40 p-4">
                        <p className="eyebrow text-primary">{t("Local rental package")}</p>
                        <p className="mt-2 text-sm font-semibold">{t(packages.local[0]!.label)}</p>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                        {t(
                          "For this pickup-only request, only the garage-distance charge and applicable tax are collected now. The 8-hour package fare will be confirmed later.",
                        )}
                      </p>
                    </div>
                    {!pickupOnlyLocalEightHour ? (
                      <p className="border border-border p-3 text-xs leading-relaxed text-muted-foreground">
                        {t(
                          "The fare service verifies route distance and estimated drive time on the server. Map values are estimates and are not sent as pricing inputs by your browser.",
                        )}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-4">
                  <LocationSearch
                    label={t("From (Pickup)")}
                    value={pickup}
                    {...(selectedCity ? { cityName: selectedCity.name } : {})}
                    cityId={cityId}
                    disabled={!cityId || citiesLoading || Boolean(citiesError)}
                    {...(!cityId
                      ? {
                          disabledMessage:
                          t("Choose a supported service city before entering your pickup address."),
                        }
                      : {})}
                    onChange={(value) => {
                      setPickup(value);
                      setAirportFlightNumber("");
                      setRouteEstimate(null);
                      invalidateQuote();
                    }}
                  />

                  {tripType === "outstation" ? (
                    <label className="block text-sm" htmlFor="outstation-destination-city">
                      <span className="eyebrow block text-foreground/60">
                        {t("Destination")} {t("City")}
                      </span>
                      <input
                        id="outstation-destination-city"
                        name="outstation-destination-city"
                        type="text"
                        list="outstation-destination-city-options"
                        autoComplete="off"
                        autoCapitalize="words"
                        maxLength={120}
                        value={outstationDestinationCity}
                        placeholder={`${t("City")}…`}
                        onChange={(event) => {
                          setOutstationDestinationCity(event.target.value);
                          setRouteEstimate(null);
                          invalidateQuote();
                        }}
                        className="mt-2 w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                      />
                      <datalist id="outstation-destination-city-options">
                        {cities.map((city) => (
                          <option key={city.id} value={cityDisplayName(city)} />
                        ))}
                      </datalist>
                    </label>
                  ) : pickupOnlyLocalEightHour ? (
                    <p className="border border-border/80 bg-background/60 p-4 text-sm text-muted-foreground">
                      {t("Local use as per guest instructions. Your pickup location is required; share your destinations with the driver.")}
                    </p>
                  ) : (
                    <>
                  {tripType === "local" && stops.length > 0 ? (
                    <div className="space-y-3 rounded-sm border border-border/80 bg-background/60 p-4">
                      <div className="flex items-center justify-between">
                        <p className="eyebrow text-primary">
                          {t("Intermediate stops")} ({stops.length}/5)
                        </p>
                        <span className="text-[11px] text-muted-foreground">
                          {t("Route navigates through each stop in sequence")}
                        </span>
                      </div>
                      {stops.map((stop, index) => (
                        <div
                          key={index}
                          className="space-y-2 border-b border-border/50 pb-3 last:border-b-0 last:pb-0"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-primary">
                              {t("Stop")} {index + 1}
                            </span>
                            <div className="flex items-center gap-2">
                              {index > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => moveStop(index, "up")}
                                  className="px-1.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                                  title={t("Move up")}
                                >
                                  ↑ {t("Up")}
                                </button>
                              ) : null}
                              {index < stops.length - 1 ? (
                                <button
                                  type="button"
                                  onClick={() => moveStop(index, "down")}
                                  className="px-1.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                                  title={t("Move down")}
                                >
                                  ↓ {t("Down")}
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => removeStop(index)}
                                className="px-1.5 py-0.5 text-xs font-semibold text-destructive hover:underline"
                              >
                                {t("Remove")} ✕
                              </button>
                            </div>
                          </div>
                          <LocationSearch
                            label={`${t("Stop")} ${index + 1} ${t("in")} ${selectedCity?.name ?? t("selected city")}`}
                            value={stop.label ? stop : null}
                            {...(selectedCity ? { cityName: selectedCity.name } : {})}
                            cityId={cityId}
                            disabled={!cityId || citiesLoading || Boolean(citiesError)}
                            {...(!cityId
                              ? { disabledMessage: t("Choose a supported city first.") }
                              : {})}
                            onChange={(value) => {
                              updateStop(index, value);
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {tripType === "local" && stops.length < 5 ? (
                    <div>
                      <button
                        type="button"
                        onClick={addStop}
                        className="inline-flex items-center gap-2 border border-dashed border-border px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition hover:border-primary hover:text-foreground"
                      >
                        <span>+</span> {t("Add intermediate stop")} ({stops.length}/5)
                      </button>
                    </div>
                  ) : null}

                  <LocationSearch
                    label={t("To (Dropoff)")}
                    value={destination}
                    {...(selectedCity ? { cityName: selectedCity.name } : {})}
                    cityId={cityId}
                    searchScope="selected_city"
                    placeholder={t("Search any dropoff address, airport, hotel, city or landmark in India…")}
                    disabled={!cityId || citiesLoading || Boolean(citiesError)}
                    {...(!cityId
                      ? {
                          disabledMessage:
                            t("Choose a supported city before selecting a destination."),
                        }
                      : citiesError
                        ? { disabledMessage: t("The city catalog is temporarily unavailable.") }
                        : {})}
                    onChange={(value) => {
                      setDestination(value);
                      setRouteEstimate(null);
                      invalidateQuote();
                    }}
                  />
                    </>
                  )}
                </div>

                {tripType === "airport_transfer" ? (
                  <p className="border border-border p-3 text-xs leading-relaxed text-muted-foreground">
                    {t("The server selects the 4-hour / 40-km or 8-hour / 80-km transfer package from the verified route, then calculates any excess distance and estimated drive time.")}
                  </p>
                ) : null}

                {tripType !== "outstation" && !rentalInputValidation.valid ? (
                  <p
                    role="status"
                    className="border border-border p-3 text-xs text-muted-foreground"
                  >
                    {t(rentalInputValidation.message ?? "Complete the rental details.")} {t("No online fare will be created until the required rental inputs are complete.")}
                  </p>
                ) : null}

                <div className="grid gap-5 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="eyebrow">
                      {t("Pickup date")}
                      {selectedCity
                        ? ` · ${selectedCity.name} ${t("local time")} (${selectedCity.timezone})`
                        : ""}
                    </span>
                    <input
                      className="mt-2 w-full border border-border bg-background px-4 py-4 text-base [color-scheme:dark] focus:border-primary focus:outline-none"
                      type="date"
                      min={todayDate(selectedCity?.timezone)}
                      required
                      value={pickupDate}
                      onChange={(event) => {
                        setPickupDate(event.target.value);
                        invalidateQuote();
                      }}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="eyebrow">
                      {t("Pickup time")}
                      {selectedCity
                        ? ` · ${selectedCity.name} ${t("local time")} (${selectedCity.timezone})`
                        : ""}
                    </span>
                    <input
                      className="mt-2 w-full border border-border bg-background px-4 py-4 text-base [color-scheme:dark] focus:border-primary focus:outline-none"
                      type="time"
                      required
                      value={pickupTime}
                      onChange={(event) => {
                        setPickupTime(event.target.value);
                        invalidateQuote();
                      }}
                    />
                  </label>
                </div>

                {tripType === "outstation" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="eyebrow">{t("Trip days")}</span>
                      <input
                        className="mt-2 w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                        type="number" min={1} max={30} required value={tripDays}
                        onChange={(event) => {
                          setTripDays(Math.max(1, Number(event.target.value) || 1));
                          invalidateQuote();
                        }}
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="eyebrow">{t("Overnight halts")}</span>
                      <input
                        className="mt-2 w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                        type="number" min={0} max={30} required value={nightHaltCount}
                        onChange={(event) => {
                          setNightHaltCount(Math.min(30, Math.max(0, Number(event.target.value) || 0)));
                          invalidateQuote();
                        }}
                      />
                      <span className="mt-2 block text-xs text-muted-foreground">
                        {t("Enter the number of overnight stays; the rate card's night-halt charge is applied per stay.")}
                      </span>
                    </label>
                  </div>
                ) : null}
                {pickupDate && pickupTime && selectedCity && !pickupAt ? (
                  <p role="alert" className="text-xs text-destructive">
                    {t("The pickup date and time could not be interpreted in {city} local time. Please choose another time or contact DC Cabs.").replace("{city}", selectedCity.name)}
                  </p>
                ) : null}

                <p className="text-xs leading-relaxed text-muted-foreground">
                  {pickupOnlyLocalEightHour
                    ? t("Local use as per guest instructions. Share the destinations with the driver; the full package fare will be confirmed later.")
                    : t("Map distance and drive time are estimates. The fare service independently validates the route and calculates the fare using its server-side route distance. Browser route metrics are not sent to pricing.")}
                </p>
              </div>

              <div className="booking-journey-aside space-y-4 lg:sticky lg:top-24 lg:self-start">
                <BookingRouteMap
                  pickup={pickup}
                  {...(!pickupOnlyLocalEightHour && tripType === "local" && stops.length > 0
                    ? { stops }
                    : {})}
                  destination={pickupOnlyLocalEightHour || tripType === "outstation" ? null : destination}
                  onRoute={setRouteEstimate}
                />
                {routeEstimate && !pickupOnlyLocalEightHour ? (
                  <div className="flex flex-col gap-2 border-b border-border py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="eyebrow">{t("Estimated arrival")}</p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-semibold">
                        {formatKilometres(
                          routeEstimate.distanceKm,
                          homeLanguages[language].htmlLang,
                        )}{" "}
                        {t("km")} <span className="px-2 font-normal text-muted-foreground">·</span>{" "}
                        <span>
                          {t("ETA")} {" "}
                          {(() => {
                            const effectiveHours =
                              trafficEstimate?.trafficDurationHours ?? routeEstimate.durationHours;
                            const totalMins = Math.round(effectiveHours * 60);
                            const estimatedArrival = pickupAt
                              ? new Date(Date.parse(pickupAt) + effectiveHours * 60 * 60 * 1000)
                              : null;
                            const arrivalLabel =
                              estimatedArrival && selectedCity?.timezone
                                ? new Intl.DateTimeFormat(homeLanguages[language].htmlLang, {
                                    timeZone: selectedCity.timezone,
                                    hour: "numeric",
                                    minute: "2-digit",
                                  }).format(estimatedArrival)
                                : null;
                            if (totalMins >= 60) {
                              const hrs = Math.floor(totalMins / 60);
                              const mins = totalMins % 60;
                            const duration = mins > 0 ? `${hrs} ${t("hr")} ${mins} ${t("min")}` : `${hrs} ${t("hr")}`;
                              return arrivalLabel ? `${arrivalLabel} (${duration})` : duration;
                            }
                            const duration = `${totalMins} ${t("min")}`;
                            return arrivalLabel ? `${arrivalLabel} (${duration})` : duration;
                          })()}
                        </span>
                      </p>
                    </div>
                  </div>
                ) : null}
                {categoriesError ? (
                  <p role="alert" className="text-sm text-muted-foreground">
                    {t("Vehicle availability could not be checked:")} {t(categoriesError)}
                  </p>
                ) : null}
                {(pickup && !pickup.bookable) ||
                (tripType !== "outstation" && destination && !destination.bookable) ? (
                  <p
                    role="status"
                    className="border border-border p-4 text-sm text-muted-foreground"
                  >
                    {t("Custom addresses are checked against the selected service city and routed by the server when a fare is requested.")}
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={!journeyReady || busy}
                  aria-busy={busy}
                  onClick={() => {
                    setMessage("");
                    if (canRequestOnlineFare) {
                      void requestQuote(true);
                    } else {
                      setStep(3);
                    }
                  }}
                  className="w-full bg-primary px-6 py-4 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground transition hover:bg-primary-tint disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? (
                    <ThemedSpinner
                      label={t("Generating your fare…")}
                      tone="inverse"
                      className="justify-center text-xs"
                    />
                  ) : canRequestOnlineFare ? (
                    t("Continue to guest details")
                  ) : (
                    t("Continue to fare")
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div
            id="booking-step-3"
            className="booking-step booking-step--fare mt-8 grid scroll-mt-28 gap-8 lg:grid-cols-[1fr_0.8fr]"
          >
            <div className="booking-panel booking-fare-content">
              <p className="eyebrow text-primary">
                {t(!canRequestOnlineFare &&
                cityHasApprovedOnlineRateCard(selectedCity) &&
                canUseOnlineCheckout(selectedCategory) &&
                !rentalInputValidation.valid
                  ? "Step 03 · Rental Details"
                  : !canRequestOnlineFare && selectedCategory?.pricing_type === "price_on_request"
                    ? "Step 03 · Price on Request"
                    : !canRequestOnlineFare && selectedCategory?.pricing_type === "unclassified"
                      ? "Step 03 · Pricing Unavailable"
                      : !canRequestOnlineFare && !selectedCategory
                        ? "Step 03 · Custom Request"
                        : !canRequestOnlineFare
                          ? "Step 03 · Custom Quotation"
                          : "Step 03 · Fare")}
              </p>
              <h2 className="font-display mt-3 text-3xl font-bold uppercase">
                {quote
                  ? t("Fare breakdown")
                  : t(
                      !canRequestOnlineFare &&
                        cityHasApprovedOnlineRateCard(selectedCity) &&
                        canUseOnlineCheckout(selectedCategory) &&
                        !rentalInputValidation.valid
                        ? "Complete rental details"
                        : !canRequestOnlineFare &&
                            selectedCategory?.pricing_type === "price_on_request"
                          ? "Price on Request"
                          : !canRequestOnlineFare &&
                              selectedCategory?.pricing_type === "unclassified"
                            ? "Pricing Not Classified"
                            : !canRequestOnlineFare
                              ? "Request a custom quote"
                              : "Request your fare",
                    )}
              </h2>
              {!quote ? (
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  {isLocalCatalogMockEnabled()
                  ? t("Local preview: no fare, enquiry, booking or payment request was sent.")
                  : !canRequestOnlineFare &&
                      cityHasApprovedOnlineRateCard(selectedCity) &&
                      canUseOnlineCheckout(selectedCategory) &&
                      !rentalInputValidation.valid
                    ? t("Rental details are incomplete. No estimated or partial fare will be shown; request a custom quote if you cannot provide the complete billable rental inputs.")
                    : !canRequestOnlineFare && selectedCategory?.pricing_type === "price_on_request"
                      ? t("The catalog identifies this vehicle as price-on-request. Online enquiry submission is not available yet; no request has been sent.")
                      : !canRequestOnlineFare && selectedCategory?.pricing_type === "unclassified"
                        ? t("The catalog has not classified this vehicle for online pricing. No quote or checkout is available until its pricing type is confirmed.")
                        : !canRequestOnlineFare && !selectedCategory
                          ? t("No vehicle category is configured for this city. Share your trip details with DC Cabs to request a custom arrangement; vehicle availability is not confirmed.")
                          : !canRequestOnlineFare
                            ? t("Online rates are not configured for this city. We will prepare a custom quotation for your selected journey; no fixed fare or checkout will be shown.")
                            : t("Your route, vehicle and travel requirements will be priced using the current DC Cabs server-side rate configuration. No fare is estimated in this browser.")}
                </p>
              ) : null}
              <div className="mt-8 border-y border-border">
                <JourneyRow label={t("Journey")} value={enquiryRoute} onEdit={() => setStep(1)} />
                <JourneyRow
                  label={t("Vehicle")}
                  value={
                    selectedCategory
                      ? `${t(selectedCategory.name)}${selectedVehicleModel ? ` (${selectedVehicleModel})` : ""}`
                      : t("Vehicle category")
                  }
                  onEdit={() => setStep(0)}
                />
                <JourneyRow
                  label={t("Capacity")}
                  value={
                    selectedCategory
                      ? `${t("Up to")} ${selectedCategory.passenger_capacity} ${t("passengers")} (${passengers} ${t("travelling")})`
                      : `${passengers} ${t("travelling; no vehicle category is configured")}`
                  }
                  onEdit={() => setStep(0)}
                />
                <JourneyRow
                  label={t("Pricing")}
                  value={
                    !canRequestOnlineFare
                      ? selectedCategory?.pricing_type === "unclassified"
                        ? t("Pricing classification pending")
                        : t("Custom quotation required")
                      : quote
                        ? t("Server-generated fare")
                        : t("Awaiting server quote")
                  }
                  onEdit={() => setStep(0)}
                />
                <JourneyRow
                  label={t("Driving route estimate")}
                  value={
                    routeEstimate
                      ? `${formatKilometres(routeEstimate.distanceKm, homeLanguages[language].htmlLang)} km · ${t("estimated")} ${Math.round(routeEstimate.durationHours * 60)} ${t("min drive")}`
                      : t("Unavailable")
                  }
                  onEdit={() => setStep(1)}
                />
              </div>

              {quote ? (
                <div className="mt-5">
                  <QuotePanel
                    quote={quote}
                    lines={quoteLines}
                    secondsLeft={secondsLeft}
                    expired={quoteExpired}
                    onRefresh={() => void requestQuote()}
                  />
                </div>
              ) : null}

              {!canRequestOnlineFare ? (
                <div className="mt-6 border border-primary/50 bg-primary/5 p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="eyebrow text-primary">
                        {isLocalCatalogMockEnabled()
                          ? "Local preview"
                          : cityHasApprovedOnlineRateCard(selectedCity) &&
                              canUseOnlineCheckout(selectedCategory) &&
                              !rentalInputValidation.valid
                            ? "Rental Details Required"
                            : !selectedCategory ||
                                selectedCategory.pricing_type === "price_on_request" ||
                                !cityHasApprovedOnlineRateCard(selectedCity)
                              ? "Custom Quotation"
                              : "Pricing Classification"}
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold uppercase">
                        {isLocalCatalogMockEnabled()
                          ? "No action sent"
                          : cityHasApprovedOnlineRateCard(selectedCity) &&
                              canUseOnlineCheckout(selectedCategory) &&
                              !rentalInputValidation.valid
                            ? "No fare created"
                            : !selectedCategory ||
                                selectedCategory.pricing_type === "price_on_request" ||
                                !cityHasApprovedOnlineRateCard(selectedCity)
                              ? "Custom quotation"
                              : "Not Yet Classified"}
                      </p>
                    </div>
                    <span className="border border-primary px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
                      {cityHasApprovedOnlineRateCard(selectedCity) &&
                      canUseOnlineCheckout(selectedCategory) &&
                      !rentalInputValidation.valid
                          ? t("Inputs required")
                        : !selectedCategory ||
                            selectedCategory.pricing_type === "price_on_request" ||
                            !cityHasApprovedOnlineRateCard(selectedCity)
                          ? t("On Request")
                          : t("Unavailable")}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    {isLocalCatalogMockEnabled()
                      ? t("No fare, enquiry, booking or payment request was sent from this local preview.")
                      : cityHasApprovedOnlineRateCard(selectedCity) &&
                          canUseOnlineCheckout(selectedCategory) &&
                          !rentalInputValidation.valid
                        ? t("Rental details are incomplete. No quote or fare was created. Complete the rental details or request a custom quote.")
                        : !selectedCategory ||
                            selectedCategory.pricing_type === "price_on_request" ||
                            !cityHasApprovedOnlineRateCard(selectedCity)
                          ? t("No request has been submitted yet. Use the link below to continue to the DC Cabs contact form with your journey details.")
                          : t("The catalog has not classified this vehicle for online pricing. No quote or checkout is available until its pricing type is confirmed.")}
                  </p>
                </div>
              ) : null}

              {message ? (
                <p role="status" className="mt-5 text-sm text-muted-foreground">
                  {t(message)}
                </p>
              ) : null}
              {pricingUnavailable && !isLocalCatalogMockEnabled() ? (
                <Link
                  to="/contact"
                  search={{
                    type: "Other",
                    ...(selectedVehicleLabel ? { vehicle: selectedVehicleLabel } : {}),
                    route: enquiryRoute,
                    date: pickupDate,
                    travelers: String(passengers),
                    message: `Fare unavailable for ${tripTypeLabel.toLowerCase()} with ${selectedVehicleLabel || "a vehicle"}.`,
                  }}
                  className="mt-5 inline-block text-xs font-bold uppercase tracking-widest text-primary underline"
                >
                  {t("Request a quote")}
                </Link>
              ) : null}
              <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="border border-border px-6 py-4 text-xs font-bold uppercase tracking-[0.18em]"
                >
                  {t("Back")}
                </button>
                {isLocalCatalogMockEnabled() ? null : !canRequestOnlineFare ? (
                  <Link
                    to="/contact"
                    search={{
                      type: "Other",
                      ...(selectedVehicleLabel ? { vehicle: selectedVehicleLabel } : {}),
                      route: enquiryRoute,
                      date: pickupDate,
                      travelers: String(passengers),
                      message:
                        selectedCategory?.pricing_type === "price_on_request"
                          ? `Price-on-request category enquiry: ${selectedVehicleLabel}. Pickup time: ${pickupTime}.`
                          : cityHasApprovedOnlineRateCard(selectedCity) &&
                              canUseOnlineCheckout(selectedCategory) &&
                              !rentalInputValidation.valid
                            ? `Local/airport rental inputs are incomplete: ${rentalInputValidation.message ?? "complete planned rental itinerary details are required"}. Route ETA and A-to-B distance are not used as local billable rental inputs.`
                            : !selectedCategory || !cityHasApprovedOnlineRateCard(selectedCity)
                              ? `Custom quote requested for ${cityDisplayName(selectedCity ?? { name: "selected city" })}, ${selectedVehicleLabel || "vehicle category"}. Pickup time: ${pickupTime}.`
                              : `Pricing classification is unavailable for ${selectedVehicleLabel || "this category"}. Pickup time: ${pickupTime}.`,
                    }}
                    className="bg-primary px-6 py-4 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground hover:bg-primary-tint"
                  >
                    {t("Request custom quote from DC Cabs")}
                  </Link>
                ) : hasUnsupportedIntermediateStops(stops) ? (
                  <div className="text-sm text-muted-foreground">
                    <p role="status" className="mb-2">
                      {t("Online quotes cannot include intermediate stops yet. Remove the stops before requesting an online fare, or send the itinerary to DC Cabs for a custom quote.")}
                    </p>
                    <div className="flex flex-wrap gap-4">
                      <button type="button" onClick={() => setStep(1)} className="underline">
                        {t("Edit journey")}
                      </button>
                      <Link
                        to="/contact"
                        search={{
                          type: "Other",
                          ...(selectedVehicleLabel ? { vehicle: selectedVehicleLabel } : {}),
                          route: enquiryRoute,
                          date: pickupDate,
                          travelers: String(passengers),
                          message: `Custom quote requested for ${tripTypeLabel.toLowerCase()} with intermediate stops. Pickup time: ${pickupTime}.`,
                        }}
                        className="font-semibold text-primary underline"
                      >
                        {t("Request custom quote")}
                      </Link>
                    </div>
                  </div>
                ) : quote && !quoteExpired ? (
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="bg-primary px-6 py-4 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground"
                  >
                    {t("Continue to guest details")}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void requestQuote(true)}
                    className="bg-primary px-6 py-4 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground disabled:opacity-40"
                  >
                    {busy ? (
                      <ThemedSpinner label={t("Generating your fare…")} tone="inverse" />
                    ) : (
                      t("Try again")
                    )}
                  </button>
                )}
              </div>
            </div>
            <div className="booking-summary-panel self-start border border-border bg-charcoal p-6">
              <p className="eyebrow">{t("Journey at a glance")}</p>
              <p className="mt-5 text-sm">
                {pickupDate
                  ? new Date(`${pickupDate}T00:00`).toLocaleDateString(homeLanguages[language].htmlLang, {
                      dateStyle: "long",
                    })
                  : t("Select a date")}{" "}
                · {pickupTime || t("Select a time")}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {passengers} {passengers === 1 ? t("passenger") : t("passengers")} · {t(tripTypeLabel)} ·{" "}
                {tripType === "airport_transfer"
                  ? t(quote?.pricing.effectivePackageTier === "8hr_80km"
                      ? "Airport transfer · 8 hours / 80 km"
                      : quote?.pricing.effectivePackageTier === "4hr_40km"
                        ? "Airport transfer · 4 hours / 40 km"
                        : "Airport transfer · package selected from route")
                  : tripType === "outstation"
                    ? `${tripDays} ${t(tripDays === 1 ? "day" : "days")}`
                    : t(
                        packages.local.find(
                          (option) =>
                            option.value === (quote?.pricing.effectivePackageTier ?? packageTier),
                        )?.label ??
                          (quote?.pricing.effectivePackageTier ?? packageTier).replaceAll("_", " "),
                      )}
              </p>
              <div className="mt-5 border border-border px-4 py-5">
                <p className="eyebrow">{t("Route preview")}</p>
                <p className="mt-3 text-sm">{enquiryRoute}</p>
                {routeEstimate && !pickupOnlyLocalEightHour ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {formatKilometres(routeEstimate.distanceKm, homeLanguages[language].htmlLang)}{" "}
                    km · {t("Estimated drive time:")} {Math.round(routeEstimate.durationHours * 60)}{" "}
                    {t("min")}
                  </p>
                ) : null}
              </div>
              <div className="mt-5 border-t border-border pt-4">
                <p className="eyebrow">{t("Vehicle Category")}</p>
                <p className="mt-2 text-sm font-semibold">{selectedCategory?.name ?? "—"}</p>
                {selectedVehicleModel ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {selectedVehicleModel}
                  </p>
                ) : null}
                <p className="mt-2 text-xs font-bold uppercase text-primary">
                  {!canRequestOnlineFare
                    ? "Custom quotation required"
                    : `${selectedCity?.name ?? "City"} rate card · server-priced`}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {step === 4 ? (
          <div
            id="booking-step-4"
            className="booking-step booking-step--details mt-8 grid min-w-0 scroll-mt-28 grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)]"
          >
            <div className="booking-details-form booking-panel order-2 min-w-0 lg:order-1">
              <p className="eyebrow text-primary">{t("Step 04 · Details")}</p>
              <h2 className="font-display mt-3 break-words text-2xl font-bold uppercase leading-tight sm:text-3xl">
                {t("Who’s travelling?")}
              </h2>
              <p className="mt-3 text-sm text-muted-foreground">
                {t("We’ll use these details to coordinate your journey.")}
              </p>
              {quote?.pricing.chargeScope === "garage_distance_charge_only" ? (
                <p role="note" className="mt-4 border border-primary/50 bg-primary/5 p-4 text-sm leading-relaxed text-muted-foreground">
                  {t("This payment covers only the initial garage-distance charge and applicable tax. The 8-hour package fare will be confirmed later after you share the trip details with the driver.")}
                </p>
              ) : null}
              <div className="mt-8 grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2">
                <label className="block min-w-0 text-sm">
                  <span className="eyebrow">{t("Full name")}</span>
                  <input
                    autoComplete="name"
                    maxLength={120}
                    required
                    aria-invalid={showCustomerErrors && Boolean(customerErrors.name)}
                    aria-describedby={
                      showCustomerErrors && customerErrors.name ? "customer-name-error" : undefined
                    }
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="mt-2 block w-full min-w-0 max-w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                  />
                  {showCustomerErrors && customerErrors.name ? (
                    <span id="customer-name-error" className="mt-1 block text-xs text-destructive">
                      {customerErrors.name}
                    </span>
                  ) : null}
                </label>
                <label className="block min-w-0 text-sm">
                  <span className="eyebrow">{t("Email")}</span>
                  <input
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    aria-invalid={showCustomerErrors && Boolean(customerErrors.email)}
                    aria-describedby={
                      showCustomerErrors && customerErrors.email
                        ? "customer-email-error"
                        : undefined
                    }
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="mt-2 block w-full min-w-0 max-w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                  />
                  {showCustomerErrors && customerErrors.email ? (
                    <span id="customer-email-error" className="mt-1 block text-xs text-destructive">
                      {customerErrors.email}
                    </span>
                  ) : null}
                </label>
                <label className="block min-w-0 text-sm">
                  <span className="eyebrow">{t("Phone")}</span>
                  <input
                    type="tel"
                    autoComplete="tel"
                    maxLength={32}
                    required
                    aria-invalid={showCustomerErrors && Boolean(customerErrors.phone)}
                    aria-describedby={
                      showCustomerErrors && customerErrors.phone
                        ? "customer-phone-error"
                        : undefined
                    }
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    className="mt-2 block w-full min-w-0 max-w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                  />
                  {showCustomerErrors && customerErrors.phone ? (
                    <span id="customer-phone-error" className="mt-1 block text-xs text-destructive">
                      {customerErrors.phone}
                    </span>
                  ) : null}
                </label>
                {airportFlightNumberRequired ? (
                  <label className="block min-w-0 text-sm sm:col-span-2">
                    <span className="eyebrow">{t("Flight number")}</span>
                    <input
                      type="text"
                      autoComplete="off"
                      maxLength={20}
                      required
                      aria-invalid={showCustomerErrors && airportFlightNumber.trim().length === 0}
                      aria-describedby={
                        showCustomerErrors && airportFlightNumber.trim().length === 0
                          ? "airport-flight-number-error"
                          : undefined
                      }
                      value={airportFlightNumber}
                      onChange={(event) => setAirportFlightNumber(event.target.value)}
                      placeholder={t("Enter your flight number")}
                      className="mt-2 block w-full min-w-0 max-w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                    />
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {t("This helps us identify the arrival terminal for your pickup.")}
                    </span>
                    {showCustomerErrors && airportFlightNumber.trim().length === 0 ? (
                      <span
                        id="airport-flight-number-error"
                        className="mt-1 block text-xs text-destructive"
                      >
                        {t("Enter your flight number to continue.")}
                      </span>
                    ) : null}
                  </label>
                ) : null}
                <label className="block min-w-0 text-sm">
                  <span className="eyebrow">
                    {t("Company")} <span className="text-muted-foreground">{t("Optional")}</span>
                  </span>
                  <input
                    autoComplete="organization"
                    maxLength={160}
                    value={company}
                    onChange={(event) => setCompany(event.target.value)}
                    className="mt-2 block w-full min-w-0 max-w-full border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                  />
                </label>
                <label className="block min-w-0 text-sm sm:col-span-2">
                  <span className="eyebrow">
                    {t("Special instructions")} <span className="text-muted-foreground">{t("Optional")}</span>
                  </span>
                  <textarea
                    maxLength={1000}
                    rows={3}
                    value={instructions}
                    onChange={(event) => setInstructions(event.target.value)}
                    className="mt-2 block w-full min-w-0 max-w-full resize-y border border-border bg-background px-4 py-4 text-base focus:border-primary focus:outline-none"
                  />
                </label>
              </div>
              <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="w-full min-w-0 whitespace-normal border border-border px-4 py-4 text-xs font-bold uppercase tracking-[0.14em] sm:w-auto sm:px-6 sm:tracking-[0.18em]"
                >
                  {selectedCategory?.pricing_type === "price_on_request"
                    ? t("Back to quote")
                    : t("Back to fare")}
                </button>
                <button
                  type="button"
                  aria-describedby={
                    showCustomerErrors && !customerDetailsValid
                      ? "customer-details-errors"
                      : undefined
                  }
                  onClick={() => {
                    setShowCustomerErrors(true);
                    if (
                      customerDetailsValid &&
                      canRequestOnlineFare &&
                      Boolean(quote && !quoteExpired)
                    ) {
                      setStep(5);
                    }
                  }}
                  className="w-full min-w-0 whitespace-normal bg-primary px-4 py-4 text-xs font-bold uppercase tracking-[0.14em] text-primary-foreground disabled:opacity-40 sm:w-auto sm:px-6 sm:tracking-[0.18em]"
                >
                  {t("Review journey")}
                </button>
              </div>
              {showCustomerErrors && !customerDetailsValid ? (
                <div
                  id="customer-details-errors"
                  role="alert"
                  className="mt-5 border border-border p-4 text-sm"
                >
                  {t("Please correct the highlighted contact details before reviewing your booking.")}
                </div>
              ) : null}
            </div>
            {busy && !quote ? (
              <div className="min-w-0 self-start border border-primary/40 bg-charcoal p-5 sm:p-6">
                <ThemedSpinner label={t("Generating your fare…")} size="md" className="eyebrow" />
                <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                  {t("We’re checking the current server rate for your journey.")}
                </p>
              </div>
            ) : selectedCategory && !canRequestOnlineFare ? (
              <div className="booking-summary-panel min-w-0 self-start border border-border bg-charcoal p-4 sm:p-6">
                <p className="eyebrow text-primary">
                  {selectedCategory?.pricing_type === "unclassified"
                    ? "Classification pending"
                    : "Custom quotation"}
                </p>
                <h3 className="font-display mt-3 text-2xl font-bold uppercase">
                  {t(selectedCategory.name)}
                </h3>
                {selectedCategory.models && selectedCategory.models.length > 0 ? (
                  <p className="mt-1.5 break-words text-xs text-muted-foreground">
                    {selectedCategory.models.join(" · ")}
                  </p>
                ) : null}
                <div className="mt-5 min-w-0 space-y-3 border-t border-border pt-4 text-xs">
                  <div className="flex justify-between">
                    <span className="min-w-0 text-muted-foreground">{t("Capacity")}</span>
                    <span>{t("Up to")} {selectedCategory.passenger_capacity} {t("passengers")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="min-w-0 text-muted-foreground">{t("Passengers")}</span>
                    <span>{passengers} {t("travelling")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="min-w-0 text-muted-foreground">{t("Route")}</span>
                    <span className="min-w-0 break-words text-right">
                      {pickupLabel} → {destinationLabel}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="min-w-0 text-muted-foreground">{t("Pricing")}</span>
                    <span className="font-bold text-primary">
                      {selectedCategory?.pricing_type === "unclassified"
                        ? t("Unavailable")
                        : t("No online rate")}
                    </span>
                  </div>
                </div>
                <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
                  {t("No quote request has been submitted. Continue through the contact form to send your journey details to DC Cabs.")}
                </p>
              </div>
            ) : (
              <div className="order-1 min-w-0 lg:order-2">
                <QuotePanel
                quote={quote}
                lines={quoteLines}
                secondsLeft={secondsLeft}
                expired={quoteExpired}
                onRefresh={() => {
                  setQuote(null);
                  setStep(3);
                }}
                />
              </div>
            )}
          </div>
        ) : null}

        {step === 5 ? (
          <div
            id="booking-step-5"
            className="booking-step booking-step--review mt-8 grid scroll-mt-28 gap-8 lg:grid-cols-[1fr_0.75fr]"
          >
            <div className="booking-panel booking-review-content">
              <p className="eyebrow text-primary">
                {t(selectedCategory?.pricing_type === "price_on_request"
                  ? "Step 05 · Review Quote Request"
                  : "Step 05 · Review")}
              </p>
              <h2 className="font-display mt-3 text-3xl font-bold uppercase">
                {t("Review your itinerary")}
              </h2>
              {quote?.pricing.chargeScope === "garage_distance_charge_only" ? (
                <p role="note" className="mt-4 border border-primary/50 bg-primary/5 p-4 text-sm leading-relaxed text-muted-foreground">
                  {t("This amount is only the initial garage-distance charge plus tax. It is not the 8-hour package fare; DC Cabs will confirm that fare later.")}
                </p>
              ) : null}
              <div className="mt-7 border-t border-border">
                <JourneyRow label={t("Journey")} value={enquiryRoute} onEdit={() => setStep(1)} />
                <JourneyRow
                  label={t("Date & time")}
                  value={`${pickupDate} · ${pickupTime}${selectedCity ? ` (${selectedCity.name} ${t("local time")})` : ""}`}
                  onEdit={() => setStep(1)}
                />
                <JourneyRow
                  label={t("Passengers & trip")}
                  value={`${passengers} ${passengers === 1 ? t("passenger") : t("passengers")} · ${t(tripTypeLabel)} · ${tripDays} ${t(tripDays === 1 ? "day" : "days")}`}
                  onEdit={() => setStep(1)}
                />
                <JourneyRow
                  label={t("Vehicle")}
                  value={
                    selectedCategory
                      ? `${t(selectedCategory.name)}${selectedCategory.models && selectedCategory.models.length > 0 ? ` (${selectedCategory.models.join(" / ")})` : ""}`
                      : "—"
                  }
                  onEdit={() => setStep(0)}
                />
                <JourneyRow
                  label={t("Pricing")}
                  value={
                    !canRequestOnlineFare
                      ? selectedCategory?.pricing_type === "unclassified"
                        ? t("Pricing classification pending")
                        : selectedCategory?.pricing_type === "price_on_request"
                          ? t("Price-on-request enquiry (not submitted)")
                          : t("Custom quotation required")
                      : quote
                        ? t("Server-generated fare quote")
                        : t("Awaiting server quote")
                  }
                  onEdit={() => setStep(3)}
                />
                <JourneyRow
                  label={t("Customer")}
                  value={`${name} · ${email} · ${phone}`}
                  onEdit={() => setStep(4)}
                />
                {airportFlightNumberRequired ? (
                  <JourneyRow
                    label={t("Flight number")}
                    value={airportFlightNumber.trim()}
                    onEdit={() => setStep(4)}
                  />
                ) : null}
              </div>
              {canRequestOnlineFare && quoteExpired ? (
                <p role="alert" className="mt-5 border border-primary/50 p-4 text-sm">
                  <span className="eyebrow text-primary">{t("Quote expired")}</span>
                  <br />
                  {t("Request a new fare before continuing.")}
                </p>
              ) : null}
              {message ? (
                <p role="alert" className="mt-4 text-sm text-muted-foreground">
                  {t(message)}
                </p>
              ) : null}
              <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="border border-border px-6 py-4 text-xs font-bold uppercase tracking-[0.18em]"
                >
                  {t("Back to details")}
                </button>
                <button
                  type="button"
                  disabled={busy || !canRequestOnlineFare || !quote || quoteExpired}
                  onClick={() => void createBooking()}
                  className="bg-primary px-6 py-4 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground disabled:opacity-40"
                >
                  {busy ? (
                    <ThemedSpinner label={t("Securing booking…")} tone="inverse" />
                  ) : (
                    t("Continue to secure payment")
                  )}
                </button>
              </div>
            </div>
            {selectedCategory && !canRequestOnlineFare ? (
              <div className="booking-summary-panel self-start border border-border bg-charcoal p-6">
                <p className="eyebrow text-primary">
                  {selectedCategory.pricing_type === "price_on_request"
                    ? "Price on Request"
                    : selectedCategory.pricing_type === "unclassified"
                      ? "Classification pending"
                      : "Custom quotation"}
                </p>
                <h3 className="font-display mt-3 text-2xl font-bold uppercase">
                  {t(selectedCategory.name)}
                </h3>
                {selectedCategory.models && selectedCategory.models.length > 0 ? (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {selectedCategory.models.join(" · ")}
                  </p>
                ) : null}
                <div className="mt-5 space-y-3 border-t border-border pt-4 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("Capacity")}</span>
                    <span>{t("Up to")} {selectedCategory.passenger_capacity} {t("passengers")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("Passengers")}</span>
                    <span>{passengers} {t("travelling")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("Pricing")}</span>
                    <span className="font-bold text-primary">
                      {selectedCategory.pricing_type === "unclassified"
                        ? t("Unavailable")
                        : "No online rate"}
                    </span>
                  </div>
                </div>
                <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
                  {t("No quote request has been submitted. Use the contact form to share your journey details with DC Cabs.")}
                </p>
              </div>
            ) : (
              <QuotePanel
                quote={quote}
                lines={quoteLines}
                secondsLeft={secondsLeft}
                expired={quoteExpired}
                onRefresh={() => {
                  setQuote(null);
                  setStep(3);
                }}
              />
            )}
          </div>
        ) : null}

        {step === 6 ? (
          <div
            id="booking-step-6"
            className="booking-step booking-step--payment booking-panel mt-8 max-w-3xl scroll-mt-28"
          >
                <p className="eyebrow text-primary">{t("Step 06 · Payment")}</p>
            <h2 className="font-display mt-3 text-3xl font-bold uppercase">
              {t("Complete your booking")}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {quote?.pricing.chargeScope === "garage_distance_charge_only"
                ? t("Your initial garage-distance charge is recorded. The 8-hour package fare will be confirmed later. Continue through Razorpay’s secure checkout to pay this initial charge.")
                : t("Your booking is secured in the DC Cabs system. Continue through Razorpay’s secure checkout to complete payment.")}
            </p>
            {booking?.paymentAccessToken ? (
              <div className="mt-8">
                <PaymentCheckout
                  booking={{ ...booking, paymentAccessToken: booking.paymentAccessToken }}
                />
              </div>
            ) : (
              <div className="mt-8 border border-border bg-charcoal p-6">
                <p className="eyebrow text-primary">{t("Secure checkout unavailable")}</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  {t("Online payment is not configured for this deployment. Contact DC Cabs with booking")} {" "}
                  {booking?.bookingReference} {t("to complete the arrangement.")}
                </p>
                <Link
                  to="/contact"
                  search={{
                    type: "Other",
                    ...(selectedVehicleLabel ? { vehicle: selectedVehicleLabel } : {}),
                    route: enquiryRoute,
                    date: pickupDate,
                    travelers: String(passengers),
                    message: `Booking ${booking?.bookingReference}: please help complete payment.`,
                  }}
                  className="mt-5 inline-block text-xs font-bold uppercase tracking-widest text-primary underline"
                >
                  {t("Contact DC Cabs")}
                </Link>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function QuotePanel({
  quote,
  lines,
  secondsLeft,
  expired,
  onRefresh,
}: {
  quote: Quote | null;
  lines: [string, number | string | null][];
  secondsLeft: number;
  expired: boolean;
  onRefresh: () => void;
}) {
  const { language, t } = useSiteLanguage();
  if (!quote)
    return (
      <div className="booking-quote-card self-start border border-border bg-charcoal p-6">
        <p className="eyebrow">{t("Server fare")}</p>
        <p className="mt-4 text-sm text-muted-foreground">
          {t("Request a fare to see the current server-generated amount and included charges.")}
        </p>
      </div>
    );
  const currency = quote.pricing.currency ?? "INR";
  const allowances = quote.pricing.allowances;
  const inputs = quote.pricing.inputs;

  return (
    <aside
      className="booking-quote-card self-start min-w-0 border border-border bg-charcoal p-4 sm:p-6"
      aria-label={t("Server-generated fare")}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow text-primary">{t("DC Cabs fare")}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {expired
              ? t("Quote expired")
              : `Reserved for ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`}
          </p>
        </div>
        {expired ? (
          <button
            type="button"
            onClick={onRefresh}
            className="text-xs font-semibold uppercase tracking-wider text-primary"
          >
            {t("Request new fare")}
          </button>
        ) : null}
      </div>

      {allowances?.["includedKm"] != null ||
      inputs?.["routeEstimateDistanceKm"] != null ||
      inputs?.["billableDistanceKm"] != null ? (
        <div className="mt-4 space-y-1.5 border-y border-border/60 py-3 text-xs text-muted-foreground">
          {quote.pricing.effectivePackageTier ? (
            <div className="flex justify-between">
              <span>{t("Applied package:")}</span>
              <span className="font-medium text-foreground">
                {quote.pricing.effectivePackageTier.replaceAll("_", " / ")}
              </span>
            </div>
          ) : null}
          {allowances?.["includedKm"] != null ? (
            <div className="flex justify-between">
              <span>{t("Included distance:")}</span>
              <span className="font-medium text-foreground">{allowances["includedKm"]} {t("km")}</span>
            </div>
          ) : null}
          {allowances?.["includedHours"] != null ? (
            <div className="flex justify-between">
              <span>{t("Included duration:")}</span>
              <span className="font-medium text-foreground">
                {allowances["includedHours"]} {t("hours")}
              </span>
            </div>
          ) : null}
          {inputs?.["routeEstimateDistanceKm"] != null ? (
            <div className="flex justify-between">
              <span>{t("Route estimate:")}</span>
              <span className="font-medium text-foreground">
                {formatKilometres(
                  inputs["routeEstimateDistanceKm"],
                  homeLanguages[language].htmlLang,
                )}{" "}
                {t("km")}
              </span>
            </div>
          ) : null}
          {allowances?.["minimumDailyKm"] != null ? (
            <div className="flex justify-between">
              <span>{t("Minimum billable distance:")}</span>
              <span className="font-medium text-foreground">
                {Number(allowances["minimumDailyKm"]) * Number(inputs?.["tripDays"] ?? 1)} {t("km")}
              </span>
            </div>
          ) : null}
          {inputs?.["billableRentalDistanceKm"] == null &&
          inputs?.["billableDistanceKm"] != null &&
          (inputs["billableDistanceKm"] !== inputs["routeEstimateDistanceKm"] ||
            inputs["routeEstimateDistanceKm"] == null) ? (
            <div className="flex justify-between">
              <span>{t("Billable distance:")}</span>
              <span className="font-medium text-foreground">
                {formatKilometres(inputs["billableDistanceKm"], homeLanguages[language].htmlLang)}{" "}
                {t("km")}
              </span>
            </div>
          ) : null}
          {inputs?.["billableRentalDistanceKm"] != null ? (
            <div className="flex justify-between">
              <span>{t("Total planned rental itinerary:")}</span>
              <span className="font-medium text-foreground">
                {formatKilometres(
                  inputs["billableRentalDistanceKm"],
                  homeLanguages[language].htmlLang,
                )}{" "}
                {t("km")}
              </span>
            </div>
          ) : null}
          {inputs?.["contractedRentalDurationHours"] != null ? (
            <div className="flex justify-between">
              <span>{t("Contracted hire duration:")}</span>
              <span className="font-medium text-foreground">
                {inputs["contractedRentalDurationHours"]} {t("hours")}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <FareCurrencyBreakdown
        lines={lines}
        quoteCurrency={currency}
        totalAmount={quote.pricing.components?.["total"] ?? lines.find(([key]) => key === "total")?.[1] ?? null}
      />
    </aside>
  );
}

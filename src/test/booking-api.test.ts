import { afterEach, describe, expect, it, vi } from "vitest";

import {
  handleCatalog,
  handleCreateBooking,
  handleCreateQuote,
  rejectCrossOriginRequest,
  type BookingDatabase,
} from "@/lib/booking-api";
import { createBookingPaymentToken } from "@/lib/razorpay";
import { RouteResolutionError } from "@/lib/server-route";

function queryBuilder(result: { data: unknown; error: unknown }, calls: unknown[] = []) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "or", "order", "ilike", "limit", "in", "lte"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder["maybeSingle"] = async () => result;
  builder["then"] = (resolve: (value: typeof result) => unknown) =>
    Promise.resolve(result).then(resolve);
  return builder;
}

function makeDatabase(
  options: {
    tableResults?: Record<string, { data: unknown; error: unknown }>;
    rpc?: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: unknown }>;
  } = {},
) {
  const calls: { from: string; operations: unknown[] }[] = [];
  const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
  const database = {
    from(table: string) {
      const operations: unknown[] = [];
      calls.push({ from: table, operations });
      const result = options.tableResults?.[table] ?? { data: [], error: null };
      return queryBuilder(result, operations);
    },
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      return options.rpc ? options.rpc(name, args) : { data: [], error: null };
    },
  };
  return { database: database as unknown as BookingDatabase, calls, rpcCalls };
}

function upcomingMiddayIstPickupAt(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 2);
  // 07:00 UTC is 12:30 in Mumbai: a stable, non-peak fixture for the server ETA heuristic.
  date.setUTCHours(7, 0, 0, 0);
  return date.toISOString();
}

const quotePayload = {
  tripType: "local",
  packageTier: "4hr_40km",
  originCityId: "00000000-0000-4000-8000-000000000004",
  originAddress: "Mumbai Airport Terminal 1, Mumbai",
  originLocationId: "00000000-0000-4000-8000-000000000001",
  destinationCityId: "00000000-0000-4000-8000-000000000004",
  destinationAddress: "BKC, Mumbai",
  destinationLocationId: "00000000-0000-4000-8000-000000000005",
  pickupAt: upcomingMiddayIstPickupAt(),
  vehicleCategoryId: "00000000-0000-4000-8000-000000000002",
  vehicleModel: "Maruti Dzire",
  passengerCount: 2,
  nightHaltCount: 0,
};

const bookingPayload = {
  quoteId: "00000000-0000-4000-8000-000000000003",
  customer: {
    fullName: "Guest Customer",
    email: "GUEST@example.com",
    phone: "+91 98765 43210",
    countryCode: "in",
  },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("catalog endpoints", () => {
  it("returns active catalog records and applies active filtering", async () => {
    const { database, calls } = makeDatabase({
      tableResults: { countries: { data: [{ id: "country-1", name: "India" }], error: null } },
    });
    const response = await handleCatalog(
      new Request("https://site.test/api/v1/catalog/countries"),
      "countries",
      database,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [{ id: "country-1", name: "India" }] });
    expect(calls[0]?.operations).toContainEqual(["eq", "is_active", true]);
  });

  it("does not query child records for an inactive country", async () => {
    const { database, calls } = makeDatabase({
      tableResults: { countries: { data: null, error: null } },
    });
    const response = await handleCatalog(
      new Request(
        "https://site.test/api/v1/catalog/regions?country_id=00000000-0000-4000-8000-000000000001",
      ),
      "regions",
      database,
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_location" } });
    expect(calls.map((call) => call.from)).toEqual(["countries"]);
  });

  it("does not expose arbitrary protected table lookups", async () => {
    const { database, calls } = makeDatabase();
    const response = await handleCatalog(
      new Request("https://site.test/api/v1/catalog/customers"),
      "customers",
      database,
    );
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("searches only active bookable locations and bounds the result count", async () => {
    const { database, calls } = makeDatabase({
      tableResults: {
        locations: { data: [{ id: "location-1", name: "Mumbai Airport T2" }], error: null },
      },
    });
    const response = await handleCatalog(
      new Request("https://site.test/api/v1/catalog/locations?search=Mumbai%20Airport"),
      "locations",
      database,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: [{ id: "location-1", name: "Mumbai Airport T2" }],
    });
    expect(calls[0]?.operations).toContainEqual(["eq", "is_active", true]);
    expect(calls[0]?.operations).toContainEqual(["eq", "cities.is_active", true]);
    expect(calls[0]?.operations).toContainEqual(["eq", "cities.countries.is_active", true]);
    expect(calls[0]?.operations).toContainEqual(["ilike", "name", "%Mumbai Airport%"]);
    expect(calls[0]?.operations).toContainEqual(["limit", 10]);
  });

  it("reads pricing classification from the active vehicle catalog", async () => {
    const cityId = "00000000-0000-4000-8000-000000000001";
    const { database, calls } = makeDatabase({
      tableResults: {
        cities: { data: { id: cityId }, error: null },
        city_vehicle_categories: {
          data: [
            {
              vehicle_categories: {
                id: "00000000-0000-4000-8000-000000000002",
                code: "MUMBAI_LUXURY_VAN",
                name: "Luxury Van",
                passenger_capacity: 7,
                luggage_capacity: 6,
                models: ["Mercedes GLE 350", "Toyota Vellfire", "Mercedes V-Class"],
                pricing_type: "unclassified",
              },
            },
          ],
          error: null,
        },
      },
    });

    const response = await handleCatalog(
      new Request(`https://site.test/api/v1/catalog/vehicle-categories?city_id=${cityId}`),
      "vehicle-categories",
      database,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      data: [
        {
          vehicle_categories: {
            code: "MUMBAI_LUXURY_VAN",
            models: ["Mercedes GLE 350", "Toyota Vellfire", "Mercedes V-Class"],
            pricing_type: "unclassified",
            model_availability: {
              "Mercedes GLE 350": "unclassified",
              "Toyota Vellfire": "unclassified",
              "Mercedes V-Class": "unclassified",
            },
          },
        },
      ],
    });
    const vehicleQuery = calls.find((call) => call.from === "city_vehicle_categories");
    const includesPricingType = vehicleQuery?.operations.some(
      (operation) =>
        Array.isArray(operation) &&
        operation[0] === "select" &&
        typeof operation[1] === "string" &&
        operation[1].includes("pricing_type") &&
        operation[1].includes("models"),
    );
    expect(includesPricingType).toBe(true);
    expect(vehicleQuery?.operations).toContainEqual(["eq", "vehicle_categories.is_active", true]);
    expect(vehicleQuery?.operations).toContainEqual([
      "order",
      "display_order",
      { referencedTable: "vehicle_categories" },
    ]);
  });

  it("marks fixed-price models unavailable when the selected city has no approved effective rate", async () => {
    const delhiId = "00000000-0000-4000-8000-000000000005";
    const category = {
      id: "00000000-0000-4000-8000-000000000002",
      code: "EXCLUSIVE_SUV",
      name: "Exclusive SUV",
      passenger_capacity: 7,
      luggage_capacity: 4,
      models: ["Toyota Fortuner", "Kia Carnival"],
      pricing_type: "fixed",
      display_order: 1,
    };
    const { database, calls } = makeDatabase({
      tableResults: {
        cities: { data: { id: delhiId }, error: null },
        city_vehicle_categories: {
          data: [{ vehicle_categories: category }],
          error: null,
        },
        pricing_rules: { data: [], error: null },
      },
    });
    const response = await handleCatalog(
      new Request(`https://site.test/api/v1/catalog/vehicle-categories?city_id=${delhiId}`),
      "vehicle-categories",
      database,
    );
    expect(await response.json()).toMatchObject({
      data: [
        {
          vehicle_categories: {
            model_availability: {
              "Toyota Fortuner": "unavailable",
              "Kia Carnival": "unavailable",
            },
          },
        },
      ],
    });
    const pricingQuery = calls.find((call) => call.from === "pricing_rules");
    expect(pricingQuery?.operations).toContainEqual(["eq", "origin_city_id", delhiId]);
    expect(pricingQuery?.operations).toContainEqual(["eq", "approval_status", "approved"]);
    expect(pricingQuery?.operations).toContainEqual(["eq", "is_active", true]);
  });

  it("marks only models with approved effective city rates as available", async () => {
    const cityId = "00000000-0000-4000-8000-000000000005";
    const category = {
      id: "00000000-0000-4000-8000-000000000002",
      code: "EXCLUSIVE_SUV",
      name: "Exclusive SUV",
      passenger_capacity: 7,
      luggage_capacity: 4,
      models: ["Toyota Fortuner", "Kia Carnival"],
      pricing_type: "fixed",
      display_order: 1,
    };
    const { database } = makeDatabase({
      tableResults: {
        cities: { data: { id: cityId }, error: null },
        city_vehicle_categories: { data: [{ vehicle_categories: category }], error: null },
        pricing_rules: {
          data: [{ vehicle_model: "Kia Carnival" }],
          error: null,
        },
      },
    });
    const response = await handleCatalog(
      new Request(`https://site.test/api/v1/catalog/vehicle-categories?city_id=${cityId}`),
      "vehicle-categories",
      database,
    );
    expect(await response.json()).toMatchObject({
      data: [
        {
          vehicle_categories: {
            model_availability: {
              "Toyota Fortuner": "unavailable",
              "Kia Carnival": "available",
            },
          },
        },
      ],
    });
  });

  it("honors a city-model unavailability override even for price-on-request categories", async () => {
    const cityId = "00000000-0000-4000-8000-000000000005";
    const category = {
      id: "00000000-0000-4000-8000-000000000006",
      code: "MUMBAI_EXCLUSIVE_SUV",
      name: "Exclusive SUV",
      passenger_capacity: 7,
      luggage_capacity: 4,
      models: ["Toyota Fortuner", "Kia Carnival"],
      pricing_type: "price_on_request",
      display_order: 1,
    };
    const { database } = makeDatabase({
      tableResults: {
        cities: { data: { id: cityId }, error: null },
        city_vehicle_categories: { data: [{ vehicle_categories: category }], error: null },
        city_vehicle_model_availability: {
          data: [
            {
              vehicle_category_id: category.id,
              vehicle_model: "Toyota Fortuner",
              is_available: false,
            },
          ],
          error: null,
        },
      },
    });
    const response = await handleCatalog(
      new Request(`https://site.test/api/v1/catalog/vehicle-categories?city_id=${cityId}`),
      "vehicle-categories",
      database,
    );
    expect(await response.json()).toMatchObject({
      data: [
        {
          vehicle_categories: {
            model_availability: {
              "Toyota Fortuner": "unavailable",
              "Kia Carnival": "price_on_request",
            },
          },
        },
      ],
    });
  });

  it("logs redacted Supabase diagnostics while returning a generic database error", async () => {
    const supabaseUrl = "https://example.supabase.co";
    const configuredSupabaseUrl = ` ${supabaseUrl}/ `;
    const secretCanary = "diagnostic-canary-value-not-for-logs";
    vi.stubEnv("SUPABASE_URL", configuredSupabaseUrl);
    vi.stubEnv("SUPABASE_SECRET_KEY", secretCanary);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "legacy-key-canary-value");
    vi.stubEnv("NETLIFY", "true");
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const { database } = makeDatabase({
      tableResults: {
        countries: {
          data: null,
          error: {
            code: "PGRST301",
            message: `Request to ${configuredSupabaseUrl}: Authorization: Bearer ${secretCanary}`,
          },
        },
      },
    });

    const response = await handleCatalog(
      new Request("https://site.test/api/v1/catalog/countries"),
      "countries",
      database,
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "internal_server_error", message: "The request could not be completed." },
    });
    expect(errorLog).toHaveBeenCalledOnce();
    const diagnostic = JSON.parse(String(errorLog.mock.calls[0]?.[1])) as Record<string, unknown>;
    expect(diagnostic).toMatchObject({
      area: "catalog.countries",
      platform: "netlify",
      supabase_url_configured: true,
      supabase_url_matches_expected: false,
      supabase_url_length: configuredSupabaseUrl.length,
      supabase_url_has_leading_whitespace: true,
      supabase_url_has_trailing_whitespace: true,
      supabase_url_has_trailing_slash: true,
      supabase_url_protocol: "https:",
      supabase_url_hostname: "example.supabase.co",
      supabase_url_pathname: "/",
      supabase_url_trimmed_matches_expected: false,
      supabase_key_configured: true,
      selected_key_type: "SUPABASE_SECRET_KEY",
      supabase_error_code: "PGRST301",
    });
    const serializedDiagnostic = JSON.stringify(diagnostic);
    expect(serializedDiagnostic).toContain("[REDACTED]");
    expect(serializedDiagnostic).not.toContain(supabaseUrl);
    expect(serializedDiagnostic).not.toContain(secretCanary);
    expect(serializedDiagnostic).not.toContain("legacy-key-canary-value");
    expect(serializedDiagnostic).not.toContain(configuredSupabaseUrl);
  });

  it("logs fetch cause fields and probes Supabase without credentials", async () => {
    const supabaseUrl = "https://example.supabase.co";
    const serviceKeyCanary = "service-role-canary-never-log";
    vi.stubEnv("SUPABASE_URL", supabaseUrl);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serviceKeyCanary);
    vi.stubEnv("NETLIFY", "true");
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const probe = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://example.supabase.co/rest/v1/");
      expect(init?.headers).toBeUndefined();
      return new Response(null, { status: 401 });
    });
    vi.stubGlobal("fetch", probe);
    const { database } = makeDatabase({
      tableResults: {
        countries: {
          data: null,
          error: {
            name: "TypeError",
            message: "fetch failed",
            cause: {
              name: "Error",
              code: "EAI_AGAIN",
              message: "getaddrinfo EAI_AGAIN example.supabase.co",
              errno: -3001,
              syscall: "getaddrinfo",
              hostname: "example.supabase.co",
            },
          },
        },
      },
    });

    const response = await handleCatalog(
      new Request("https://site.test/api/v1/catalog/countries"),
      "countries",
      database,
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "internal_server_error", message: "The request could not be completed." },
    });
    expect(probe).toHaveBeenCalledOnce();
    const diagnostic = JSON.parse(String(errorLog.mock.calls[0]?.[1])) as Record<string, unknown>;
    expect(diagnostic).toMatchObject({
      supabase_url_matches_expected: false,
      selected_key_type: "SUPABASE_SERVICE_ROLE_KEY",
      supabase_error_name: "TypeError",
      supabase_error_cause_name: "Error",
      supabase_error_cause_code: "EAI_AGAIN",
      supabase_error_cause_errno: -3001,
      supabase_error_cause_syscall: "getaddrinfo",
      supabase_error_cause_hostname: "example.supabase.co",
      supabase_transport_classification: "dns_resolution_failure",
      supabase_connectivity_probe: { result: "http_response_received", status: 401 },
    });
    const serializedDiagnostic = JSON.stringify(diagnostic);
    expect(serializedDiagnostic).not.toContain(supabaseUrl);
    expect(serializedDiagnostic).not.toContain(serviceKeyCanary);
  });

  it("does not expose locations beneath a city with an inactive country", async () => {
    const { database, calls } = makeDatabase({
      tableResults: {
        cities: { data: { id: "city-1", country_id: "country-1", region_id: null }, error: null },
        countries: { data: null, error: null },
      },
    });
    const response = await handleCatalog(
      new Request(
        "https://site.test/api/v1/catalog/locations?city_id=00000000-0000-4000-8000-000000000001",
      ),
      "locations",
      database,
    );
    expect(response.status).toBe(404);
    expect(calls.map((call) => call.from)).toEqual(["cities", "countries"]);
  });
});

describe("quote endpoint", () => {
  const routeResolver = vi.fn().mockResolvedValue({ distanceKm: 12.4, durationHours: 0.6 });
  it("allows same-origin POSTs and rejects cross-origin browser requests", async () => {
    const sameOrigin = new Request("https://site.test/api/v1/quotes", {
      method: "POST",
      headers: { origin: "https://site.test", "content-type": "application/json" },
      body: JSON.stringify(quotePayload),
    });
    expect(rejectCrossOriginRequest(sameOrigin)).toBeNull();

    const crossOrigin = new Request("https://site.test/api/v1/quotes", {
      method: "POST",
      headers: {
        origin: "https://attacker.test",
        "sec-fetch-site": "cross-site",
        "content-type": "application/json",
      },
      body: JSON.stringify(quotePayload),
    });
    const response = rejectCrossOriginRequest(crossOrigin);
    expect(response?.status).toBe(403);
    expect(await response?.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  it("returns the database-calculated quote and never accepts a client price", async () => {
    const { database, rpcCalls } = makeDatabase({
      tableResults: {
        quotes: {
          data: { created_at: "2026-10-25T10:00:00Z", expires_at: "2026-10-25T10:15:00Z" },
          error: null,
        },
      },
      rpc: async () => ({
        data: [
          {
            result_status: "CREATED",
            quote_id: "quote-1",
            pricing: { components: { subtotal: 1000, tax: 180, total: 1180 } },
          },
        ],
        error: null,
      }),
    });
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(quotePayload),
      }),
      database,
      routeResolver,
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      quoteId: "quote-1",
      pricing: { components: { total: 1180 } },
    });
    expect(rpcCalls[0]?.name).toBe("create_booking_quote_from_addresses");
    expect(rpcCalls[0]?.args).not.toHaveProperty("p_total_amount");
    expect(rpcCalls[0]?.args).toMatchObject({
      p_origin_city_id: quotePayload.originCityId,
      p_origin_address: quotePayload.originAddress,
      p_route_distance_km: 12.4,
      p_route_estimated_duration_hours: 0.81,
      p_vehicle_model: quotePayload.vehicleModel,
      p_rental_distance_km: 12.4,
      p_rental_duration_hours: null,
    });

    const manipulated = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...quotePayload, totalAmount: 1 }),
      }),
      database,
      routeResolver,
    );
    expect(manipulated.status).toBe(400);
    expect(rpcCalls).toHaveLength(1);

    const suppliedRouteMetrics = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...quotePayload,
          estimatedDistanceKm: 9000,
          estimatedDurationHours: 700,
        }),
      }),
      database,
      routeResolver,
    );
    expect(suppliedRouteMetrics.status).toBe(400);
    expect(rpcCalls).toHaveLength(1);
  });

  it("rejects browser supplied rental metrics instead of trusting them for local pricing", async () => {
    const resolver = vi.fn();
    const { database, calls, rpcCalls } = makeDatabase();
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...quotePayload,
          rentalDistanceKm: 50,
          rentalDurationHours: 5,
        }),
      }),
      database,
      resolver,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect(resolver).not.toHaveBeenCalled();
    expect(rpcCalls).toHaveLength(0);
    expect(calls.some((call) => call.from === "quotes")).toBe(false);
  });

  it("sends pickup-only local 8-hour requests without route or destination inputs", async () => {
    const resolver = vi.fn();
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...quotePayload,
          packageTier: "8hr_80km",
          destinationCityId: undefined,
          destinationLocationId: undefined,
          destinationAddress: undefined,
        }),
      }),
      database,
      resolver,
    );

    expect(response.status).toBe(422);
    expect(resolver).not.toHaveBeenCalled();
    expect(rpcCalls[0]?.args).toMatchObject({
      p_trip_type: "local",
      p_package_tier: "8hr_80km",
      p_destination_city_id: null,
      p_destination_location_id: null,
      p_destination_address: null,
      p_route_distance_km: null,
      p_route_estimated_duration_hours: null,
      p_rental_distance_km: null,
      p_rental_duration_hours: null,
    });
  });

  it("prices airport requests from the server route without requiring browser duration", async () => {
    const airportLocationId = "00000000-0000-4000-8000-000000000099";
    const resolver = vi.fn().mockResolvedValue({
      distanceKm: 12.4,
      durationHours: 0.6,
      destinationAirportLocationId: airportLocationId,
    });
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const airportRequest = {
      ...quotePayload,
      tripType: "airport_transfer",
      packageTier: "airport_transfer",
      originLocationId: undefined,
      destinationLocationId: undefined,
    };
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(airportRequest),
      }),
      database,
      resolver,
    );
    expect(response.status).toBe(422);
    expect(resolver).toHaveBeenCalledOnce();
    expect(rpcCalls[0]?.args).toMatchObject({
      p_route_distance_km: 12.4,
      p_route_estimated_duration_hours: 0.81,
      p_rental_distance_km: 12.4,
      p_rental_duration_hours: null,
      p_destination_location_id: airportLocationId,
    });
  });

  it("keeps route ETA informational and never passes it as contracted rental duration", async () => {
    const routeA = vi.fn().mockResolvedValue({ distanceKm: 12.4, durationHours: 0.3 });
    const routeB = vi.fn().mockResolvedValue({ distanceKm: 12.4, durationHours: 6.5 });
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const send = (resolver: typeof routeA) =>
      handleCreateQuote(
        new Request("https://site.test/api/v1/quotes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(quotePayload),
        }),
        database,
        resolver,
      );
    await send(routeA);
    await send(routeB);

    expect(rpcCalls[0]?.args).toMatchObject({
      p_route_distance_km: 12.4,
      p_rental_distance_km: 12.4,
      p_rental_duration_hours: null,
    });
    expect(rpcCalls[1]?.args).toMatchObject({
      p_route_distance_km: 12.4,
      p_route_estimated_duration_hours: expect.any(Number),
      p_rental_distance_km: 12.4,
      p_rental_duration_hours: null,
    });
    expect(rpcCalls[0]?.args["p_rental_distance_km"]).toBe(
      rpcCalls[1]?.args["p_rental_distance_km"],
    );
    expect(rpcCalls[0]?.args["p_rental_duration_hours"]).toBe(
      rpcCalls[1]?.args["p_rental_duration_hours"],
    );
    expect(rpcCalls[0]?.args["p_route_estimated_duration_hours"]).not.toBe(
      rpcCalls[1]?.args["p_route_estimated_duration_hours"],
    );
  });

  it("maps unavailable online pricing to its stable error code", async () => {
    const { database, calls, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(quotePayload),
      }),
      database,
      routeResolver,
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "online_pricing_unavailable" } });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0]?.name).toBe("create_booking_quote_from_addresses");
    expect(calls.some((call) => call.from === "quotes")).toBe(false);
  });

  it("does not trust browser coordinates or route metrics and only passes server route metrics", async () => {
    const resolver = vi.fn().mockResolvedValue({ distanceKm: 31.25, durationHours: 1.2 });
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(
            Object.entries(quotePayload).filter(
              ([key]) => key !== "rentalDistanceKm" && key !== "rentalDurationHours",
            ),
          ),
          tripType: "outstation",
          packageTier: "outstation",
        }),
      }),
      database,
      resolver,
    );
    expect(response.status).toBe(422);
    expect(resolver).toHaveBeenCalledWith(
      expect.objectContaining({ originAddress: quotePayload.originAddress }),
      database,
    );
    expect(rpcCalls[0]?.args).toMatchObject({
      p_route_distance_km: 31.25,
      p_route_estimated_duration_hours: 1.62,
    });
    expect(rpcCalls[0]?.args).not.toHaveProperty("p_estimated_duration_hours");
  });

  it("allows an India-wide outstation destination without a destination city or catalog location", async () => {
    const resolver = vi.fn().mockResolvedValue({ distanceKm: 280, durationHours: 4 });
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const outstationRequest = {
      ...quotePayload,
      tripType: "outstation",
      packageTier: "outstation",
      destinationCityId: undefined,
      destinationLocationId: undefined,
    };

    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(outstationRequest),
      }),
      database,
      resolver,
    );

    expect(response.status).toBe(422);
    expect(resolver).toHaveBeenCalledWith(
      expect.objectContaining({
        tripType: "outstation",
        originCityId: quotePayload.originCityId,
        destinationAddress: quotePayload.destinationAddress,
      }),
      database,
    );
    const routeInput = resolver.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(routeInput).not.toHaveProperty("destinationCityId");
    expect(rpcCalls[0]?.args).toMatchObject({
      p_destination_city_id: null,
      p_destination_location_id: null,
      p_route_distance_km: 280,
    });
  });

  it("shows a temporary service error when address validation infrastructure fails", async () => {
    const resolver = vi.fn().mockRejectedValue(new Error("private provider detail"));
    const { database, calls, rpcCalls } = makeDatabase();
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...quotePayload,
          originLocationId: undefined,
          destinationLocationId: undefined,
        }),
      }),
      database,
      resolver,
    );
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toMatchObject({ error: { code: "online_pricing_unavailable" } });
    expect(JSON.stringify(body)).not.toContain("private provider detail");
    expect(rpcCalls).toHaveLength(0);
    expect(calls.some((call) => call.from === "quotes")).toBe(false);
  });

  it("labels only a confirmed address mismatch as invalid location", async () => {
    const resolver = vi.fn().mockRejectedValue(new RouteResolutionError("invalid_location"));
    const { database, calls, rpcCalls } = makeDatabase();
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...quotePayload,
          originLocationId: undefined,
          destinationLocationId: undefined,
        }),
      }),
      database,
      resolver,
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_location" } });
    expect(rpcCalls).toHaveLength(0);
    expect(calls.some((call) => call.from === "quotes")).toBe(false);
  });

  it("does not fall back to the legacy route-based RPC when model pricing is unavailable", async () => {
    const { database, rpcCalls } = makeDatabase({
      rpc: async (name) =>
        name === "create_booking_quote_from_addresses"
          ? {
              data: null,
              error: { code: "PGRST202", message: "Function not found in schema cache" },
            }
          : {
              data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }],
              error: null,
            },
    });
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(quotePayload),
      }),
      database,
      routeResolver,
    );

    expect(response.status).toBe(503);
    expect(rpcCalls.map((call) => call.name)).toEqual(["create_booking_quote_from_addresses"]);
    expect(rpcCalls[0]?.args).toMatchObject({
      p_rental_distance_km: 12.4,
      p_rental_duration_hours: null,
    });
  });

  it("does not create a quote when the server route estimate is unavailable", async () => {
    const resolver = vi.fn().mockRejectedValue(new Error("route preview unavailable"));
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(quotePayload),
      }),
      database,
      resolver,
    );
    expect(response.status).toBe(503);
    expect(rpcCalls).toHaveLength(0);
  });

  it("uses server route ETA as the airport transfer duration input", async () => {
    const resolver = vi.fn().mockResolvedValue({ distanceKm: 12.4, durationHours: 0.6 });
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "ONLINE_PRICING_UNAVAILABLE" }], error: null }),
    });
    const airportRequest = {
      ...quotePayload,
      tripType: "airport_transfer",
      packageTier: "airport_transfer",
    };
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(airportRequest),
      }),
      database,
      resolver,
    );
    expect(response.status).toBe(422);
    expect(rpcCalls[0]?.args).toMatchObject({
      p_route_estimated_duration_hours: 0.81,
      p_rental_duration_hours: null,
      p_rental_distance_km: 12.4,
    });
  });

  it("does not claim custom-address quote success before the migration is installed", async () => {
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({
        data: null,
        error: { code: "PGRST202", message: "Function not found in schema cache" },
      }),
    });
    const response = await handleCreateQuote(
      new Request("https://site.test/api/v1/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...quotePayload,
          originLocationId: undefined,
          destinationLocationId: undefined,
        }),
      }),
      database,
      routeResolver,
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { code: "online_pricing_unavailable" },
    });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0]?.name).toBe("create_booking_quote_from_addresses");
  });
});

describe("booking endpoint", () => {
  it("creates a pending booking from a quote and reuses the same idempotent result", async () => {
    const paymentSecret = "booking-token-test-secret";
    vi.stubEnv("RAZORPAY_KEY_SECRET", paymentSecret);
    const { database, rpcCalls } = makeDatabase({
      rpc: async () => ({
        data: [
          {
            result_status: "CREATED",
            booking: {
              id: "booking-1",
              status: "payment_pending",
              paymentStatus: "pending",
              total: 1180,
            },
          },
        ],
        error: null,
      }),
    });
    const response = await handleCreateBooking(
      new Request("https://site.test/api/v1/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "retry-key-123" },
        body: JSON.stringify(bookingPayload),
      }),
      database,
    );
    expect(response.status).toBe(201);
    const createdBody = (await response.json()) as { booking: { paymentAccessToken: string } };
    expect(createdBody).toMatchObject({
      replayed: false,
      booking: { status: "payment_pending", paymentStatus: "pending", total: 1180 },
    });
    expect(createdBody.booking.paymentAccessToken).toBe(
      createBookingPaymentToken("booking-1", paymentSecret),
    );
    expect(JSON.stringify(createdBody)).not.toContain(paymentSecret);
    expect(rpcCalls[0]?.name).toBe("create_booking_from_quote");
    expect(rpcCalls[0]?.args).not.toHaveProperty("amount");
    expect(rpcCalls[0]?.args["p_email"]).toBe("guest@example.com");

    const replayDatabase = makeDatabase({
      rpc: async () => ({
        data: [
          { result_status: "REPLAYED", booking: { id: "booking-1", status: "payment_pending" } },
        ],
        error: null,
      }),
    });
    const replay = await handleCreateBooking(
      new Request("https://site.test/api/v1/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "retry-key-123" },
        body: JSON.stringify(bookingPayload),
      }),
      replayDatabase.database,
    );
    expect(replay.status).toBe(200);
    const replayBody = (await replay.json()) as { booking: { paymentAccessToken: string } };
    expect(replayBody).toMatchObject({ replayed: true, booking: { id: "booking-1" } });
    expect(replayBody.booking.paymentAccessToken).toBe(createdBody.booking.paymentAccessToken);
  });

  it("rejects caller-supplied pricing and maps expired quote responses", async () => {
    const database = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "QUOTE_EXPIRED" }], error: null }),
    });
    const manipulated = await handleCreateBooking(
      new Request("https://site.test/api/v1/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "retry-key-123" },
        body: JSON.stringify({ ...bookingPayload, totalAmount: 1 }),
      }),
      database.database,
    );
    expect(manipulated.status).toBe(400);
    expect(database.rpcCalls).toHaveLength(0);

    const expired = await handleCreateBooking(
      new Request("https://site.test/api/v1/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "retry-key-123" },
        body: JSON.stringify(bookingPayload),
      }),
      database.database,
    );
    expect(expired.status).toBe(409);
    expect(await expired.json()).toMatchObject({ error: { code: "quote_expired" } });
  });

  it("rejects a reused key with a different request", async () => {
    const { database } = makeDatabase({
      rpc: async () => ({ data: [{ result_status: "IDEMPOTENCY_CONFLICT" }], error: null }),
    });
    const response = await handleCreateBooking(
      new Request("https://site.test/api/v1/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "retry-key-123" },
        body: JSON.stringify(bookingPayload),
      }),
      database,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "idempotency_conflict" } });
  });
});

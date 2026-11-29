import { describe, expect, it, vi } from "vitest";
import {
  fetchBookingCatalog,
  isLocalCatalogMockEnabled,
  loadCityLocations,
  loadSupportedCities,
} from "@/lib/booking-catalog";
import { cityDisplayName } from "@/lib/booking-selection";

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("booking catalog loaders", () => {
  it("uses local Mumbai catalog data only with the development-only opt-in", async () => {
    expect(isLocalCatalogMockEnabled(false, "true")).toBe(false);
    expect(isLocalCatalogMockEnabled(true, "false")).toBe(false);
    expect(isLocalCatalogMockEnabled(true, "true")).toBe(true);

    vi.stubEnv("VITE_LOCAL_CATALOG_MOCK", "true");
    try {
      const networkFetch = vi.fn<typeof fetch>(() => {
        throw new Error("The mock catalog test must not make a network request.");
      });
      const countries = await fetchBookingCatalog(
        "/api/v1/catalog/countries",
        undefined,
        networkFetch,
      );
      const body = (await countries.json()) as {
        data: { id: string; name: string }[];
        local_test_only: boolean;
      };
      expect(countries.headers.get("x-dc-cabs-local-catalog-mock")).toBe("true");
      expect(body.local_test_only).toBe(true);
      expect(body.data[0]).toMatchObject({ id: "local-india", name: "India" });
      expect(networkFetch).not.toHaveBeenCalled();

      const cities = await fetchBookingCatalog(
        "/api/v1/catalog/cities?country_id=local-india",
        undefined,
        networkFetch,
      );
      const cityBody = (await cities.json()) as {
        data: { id: string; name: string; timezone: string }[];
      };
      expect(cityBody.data[0]).toMatchObject({
        id: "local-mumbai",
        name: "Mumbai",
        timezone: "Asia/Kolkata",
      });
      const supportedCities = await loadSupportedCities();
      const displayedCityNames = supportedCities.map(cityDisplayName);
      expect(displayedCityNames.slice(0, 5)).toEqual([
        "Mumbai",
        "Delhi",
        "Bangalore",
        "Ahmedabad",
        "Pune",
      ]);
      expect(displayedCityNames.slice(5)).toEqual(
        [...displayedCityNames.slice(5)].sort((a, b) => a.localeCompare(b, "en")),
      );
      expect(displayedCityNames).toContain("Kolkata");
      expect(displayedCityNames).toContain("Visakhapatnam");

      const categories = await fetchBookingCatalog(
        "/api/v1/catalog/vehicle-categories?city_id=local-mumbai",
        undefined,
        networkFetch,
      );
      const categoryRows = (await categories.json()) as {
        data: { vehicle_categories: { name: string; passenger_capacity: number } }[];
      };
      expect(categoryRows.data.map((row) => row.vehicle_categories.name)).toEqual([
        "Sedan",
        "SUV",
        "Premium SUV",
        "Innova Hycross / Maruti Suzuki Invicto",
        "Exclusive SUV",
        "Premium Sedan",
        "Luxury Sedan",
        "Luxury Van",
        "Group / Coach",
      ]);
      expect(categoryRows.data[0]?.vehicle_categories.passenger_capacity).toBe(4);
      expect(categoryRows.data.at(-1)?.vehicle_categories.passenger_capacity).toBe(45);

      const delhiCategories = await fetchBookingCatalog(
        "/api/v1/catalog/vehicle-categories?city_id=local-city-delhi",
        undefined,
        networkFetch,
      );
      const delhiCategoryRows = (await delhiCategories.json()) as {
        data: { vehicle_categories: { name: string } }[];
      };
      expect(delhiCategoryRows.data.map((row) => row.vehicle_categories.name)).toEqual(
        categoryRows.data.map((row) => row.vehicle_categories.name),
      );

      const locations = await fetchBookingCatalog(
        "/api/v1/catalog/locations?city_id=local-mumbai",
        undefined,
        networkFetch,
      );
      expect(await locations.json()).toMatchObject({
        data: expect.arrayContaining([
          expect.objectContaining({
            name: "Bandra Kurla Complex (BKC)",
            latitude: 19.067115,
            longitude: 72.865725,
          }),
          expect.objectContaining({
            name: "Mumbai Airport Terminal 1",
            latitude: 19.092617,
            longitude: 72.855744,
          }),
        ]),
      });
      expect(networkFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("loads only cities returned by the active country and city catalog endpoints", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        response({ data: [{ id: "india-country", iso2: "IN", name: "India" }] }),
      )
      .mockResolvedValueOnce(
        response({ data: [{ id: "mumbai-city", name: "Mumbai", timezone: "Asia/Kolkata" }] }),
      );

    await expect(loadSupportedCities(fetcher)).resolves.toEqual([
      { id: "mumbai-city", name: "Mumbai", timezone: "Asia/Kolkata" },
    ]);
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/v1/catalog/countries",
      "/api/v1/catalog/cities?country_id=india-country",
    ]);
  });

  it("returns no cities when India has no active catalog entry", async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ data: [] }));
    await expect(loadSupportedCities(fetcher)).resolves.toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("treats malformed country catalog data as an error", async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ data: [{ id: "not-a-country" }] }));
    await expect(loadSupportedCities(fetcher)).rejects.toThrow(/catalog/i);
  });

  it("rejects city catalog rows without their authoritative timezone", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        response({ data: [{ id: "india-country", iso2: "IN", name: "India" }] }),
      )
      .mockResolvedValueOnce(response({ data: [{ id: "mumbai-city", name: "Mumbai" }] }));
    await expect(loadSupportedCities(fetcher)).rejects.toThrow(/catalog/i);
  });

  it.each([503, 200])(
    "surfaces city catalog failure or malformed response (status %s)",
    async (status) => {
      const fetcher = vi
        .fn()
        .mockResolvedValue(
          status === 503
            ? response({ error: { message: "Unavailable" } }, status)
            : response({ data: null }),
        );
      await expect(loadSupportedCities(fetcher)).rejects.toThrow(/catalog/i);
    },
  );

  it("does not fall back to locations when the city location catalog fails", async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ error: { message: "Unavailable" } }, 503));
    await expect(loadCityLocations("city-id", fetcher)).rejects.toThrow(/catalog/i);
  });
});

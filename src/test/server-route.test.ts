import { describe, expect, it, vi } from "vitest";
import { resolveServerRoute, RouteResolutionError } from "@/lib/server-route";
import type { BookingDatabase } from "@/lib/booking-api";

const city = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Mumbai",
  country_id: "00000000-0000-4000-8000-000000000010",
  countries: { iso2: "IN", is_active: true },
};

function cityDatabase(data: unknown = city, locations: unknown[] = []) {
  const calls: string[] = [];
  const database = {
    from(table: string) {
      calls.push(table);
      const builder: Record<string, unknown> = {};
      builder["select"] = () => builder;
      builder["eq"] = () => builder;
      builder["maybeSingle"] = async () => ({ data, error: null });
      builder["then"] = (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
        Promise.resolve({ data: table === "locations" ? locations : [], error: null }).then(
          resolve,
        );
      return builder;
    },
  };
  return { database: database as unknown as BookingDatabase, calls };
}

const input = {
  tripType: "local" as const,
  originCityId: city.id,
  originAddress: "Mumbai Airport Terminal 1",
  destinationCityId: city.id,
  destinationAddress: "BKC, Mumbai",
};

function geocodeBody(longitude: number) {
  return {
    features: [
      {
        properties: { city: "Mumbai", country: "India" },
        geometry: { coordinates: [longitude, 19.1] },
      },
    ],
  };
}

describe("server-side address routing", () => {
  it("geocodes addresses in the active selected city and builds route metrics server-side", async () => {
    const { database } = cityDatabase();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify(geocodeBody(72.85))))
      .mockResolvedValueOnce(new Response(JSON.stringify(geocodeBody(72.87))))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "Ok", routes: [{ distance: 12400, duration: 2200 }] })),
      );

    const result = await resolveServerRoute(input, database, fetcher);

    expect(result).toEqual({ distanceKm: 12.4, durationHours: 2200 / 3600 });
    const originQuery = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(originQuery.searchParams.get("q")).toBe("Mumbai Airport Terminal 1, Mumbai, India");
    const routeUrl = new URL(String(fetcher.mock.calls[2]?.[0]));
    expect(routeUrl.pathname).toContain("72.85,19.1;72.87,19.1");
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeDefined();
  });

  it("maps a geocoded airport to a real active airport catalog ID for fare validation", async () => {
    const airportId = "00000000-0000-4000-8000-000000000099";
    const airport = {
      id: airportId,
      city_id: city.id,
      kind: "airport",
      name: "Mumbai Airport Terminal 2",
      address: null,
      latitude: 19.097777,
      longitude: 72.874347,
    };
    const { database } = cityDatabase(city, [airport]);
    const photonResult = (feature: {
      name: string;
      coordinates: [number, number];
      osmKey?: string;
      osmValue?: string;
    }) =>
      new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                name: feature.name,
                city: "Mumbai",
                country: "India",
                ...(feature.osmKey ? { osm_key: feature.osmKey } : {}),
                ...(feature.osmValue ? { osm_value: feature.osmValue } : {}),
              },
              geometry: { coordinates: feature.coordinates },
            },
          ],
        }),
      );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(photonResult({ name: "Thakur Complex", coordinates: [72.872, 19.21] }))
      .mockResolvedValueOnce(
        photonResult({
          name: "Chhatrapati Shivaji Maharaj International Airport",
          coordinates: [72.874, 19.098],
          osmKey: "aeroway",
          osmValue: "aerodrome",
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "Ok", routes: [{ distance: 18000, duration: 2400 }] })),
      );

    await expect(
      resolveServerRoute(
        {
          ...input,
          tripType: "airport_transfer",
          originAddress: "Thakur Complex, Mumbai, India",
          destinationAddress: "Mumbai Airport, Mumbai, India",
        },
        database,
        fetcher,
      ),
    ).resolves.toMatchObject({
      distanceKm: 18,
      destinationAirportLocationId: airportId,
    });
  });

  it("rejects a geocoder result outside the selected city without requesting a route", async () => {
    const { database } = cityDatabase();
    const wrongCity = new Response(
      JSON.stringify({
        features: [
          {
            properties: { city: "Pune", country: "India" },
            geometry: { coordinates: [73.85, 18.52] },
          },
        ],
      }),
    );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(wrongCity.clone())
      .mockResolvedValueOnce(wrongCity.clone());

    await expect(resolveServerRoute(input, database, fetcher)).rejects.toMatchObject({
      failure: "invalid_location",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("accepts Delhi neighborhood results when Photon omits city and returns the exact city state", async () => {
    const delhi = { ...city, name: "Delhi" };
    const { database } = cityDatabase(delhi);
    const delhiInput = {
      ...input,
      originAddress: "New Rohtak Road, Delhi, Delhi, India",
      destinationAddress: "Wazirabad, Delhi, India",
    };
    const geocodeFeature = (coordinates: [number, number]) =>
      new Response(
        JSON.stringify({
          features: [
            {
              properties: { county: "North Delhi", state: "Delhi", country: "India" },
              geometry: { coordinates },
            },
          ],
        }),
      );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(geocodeFeature([77.1774173, 28.6639522]))
      .mockResolvedValueOnce(geocodeFeature([77.2212803, 28.7297608]))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "Ok", routes: [{ distance: 14195, duration: 1009 }] })),
      );

    await expect(resolveServerRoute(delhiInput, database, fetcher)).resolves.toEqual({
      distanceKm: 14.195,
      durationHours: 1009 / 3600,
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("geocodes an outstation destination anywhere in India without loading a destination city", async () => {
    const { database, calls } = cityDatabase();
    const indiaResult = (coordinates: [number, number]) =>
      new Response(
        JSON.stringify({
          features: [
            {
              properties: { city: "Jaipur", state: "Rajasthan", country: "India" },
              geometry: { coordinates },
            },
          ],
        }),
      );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify(geocodeBody(72.85))))
      .mockResolvedValueOnce(indiaResult([75.7873, 26.9124]))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ code: "Ok", routes: [{ distance: 280000, duration: 14400 }] }),
        ),
      );

    const outstationInput = {
      tripType: "outstation" as const,
      originCityId: city.id,
      originAddress: "Mumbai Airport Terminal 1",
      destinationAddress: "Jaipur, Rajasthan",
    };
    await expect(resolveServerRoute(outstationInput, database, fetcher)).resolves.toEqual({
      distanceKm: 280,
      durationHours: 4,
    });

    expect(calls).toEqual(["cities"]);
    expect(new URL(String(fetcher.mock.calls[1]?.[0])).searchParams.get("countrycode")).toBe("IN");
    expect(new URL(String(fetcher.mock.calls[1]?.[0])).searchParams.get("q")).toBe(
      "Jaipur, Rajasthan, India",
    );
  });

  it("rejects outstation geocoder results outside India", async () => {
    const { database } = cityDatabase();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify(geocodeBody(72.85))))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            features: [
              {
                properties: { city: "Karachi", country: "Pakistan" },
                geometry: { coordinates: [67.0099, 24.8615] },
              },
            ],
          }),
        ),
      );
    const outstationInput = {
      tripType: "outstation" as const,
      originCityId: city.id,
      originAddress: "Mumbai Airport Terminal 1",
      destinationAddress: "Karachi",
    };

    await expect(resolveServerRoute(outstationInput, database, fetcher)).rejects.toMatchObject({
      failure: "invalid_location",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not accept an entire state as a city match for a different service city", async () => {
    const { database } = cityDatabase();
    const stateOnly = new Response(
      JSON.stringify({
        features: [
          {
            properties: { county: "Pune", state: "Maharashtra", country: "India" },
            geometry: { coordinates: [73.85, 18.52] },
          },
        ],
      }),
    );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(stateOnly.clone())
      .mockResolvedValueOnce(stateOnly.clone());

    await expect(resolveServerRoute(input, database, fetcher)).rejects.toMatchObject({
      failure: "invalid_location",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("rejects inactive or non-Indian service cities before geocoding", async () => {
    const { database } = cityDatabase({ ...city, countries: { iso2: "US", is_active: true } });
    const fetcher = vi.fn<typeof fetch>();

    await expect(resolveServerRoute(input, database, fetcher)).rejects.toMatchObject({
      failure: "invalid_city",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("accepts Bengaluru results returned under the Bangalore alias", async () => {
    const bangalore = { ...city, name: "Bengaluru" };
    const { database } = cityDatabase(bangalore);
    const result = (coordinates: [number, number]) =>
      new Response(
        JSON.stringify({
          features: [
            { properties: { city: "Bangalore", country: "India" }, geometry: { coordinates } },
          ],
        }),
      );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(result([77.59, 12.97]))
      .mockResolvedValueOnce(result([77.62, 12.94]))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "Ok",
            routes: [{ distance: 9200, duration: 1800 }],
          }),
        ),
      );

    await expect(
      resolveServerRoute(
        {
          ...input,
          originAddress: "Indiranagar, Bengaluru",
          destinationAddress: "MG Road, Bangalore",
        },
        database,
        fetcher,
      ),
    ).resolves.toEqual({ distanceKm: 9.2, durationHours: 0.5 });
  });

  it("checks a bounded set of geocoder results for a selected-city match", async () => {
    const { database } = cityDatabase();
    const features = [
      { properties: { city: "Pune", country: "India" }, geometry: { coordinates: [73.85, 18.52] } },
      {
        properties: { city: "Mumbai", country: "India" },
        geometry: { coordinates: [72.87, 19.07] },
      },
    ];
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ features })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ features })))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "Ok",
            routes: [{ distance: 10000, duration: 1800 }],
          }),
        ),
      );

    await expect(resolveServerRoute(input, database, fetcher)).resolves.toMatchObject({
      distanceKm: 10,
    });
    expect(new URL(String(fetcher.mock.calls[0]?.[0])).searchParams.get("limit")).toBe("10");
  });

  it("classifies geocoder network failures as temporary service errors", async () => {
    const { database } = cityDatabase();
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"));

    await expect(resolveServerRoute(input, database, fetcher)).rejects.toBeInstanceOf(
      RouteResolutionError,
    );
    await expect(resolveServerRoute(input, database, fetcher)).rejects.toMatchObject({
      failure: "service_unavailable",
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhotonGeocodingProvider } from "@/lib/map/geocoding";

describe("Photon geocoding locale", () => {
  let originalFetch: typeof fetch;
  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("requests suggestions in the selected site language", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ features: [] }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await new PhotonGeocodingProvider("https://photon.example/api").search(
      "Mumbai airport",
      undefined,
      "zh-CN",
    );

    const requestUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(new URL(requestUrl).searchParams.get("lang")).toBe("zh");
    expect(new URL(requestUrl).searchParams.get("countrycode")).toBe("IN");
  });

  it("returns structured city and state context for geographic scoping", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            properties: {
              osm_id: 123,
              name: "Powai",
              city: "Mumbai",
              state: "Maharashtra",
              country: "India",
            },
            geometry: { coordinates: [72.9, 19.1] },
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const suggestions = await new PhotonGeocodingProvider("https://photon.example/api").search(
      "Powai, Mumbai, India",
    );

    expect(suggestions[0]).toMatchObject({
      name: "Powai",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
    });
  });

  it("keeps English as the provider default for existing callers", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ features: [] }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await new PhotonGeocodingProvider("https://photon.example/api").search("Mumbai airport");

    const requestUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(new URL(requestUrl).searchParams.get("lang")).toBe("en");
  });
});

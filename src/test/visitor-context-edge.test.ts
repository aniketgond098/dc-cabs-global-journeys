import { describe, expect, it } from "vitest";
import visitorContext from "../../netlify/edge-functions/visitor-context";

describe("Netlify visitor context endpoint", () => {
  it("returns only the visitor country code from trusted edge geolocation", async () => {
    const response = await visitorContext(new Request("https://dccab.in/api/v1/visitor-context"), {
      geo: { country: { code: "it" } },
    });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ countryCode: "IT" });
  });

  it("uses a null country when Netlify has no geolocation data", async () => {
    const response = await visitorContext(
      new Request("https://dccab.in/api/v1/visitor-context"),
      {},
    );
    expect(await response.json()).toEqual({ countryCode: null });
  });
});

import { describe, expect, it } from "vitest";
import {
  buildQuoteRequestPayload,
  hasUnsupportedIntermediateStops,
  validateRentalInputs,
} from "@/lib/booking-request";

describe("frontend booking request safeguards", () => {
  it("does not send browser route estimates to the fare API", () => {
    const payload = buildQuoteRequestPayload({
      tripType: "airport_transfer",
      packageTier: "airport_transfer",
      originCityId: "catalog-origin-city-id",
      originAddress: "Airport Terminal 1, Mumbai",
      originLocationId: "catalog-origin-id",
      destinationCityId: "catalog-city-id",
      destinationAddress: "Business District, Mumbai",
      destinationLocationId: "catalog-destination-id",
      pickupAt: "2026-12-01T05:30:00.000Z",
      vehicleCategoryId: "catalog-vehicle-id",
      passengerCount: 2,
      tripDays: 1,
    });

    expect(payload).toEqual({
      tripType: "airport_transfer",
      packageTier: "airport_transfer",
      originCityId: "catalog-origin-city-id",
      originAddress: "Airport Terminal 1, Mumbai",
      originLocationId: "catalog-origin-id",
      destinationCityId: "catalog-city-id",
      destinationAddress: "Business District, Mumbai",
      destinationLocationId: "catalog-destination-id",
      pickupAt: "2026-12-01T05:30:00.000Z",
      vehicleCategoryId: "catalog-vehicle-id",
      passengerCount: 2,
      tripDays: 1,
    });
    expect(payload).not.toHaveProperty("estimatedDistanceKm");
    expect(payload).not.toHaveProperty("estimatedDurationHours");
  });

  it("rejects any intermediate stops until the backend persists them", () => {
    expect(hasUnsupportedIntermediateStops([])).toBe(false);
    expect(hasUnsupportedIntermediateStops([{ id: "catalog-stop", bookable: true }])).toBe(true);
    expect(hasUnsupportedIntermediateStops([{ label: "Draft stop", bookable: false }])).toBe(true);
  });

  it("requires complete local rental distance and contracted hours", () => {
    expect(validateRentalInputs("local", "40", "4")).toEqual({ valid: true });
    expect(validateRentalInputs("local", "", "4").valid).toBe(false);
    expect(validateRentalInputs("local", "40", "3.99").valid).toBe(false);
    expect(validateRentalInputs("local", "not-a-number", "8").valid).toBe(false);
    expect(validateRentalInputs("local", "10000000", "8").valid).toBe(false);
  });

  it("requires airport contracted duration without using route ETA", () => {
    expect(validateRentalInputs("airport_transfer", "", "2")).toEqual({ valid: true });
    expect(validateRentalInputs("airport_transfer", "", "").valid).toBe(false);
  });

  it("does not require local rental inputs for outstation", () => {
    expect(validateRentalInputs("outstation", "", "")).toEqual({ valid: true });
  });
});

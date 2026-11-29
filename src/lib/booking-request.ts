export type ServerQuoteRequest = {
  tripType: string;
  packageTier: string;
  originCityId: string;
  originAddress: string;
  originLocationId?: string;
  destinationCityId: string;
  destinationAddress: string;
  destinationLocationId?: string;
  pickupAt: string;
  vehicleCategoryId: string;
  passengerCount: number;
  tripDays: number;
  /** Local rentals price the full declared hire itinerary, never the A-to-B map route. */
  rentalDistanceKm?: number;
  /** Contracted hire duration; driving ETA is display-only. */
  rentalDurationHours?: number;
};

export type RentalInputValidation = {
  valid: boolean;
  message?: string;
};

export function validateRentalInputs(
  tripType: string,
  distanceKm: string,
  durationHours: string,
): RentalInputValidation {
  const distance = distanceKm.trim() === "" ? Number.NaN : Number(distanceKm);
  const duration = durationHours.trim() === "" ? Number.NaN : Number(durationHours);

  if (tripType === "local") {
    if (!Number.isFinite(distance) || distance <= 0 || distance > 9_999_999.99) {
      return {
        valid: false,
        message:
          "Enter the full planned rental distance across the itinerary. The pickup-to-drop-off route estimate is not the billable rental distance.",
      };
    }
    if (!Number.isFinite(duration) || duration < 4 || duration > 9_999_999.99) {
      return {
        valid: false,
        message:
          "Enter the contracted rental duration of at least 4 hours. Map driving ETA is not used as rental time.",
      };
    }
  } else if (tripType === "airport_transfer") {
    if (!Number.isFinite(duration) || duration <= 0 || duration > 9_999_999.99) {
      return {
        valid: false,
        message:
          "Enter the planned paid airport-transfer duration. The map driving ETA is not used to calculate extra hours.",
      };
    }
  }

  return { valid: true };
}

/** Browser coordinates and route estimates are deliberately excluded. */
export function buildQuoteRequestPayload(input: ServerQuoteRequest): ServerQuoteRequest {
  return { ...input };
}

/** The booking API has no intermediate-stop persistence contract. */
export function hasUnsupportedIntermediateStops(stops: readonly unknown[]): boolean {
  return stops.length > 0;
}

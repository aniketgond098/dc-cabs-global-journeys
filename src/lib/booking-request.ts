export type ServerQuoteRequest = {
  tripType: string;
  packageTier: string;
  originCityId: string;
  originAddress: string;
  originLocationId?: string;
  destinationCityId?: string;
  destinationAddress?: string;
  destinationLocationId?: string;
  pickupAt: string;
  vehicleCategoryId: string;
  vehicleModel: string;
  passengerCount: number;
  tripDays: number;
  nightHaltCount: number;
};

export type RentalInputValidation = {
  valid: boolean;
  message?: string;
};

export function validateRentalInputs(
  _tripType: string,
  _distanceKm: string,
  _durationHours: string,
): RentalInputValidation {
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

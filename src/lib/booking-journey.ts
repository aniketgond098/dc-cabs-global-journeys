export type BookableJourneyLocation = {
  id?: string;
  cityId?: string;
  label?: string;
  bookable: boolean;
  source?: "catalog" | "geocoding" | "custom_address";
};

export function canContinueJourney({
  pickup,
  destination,
  destinationCity,
  pickupAt,
  categoriesError,
  pickupOnly = false,
}: {
  pickup: BookableJourneyLocation | null;
  destination: BookableJourneyLocation | null;
  destinationCity?: string;
  pickupAt: string;
  categoriesError: string;
  pickupOnly?: boolean;
}): boolean {
  return Boolean(
    pickup?.cityId &&
    pickup.label?.trim() &&
    (pickupOnly || destinationCity?.trim() || (destination?.cityId && destination.label?.trim())) &&
    pickupAt &&
    Date.parse(pickupAt) > Date.now() &&
    !categoriesError,
  );
}

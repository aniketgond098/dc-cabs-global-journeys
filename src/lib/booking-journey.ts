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
  pickupAt,
  categoriesError,
  pickupOnly = false,
}: {
  pickup: BookableJourneyLocation | null;
  destination: BookableJourneyLocation | null;
  pickupAt: string;
  categoriesError: string;
  pickupOnly?: boolean;
}): boolean {
  return Boolean(
    pickup?.cityId &&
    pickup.label?.trim() &&
    (pickupOnly || (destination?.cityId && destination.label?.trim())) &&
    pickupAt &&
    Date.parse(pickupAt) > Date.now() &&
    !categoriesError,
  );
}

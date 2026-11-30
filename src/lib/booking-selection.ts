import type { SupportedCity } from "./booking-catalog";
import type { Category } from "@/components/booking/vehicle-category";

const preferredCities = ["mumbai", "delhi", "bangalore", "ahmedabad", "pune"];

export function cityDisplayName(city: Pick<SupportedCity, "name">): string {
  return /^bengaluru$/i.test(city.name.trim()) ? "Bangalore" : city.name;
}

function preferredCityIndex(city: Pick<SupportedCity, "name">): number {
  const normalized = cityDisplayName(city).trim().toLowerCase();
  return preferredCities.indexOf(normalized);
}

export function orderSupportedCities(cities: SupportedCity[]): SupportedCity[] {
  return [...cities].sort((a, b) => {
    const aIndex = preferredCityIndex(a);
    const bIndex = preferredCityIndex(b);
    if (aIndex >= 0 || bIndex >= 0) {
      if (aIndex < 0) return 1;
      if (bIndex < 0) return -1;
      if (aIndex !== bIndex) return aIndex - bIndex;
    }
    return cityDisplayName(a).localeCompare(cityDisplayName(b), "en", {
      sensitivity: "base",
    });
  });
}

export function filterSupportedCities(cities: SupportedCity[], query: string): SupportedCity[] {
  const normalized = query.trim().toLocaleLowerCase("en");
  if (!normalized) return cities;
  return cities.filter((city) =>
    `${cityDisplayName(city)} ${city.name}`.toLocaleLowerCase("en").includes(normalized),
  );
}

export function cityHasApprovedOnlineRateCard(city: Pick<SupportedCity, "name"> | undefined) {
  // The selected city is only a prerequisite; the server determines whether
  // an approved rate exists for its exact model, trip type and package.
  return Boolean(city);
}

export function categoryFareAvailability(
  city: Pick<SupportedCity, "name"> | undefined,
  category: Category,
): string {
  if (!city) return "Select a city to check rate availability";
  if (category.pricing_type === "fixed" && category.models?.length) {
    const unavailableCount = category.models.filter(
      (model) => category.model_availability?.[model] === "unavailable",
    ).length;
    if (unavailableCount === category.models.length) {
      return "No approved rates for this vehicle in the selected city.";
    }
    if (unavailableCount > 0) return "Some models are unavailable in this city.";
  }
  return category.pricing_type === "price_on_request"
    ? "Model-specific rate checked after journey details"
    : category.pricing_type === "unclassified"
      ? "Rate availability checked after journey details"
      : "Server rate card · final fare after journey details";
}

export function canContinueRideSelection(input: {
  cityId: string;
  citiesLoading: boolean;
  citiesError: string;
  categories: Category[];
  categoriesLoading: boolean;
  categoriesError: string;
  selectedCategory: Category | null;
  passengers: number;
}): boolean {
  if (
    !input.cityId ||
    input.citiesLoading ||
    input.citiesError ||
    input.categoriesLoading ||
    input.categoriesError
  ) {
    return false;
  }
  if (input.categories.length === 0) return true;
  return Boolean(
    input.selectedCategory && input.passengers <= input.selectedCategory.passenger_capacity,
  );
}

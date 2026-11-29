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
  return city?.name.trim().toLocaleLowerCase("en") === "mumbai";
}

export function categoryFareAvailability(
  city: Pick<SupportedCity, "name"> | undefined,
  category: Category,
): string {
  if (category.pricing_type === "price_on_request") return "Custom quotation";
  if (category.pricing_type === "unclassified") return "Classification pending";
  if (!cityHasApprovedOnlineRateCard(city)) return "Custom quotation · rates not configured";
  return "Mumbai rate card · final fare after journey details";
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

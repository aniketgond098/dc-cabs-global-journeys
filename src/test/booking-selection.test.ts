import { describe, expect, it } from "vitest";
import {
  categoryFareAvailability,
  canContinueRideSelection,
  cityDisplayName,
  cityHasApprovedOnlineRateCard,
  filterSupportedCities,
  orderSupportedCities,
} from "@/lib/booking-selection";
import type { SupportedCity } from "@/lib/booking-catalog";
import type { Category } from "@/components/booking/vehicle-category";
import { hasAvailableCatalogModel } from "@/components/booking/vehicle-category";

const cities: SupportedCity[] = [
  { id: "c1", name: "Pune", timezone: "Asia/Kolkata" },
  { id: "c2", name: "Surat", timezone: "Asia/Kolkata" },
  { id: "c3", name: "Bengaluru", timezone: "Asia/Kolkata" },
  { id: "c4", name: "Ahmedabad", timezone: "Asia/Kolkata" },
  { id: "c5", name: "Mumbai", timezone: "Asia/Kolkata" },
  { id: "c6", name: "Delhi", timezone: "Asia/Kolkata" },
  { id: "c7", name: "Chennai", timezone: "Asia/Kolkata" },
];

const fixedCategory: Category = {
  id: "sedan",
  code: "SEDAN",
  name: "Sedan",
  passenger_capacity: 4,
  luggage_capacity: 2,
  models: ["Maruti Dzire"],
  pricing_type: "fixed",
};

describe("booking city and fare selection", () => {
  it("orders preferred supported cities first and the rest alphabetically", () => {
    expect(orderSupportedCities(cities).map((city) => cityDisplayName(city))).toEqual([
      "Mumbai",
      "Delhi",
      "Bangalore",
      "Ahmedabad",
      "Pune",
      "Chennai",
      "Surat",
    ]);
  });

  it("searches by displayed Bangalore alias and catalog name", () => {
    expect(filterSupportedCities(cities, "bangalore").map((city) => city.id)).toEqual(["c3"]);
    expect(filterSupportedCities(cities, "bengaluru").map((city) => city.id)).toEqual(["c3"]);
  });

  it("shows city-specific missing fixed rates before the customer continues", () => {
    expect(cityHasApprovedOnlineRateCard({ name: "Mumbai" })).toBe(true);
    expect(cityHasApprovedOnlineRateCard({ name: "Delhi" })).toBe(true);
    expect(categoryFareAvailability({ name: "Mumbai" }, fixedCategory)).toBe(
      "Server rate card · final fare after journey details",
    );
    const delhiCategory = {
      ...fixedCategory,
      model_availability: { "Maruti Dzire": "unavailable" as const },
    };
    expect(categoryFareAvailability({ name: "Delhi" }, delhiCategory)).toBe(
      "No approved rates for this vehicle in the selected city.",
    );
    expect(
      categoryFareAvailability(
        { name: "Delhi" },
        {
          ...delhiCategory,
          models: ["Maruti Dzire", "Honda City"],
          model_availability: { "Maruti Dzire": "available", "Honda City": "unavailable" },
        },
      ),
    ).toBe("Some models are unavailable in this city.");
  });

  it("allows a category with other available models while blocking a city-unavailable model", () => {
    const mixedAvailability: Category = {
      ...fixedCategory,
      pricing_type: "price_on_request",
      models: ["Toyota Fortuner", "Kia Carnival"],
      model_availability: {
        "Toyota Fortuner": "unavailable",
        "Kia Carnival": "price_on_request",
      },
    };
    expect(hasAvailableCatalogModel(mixedAvailability)).toBe(true);
    expect(
      hasAvailableCatalogModel({
        ...mixedAvailability,
        model_availability: {
          "Toyota Fortuner": "unavailable",
          "Kia Carnival": "unavailable",
        },
      }),
    ).toBe(false);
  });

  it("does not infer fare availability from a category name for unclassified pricing", () => {
    const unclassified = { ...fixedCategory, name: "Sedan", pricing_type: "unclassified" as const };
    expect(categoryFareAvailability({ name: "Mumbai" }, unclassified)).toBe(
      "Rate availability checked after journey details",
    );
  });

  it("allows a custom request to continue when the city has no active categories", () => {
    expect(
      canContinueRideSelection({
        cityId: "city-1",
        citiesLoading: false,
        citiesError: "",
        categories: [],
        categoriesLoading: false,
        categoriesError: "",
        selectedCategory: null,
        passengers: 2,
      }),
    ).toBe(true);
  });

  it("requires a fitting selected category whenever city categories exist", () => {
    const base = {
      cityId: "city-1",
      citiesLoading: false,
      citiesError: "",
      categories: [fixedCategory],
      categoriesLoading: false,
      categoriesError: "",
      passengers: 4,
    };
    expect(canContinueRideSelection({ ...base, selectedCategory: null })).toBe(false);
    expect(
      canContinueRideSelection({ ...base, selectedCategory: fixedCategory, passengers: 5 }),
    ).toBe(false);
    expect(canContinueRideSelection({ ...base, selectedCategory: fixedCategory })).toBe(true);
  });
});

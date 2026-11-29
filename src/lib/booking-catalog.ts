import type { CatalogLocation } from "@/components/booking/catalog-location-match";
import { orderSupportedCities } from "./booking-selection";

export type SupportedCity = { id: string; name: string; timezone: string };

const localMockCountry = {
  id: "local-india",
  iso2: "IN",
  iso3: "IND",
  name: "India",
  currency_code: "INR",
};
const localMockCity = {
  id: "local-mumbai",
  country_id: localMockCountry.id,
  region_id: null,
  name: "Mumbai",
  slug: "mumbai",
  timezone: "Asia/Kolkata",
};
// A local UI directory only; it does not assert vehicle availability or pricing.
const localMajorCityNames = [
  "Ahmedabad",
  "Agra",
  "Ajmer",
  "Aligarh",
  "Amritsar",
  "Asansol",
  "Aurangabad",
  "Bareilly",
  "Belagavi",
  "Bengaluru",
  "Bhilai",
  "Bhopal",
  "Bhubaneswar",
  "Bikaner",
  "Chandigarh",
  "Chennai",
  "Coimbatore",
  "Cuttack",
  "Dehradun",
  "Delhi",
  "Dhanbad",
  "Durgapur",
  "Faridabad",
  "Ghaziabad",
  "Gorakhpur",
  "Guntur",
  "Gurugram",
  "Guwahati",
  "Gwalior",
  "Hubballi",
  "Hyderabad",
  "Indore",
  "Jabalpur",
  "Jaipur",
  "Jammu",
  "Jamshedpur",
  "Jhansi",
  "Jodhpur",
  "Kanpur",
  "Kochi",
  "Kolkata",
  "Kozhikode",
  "Lucknow",
  "Ludhiana",
  "Madurai",
  "Mangaluru",
  "Meerut",
  "Mysuru",
  "Nagpur",
  "Nashik",
  "Noida",
  "Patna",
  "Pune",
  "Prayagraj",
  "Puducherry",
  "Raipur",
  "Rajkot",
  "Ranchi",
  "Rourkela",
  "Salem",
  "Shillong",
  "Shimla",
  "Siliguri",
  "Srinagar",
  "Surat",
  "Thane",
  "Thiruvananthapuram",
  "Tiruchirappalli",
  "Udaipur",
  "Vadodara",
  "Varanasi",
  "Vijayawada",
  "Visakhapatnam",
  "Warangal",
];
const localMockCities = [
  localMockCity,
  ...localMajorCityNames.map((name) => {
    const slug = name.toLowerCase().replaceAll(" ", "-");
    return {
      id: `local-city-${slug}`,
      country_id: localMockCountry.id,
      region_id: null,
      name,
      slug,
      timezone: "Asia/Kolkata",
    };
  }),
];
const localMockLocations: CatalogLocation[] = [
  {
    id: "local-mumbai-bkc",
    city_id: localMockCity.id,
    kind: "business_district",
    name: "Bandra Kurla Complex (BKC)",
    address: null,
    latitude: 19.067115,
    longitude: 72.865725,
  },
  {
    id: "local-mumbai-airport-t1",
    city_id: localMockCity.id,
    kind: "airport",
    name: "Mumbai Airport Terminal 1",
    address: null,
    latitude: 19.092617,
    longitude: 72.855744,
  },
  {
    id: "local-mumbai-airport-t2",
    city_id: localMockCity.id,
    kind: "airport",
    name: "Mumbai Airport Terminal 2",
    address: null,
    latitude: 19.097777,
    longitude: 72.874347,
  },
  {
    id: "local-mumbai-central",
    city_id: localMockCity.id,
    kind: "railway_station",
    name: "Mumbai Central",
    address: null,
    latitude: 18.969586,
    longitude: 72.819315,
  },
  {
    id: "local-mumbai-bandra-terminus",
    city_id: localMockCity.id,
    kind: "railway_station",
    name: "Bandra Terminus",
    address: null,
    latitude: 19.064672,
    longitude: 72.841661,
  },
  {
    id: "local-mumbai-colaba",
    city_id: localMockCity.id,
    kind: "landmark",
    name: "Colaba",
    address: null,
    latitude: 18.915091,
    longitude: 72.825969,
  },
];
const localMockCategories = [
  {
    id: "local-mumbai-sedan",
    code: "SEDAN",
    name: "Sedan",
    passenger_capacity: 4,
    luggage_capacity: 2,
    models: ["Maruti Dzire"],
    pricing_type: "fixed",
    display_order: 1,
  },
  {
    id: "local-mumbai-suv",
    code: "SUV",
    name: "SUV",
    passenger_capacity: 6,
    luggage_capacity: 4,
    models: ["Maruti Ertiga", "Kia Carens", "Honda City", "Maruti Ciaz"],
    pricing_type: "fixed",
    display_order: 2,
  },
  {
    id: "local-mumbai-premium-suv",
    code: "SUV_PREMIUM",
    name: "Premium SUV",
    passenger_capacity: 7,
    luggage_capacity: 4,
    models: ["Toyota Innova Crysta"],
    pricing_type: "fixed",
    display_order: 3,
  },
  {
    id: "local-mumbai-hycross-invicto",
    code: "MUMBAI_HYCROSS_INVICTO",
    name: "Innova Hycross / Maruti Suzuki Invicto",
    passenger_capacity: 7,
    luggage_capacity: 4,
    models: ["Toyota Innova Hycross", "Maruti Suzuki Invicto"],
    pricing_type: "price_on_request",
    display_order: 4,
  },
  {
    id: "local-mumbai-exclusive-suv",
    code: "MUMBAI_EXCLUSIVE_SUV",
    name: "Exclusive SUV",
    passenger_capacity: 7,
    luggage_capacity: 4,
    models: ["Toyota Fortuner", "Kia Carnival"],
    pricing_type: "price_on_request",
    display_order: 5,
  },
  {
    id: "local-mumbai-premium-sedan",
    code: "MUMBAI_PREMIUM_SEDAN",
    name: "Premium Sedan",
    passenger_capacity: 4,
    luggage_capacity: 3,
    models: ["Toyota Camry"],
    pricing_type: "price_on_request",
    display_order: 6,
  },
  {
    id: "local-mumbai-luxury-sedan",
    code: "MUMBAI_LUXURY_SEDAN",
    name: "Luxury Sedan",
    passenger_capacity: 4,
    luggage_capacity: 3,
    models: ["BMW 5 Series", "Audi A6", "Mercedes E-Class", "Mercedes S-Class", "BMW 7 Series"],
    pricing_type: "price_on_request",
    display_order: 7,
  },
  {
    id: "local-mumbai-luxury-van",
    code: "MUMBAI_LUXURY_VAN",
    name: "Luxury Van",
    passenger_capacity: 7,
    luggage_capacity: 6,
    models: ["Mercedes GLE 350", "Toyota Vellfire", "Mercedes V-Class"],
    pricing_type: "price_on_request",
    display_order: 8,
  },
  {
    id: "local-mumbai-group-coach",
    code: "MUMBAI_GROUP_COACH",
    name: "Group / Coach",
    passenger_capacity: 45,
    luggage_capacity: 45,
    models: [
      "Urbania 9 Seater",
      "Urbania 16 Seater",
      "35 Seater BharatBenz",
      "45 Seater BharatBenz",
      "45 Seater Volvo",
    ],
    pricing_type: "price_on_request",
    display_order: 9,
  },
];

export function isLocalCatalogMockEnabled(
  isDevelopment = import.meta.env.DEV,
  setting = import.meta.env["VITE_LOCAL_CATALOG_MOCK"],
) {
  return isDevelopment && setting === "true";
}

function localCatalogMockResponse(input: RequestInfo | URL): Response | null {
  const rawUrl = input instanceof Request ? input.url : String(input);
  let url: URL;
  try {
    url = new URL(rawUrl, "http://localhost");
  } catch {
    return null;
  }
  if (!url.pathname.startsWith("/api/v1/catalog/")) return null;

  const resource = url.pathname.slice("/api/v1/catalog/".length);
  let data: unknown;
  if (resource === "countries") {
    data = [localMockCountry];
  } else if (resource === "cities") {
    data = url.searchParams.get("country_id") === localMockCountry.id ? localMockCities : [];
  } else if (resource === "locations") {
    const cityId = url.searchParams.get("city_id");
    const search = url.searchParams.get("search")?.toLowerCase();
    if (cityId && cityId !== localMockCity.id) data = [];
    else if (search) {
      data = localMockLocations.filter((location) => location.name.toLowerCase().includes(search));
    } else data = localMockLocations;
  } else if (resource === "vehicle-categories") {
    const cityId = url.searchParams.get("city_id");
    const isKnownCity = localMockCities.some((city) => city.id === cityId);
    data = isKnownCity
      ? localMockCategories.map((category) => ({ vehicle_categories: category }))
      : [];
  } else {
    return new Response(JSON.stringify({ error: { code: "not_found" }, local_test_only: true }), {
      status: 404,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-dc-cabs-local-catalog-mock": "true",
      },
    });
  }

  return new Response(JSON.stringify({ data, local_test_only: true }), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-dc-cabs-local-catalog-mock": "true",
    },
  });
}

export async function fetchBookingCatalog(
  input: RequestInfo | URL,
  init?: RequestInit,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (isLocalCatalogMockEnabled()) {
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    if (method.toUpperCase() === "GET") {
      const mockResponse = localCatalogMockResponse(input);
      if (mockResponse) return mockResponse;
    }
  }
  return fetcher(input, init);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function loadSupportedCities(
  fetcher: typeof fetch = fetchBookingCatalog,
): Promise<SupportedCity[]> {
  const countriesResponse = await fetcher("/api/v1/catalog/countries");
  const countriesBody: unknown = await countriesResponse.json();
  if (!countriesResponse.ok || !isRecord(countriesBody) || !Array.isArray(countriesBody["data"])) {
    throw new Error("Supported cities could not be loaded from the DC Cabs catalog.");
  }
  const countryRows = countriesBody["data"];
  if (
    !countryRows.every(
      (country) =>
        isRecord(country) &&
        typeof country["id"] === "string" &&
        typeof country["iso2"] === "string" &&
        typeof country["name"] === "string",
    )
  ) {
    throw new Error("Supported cities could not be loaded from the DC Cabs catalog.");
  }
  const india = countryRows.find(
    (country): country is Record<string, unknown> =>
      isRecord(country) && typeof country["id"] === "string" && country["iso2"] === "IN",
  );
  if (!india) return [];

  const params = new URLSearchParams({ country_id: india["id"] as string });
  const citiesResponse = await fetcher(`/api/v1/catalog/cities?${params}`);
  const citiesBody: unknown = await citiesResponse.json();
  if (!citiesResponse.ok || !isRecord(citiesBody) || !Array.isArray(citiesBody["data"])) {
    throw new Error("Supported cities could not be loaded from the DC Cabs catalog.");
  }
  const cityRows = citiesBody["data"];
  if (
    !cityRows.every(
      (city) =>
        isRecord(city) &&
        typeof city["id"] === "string" &&
        typeof city["name"] === "string" &&
        typeof city["timezone"] === "string",
    )
  ) {
    throw new Error("Supported cities could not be loaded from the DC Cabs catalog.");
  }
  return orderSupportedCities(
    cityRows.map((city) => {
      const row = city as Record<string, unknown>;
      return {
        id: row["id"] as string,
        name: row["name"] as string,
        timezone: row["timezone"] as string,
      };
    }),
  );
}

export async function loadCityLocations(
  cityId: string,
  fetcher: typeof fetch = fetchBookingCatalog,
): Promise<CatalogLocation[]> {
  const params = new URLSearchParams({ city_id: cityId });
  const response = await fetcher(`/api/v1/catalog/locations?${params}`);
  const body: unknown = await response.json();
  if (!response.ok || !isRecord(body) || !Array.isArray(body["data"])) {
    throw new Error("DC Cabs locations could not be loaded from the catalog.");
  }
  const locations = body["data"];
  const isCatalogLocation = (location: unknown): location is CatalogLocation =>
    isRecord(location) &&
    typeof location["id"] === "string" &&
    typeof location["city_id"] === "string" &&
    typeof location["name"] === "string" &&
    (typeof location["address"] === "string" || location["address"] === null) &&
    (typeof location["latitude"] === "number" || location["latitude"] === null) &&
    (typeof location["longitude"] === "number" || location["longitude"] === null);
  if (!locations.every(isCatalogLocation)) {
    throw new Error("DC Cabs locations could not be loaded from the catalog.");
  }
  return locations;
}

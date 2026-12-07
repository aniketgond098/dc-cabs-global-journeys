import type { BookingDatabase } from "@/lib/booking-api";

type CityRow = {
  id: string;
  name: string;
  country_id: string;
  countries: { iso2: string; is_active: boolean } | { iso2: string; is_active: boolean }[];
};
type LocationRow = {
  id: string;
  city_id: string;
  kind?: string;
  name: string;
  address: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
};
type Coordinate = [number, number];
export type RouteResolutionFailure = "invalid_city" | "invalid_location" | "service_unavailable";
export class RouteResolutionError extends Error {
  constructor(readonly failure: RouteResolutionFailure) {
    super(failure);
    this.name = "RouteResolutionError";
  }
}

export type ServerRouteMetrics = {
  distanceKm: number;
  durationHours: number;
  originAirportLocationId?: string;
  destinationAirportLocationId?: string;
};
export type RouteResolutionInput = {
  tripType: "local" | "airport_transfer" | "outstation";
  originCityId: string;
  originLocationId?: string;
  originAddress: string;
  destinationCityId?: string;
  destinationLocationId?: string;
  destinationAddress: string;
};

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cityAliases(cityName: string): string[] {
  const normalized = normalize(cityName);
  if (normalized === "bengaluru" || normalized === "bangalore") {
    return ["bengaluru", "bangalore"];
  }
  if (normalized === "delhi" || normalized === "new delhi") {
    return ["delhi", "new delhi"];
  }
  if (normalized === "mumbai" || normalized === "bombay") {
    return ["mumbai", "bombay"];
  }
  return [normalized];
}

function cityContextMatches(cityName: string, ...parts: (string | undefined)[]): boolean {
  const context = normalize(parts.filter(Boolean).join(" "));
  return cityAliases(cityName).some(
    (alias) => context === alias || context.includes(`${alias} `) || context.includes(` ${alias}`),
  );
}

async function loadActiveCity(database: BookingDatabase, cityId: string): Promise<CityRow> {
  const { data, error } = await database
    .from("cities")
    .select("id,name,country_id,countries!inner(iso2,is_active)")
    .eq("id", cityId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new RouteResolutionError("service_unavailable");
  const city = data as unknown as CityRow | null;
  const country = Array.isArray(city?.countries) ? city.countries[0] : city?.countries;
  if (!city || !country?.is_active || country.iso2 !== "IN") {
    throw new RouteResolutionError("invalid_city");
  }
  return city;
}

async function geocodeAddress(
  address: string,
  city: CityRow,
  fetcher: typeof fetch,
): Promise<{ coordinates: Coordinate; isAirport: boolean }> {
  const normalizedAddress = normalize(address);
  const normalizedContext = address.split(",").slice(1).map(normalize);
  const cityAlreadyPresent = normalizedContext.some((part) =>
    cityAliases(city.name).some((alias) => part.includes(alias)),
  );
  const query = [
    address,
    cityAlreadyPresent ? null : city.name,
    normalizedAddress.includes("india") ? null : "India",
  ]
    .filter(Boolean)
    .join(", ");
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({
    q: query,
    // Search results can rank a neighboring locality first. Evaluate a bounded
    // set and choose only a result whose administrative context matches the
    // selected city.
    limit: "10",
    lang: "en",
    countrycode: "IN",
  }).toString();
  let body: {
    features?: {
      properties?: {
        city?: string;
        district?: string;
        state?: string;
        country?: string;
        osm_key?: string;
        osm_value?: string;
      };
      geometry?: { coordinates?: number[] };
    }[];
  };
  try {
    const response = await fetcher(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new RouteResolutionError("service_unavailable");
    body = (await response.json()) as typeof body;
  } catch {
    throw new RouteResolutionError("service_unavailable");
  }
  const matches = body.features?.filter((feature) => {
    const props = feature.properties;
    const coordinate = feature.geometry?.coordinates;
    const returnedCity = [props?.city, props?.district].filter(Boolean).join(" ");
    // Photon may omit `city` for neighborhoods and return only `state` (for
    // example, Wazirabad returns state=Delhi and county=North Delhi). Accept
    // that fallback only when the selected service-city name exactly matches
    // the returned state, so a state-wide result cannot stand in for Mumbai,
    // Bengaluru, or another city within a larger state.
    const cityMatchesState = cityContextMatches(city.name, props?.state);
    const returnedCityMatches = cityContextMatches(city.name, returnedCity);
    return (
      normalize(props?.country ?? "") === "india" &&
      (returnedCityMatches || cityMatchesState) &&
      Array.isArray(coordinate) &&
      coordinate.length === 2 &&
      coordinate.every(Number.isFinite)
    );
  });
  const requestedAirport = /\bairport\b/i.test(address);
  const match = requestedAirport
    ? (matches?.find((feature) => isAirportFeature(feature.properties)) ?? matches?.[0])
    : matches?.[0];
  const coordinates = match?.geometry?.coordinates;
  if (!coordinates) throw new RouteResolutionError("invalid_location");
  return {
    coordinates: [coordinates[0]!, coordinates[1]!],
    isAirport: isAirportFeature(match?.properties),
  };
}

function isAirportFeature(properties: { osm_key?: string; osm_value?: string } | undefined) {
  const key = normalize(properties?.osm_key ?? "");
  const value = normalize(properties?.osm_value ?? "");
  return key === "aeroway" && ["aerodrome", "terminal", "airport"].includes(value);
}

function distanceKm(first: Coordinate, second: Coordinate) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const [firstLon, firstLat] = first;
  const [secondLon, secondLat] = second;
  const latitudeDelta = radians(secondLat - firstLat);
  const longitudeDelta = radians(secondLon - firstLon);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(firstLat)) * Math.cos(radians(secondLat)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function findNearestAirportLocation(
  database: BookingDatabase,
  cityId: string,
  coordinates: Coordinate,
): Promise<string | undefined> {
  const { data, error } = await database
    .from("locations")
    .select("id,city_id,kind,name,address,latitude,longitude")
    .eq("city_id", cityId)
    .eq("kind", "airport")
    .eq("is_active", true);
  if (error) throw error;
  const airports = (data ?? []) as unknown as LocationRow[];
  let nearest: { id: string; distance: number } | undefined;
  for (const airport of airports) {
    if (airport.latitude === null || airport.longitude === null) continue;
    const longitude = Number(airport.longitude);
    const latitude = Number(airport.latitude);
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    const distance = distanceKm(coordinates, [longitude, latitude]);
    if (!nearest || distance < nearest.distance) nearest = { id: airport.id, distance };
  }
  return nearest?.id;
}

type ResolvedEndpoint = { coordinates: Coordinate; airportLocationId?: string };

async function geocodeIndianAddress(address: string, fetcher: typeof fetch): Promise<Coordinate> {
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({
    q: normalize(address).includes("india") ? address : `${address}, India`,
    limit: "5",
    lang: "en",
    countrycode: "IN",
  }).toString();
  let body: {
    features?: {
      properties?: { country?: string };
      geometry?: { coordinates?: number[] };
    }[];
  };
  try {
    const response = await fetcher(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new RouteResolutionError("service_unavailable");
    body = (await response.json()) as typeof body;
  } catch {
    throw new RouteResolutionError("service_unavailable");
  }
  const coordinates = body.features
    ?.filter((feature) => normalize(feature.properties?.country ?? "") === "india")
    .map((feature) => feature.geometry?.coordinates)
    .find(
      (point): point is number[] =>
        Array.isArray(point) && point.length === 2 && point.every(Number.isFinite),
    );
  if (!coordinates) throw new RouteResolutionError("invalid_location");
  return [coordinates[0]!, coordinates[1]!];
}

async function resolveEndpoint(
  database: BookingDatabase,
  city: CityRow,
  address: string,
  locationId: string | undefined,
  fetcher: typeof fetch,
): Promise<ResolvedEndpoint> {
  if (locationId) {
    const { data, error } = await database
      .from("locations")
      .select("id,city_id,kind,name,address,latitude,longitude")
      .eq("id", locationId)
      .eq("city_id", city.id)
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw new RouteResolutionError("service_unavailable");
    const location = data as unknown as LocationRow | null;
    if (!location) throw new RouteResolutionError("invalid_location");
    if (location.longitude !== null && location.latitude !== null) {
      const longitude = Number(location.longitude);
      const latitude = Number(location.latitude);
      if (Number.isFinite(longitude) && Number.isFinite(latitude)) {
        return {
          coordinates: [longitude, latitude],
          ...(location.kind === "airport" ? { airportLocationId: location.id } : {}),
        };
      }
    }
    const geocoded = await geocodeAddress(
      [location.name, location.address].filter(Boolean).join(", "),
      city,
      fetcher,
    );
    return {
      coordinates: geocoded.coordinates,
      ...(location.kind === "airport" ? { airportLocationId: location.id } : {}),
    };
  }
  const geocoded = await geocodeAddress(address, city, fetcher);
  const airportLocationId = geocoded.isAirport
    ? await findNearestAirportLocation(database, city.id, geocoded.coordinates)
    : undefined;
  return {
    coordinates: geocoded.coordinates,
    ...(airportLocationId ? { airportLocationId } : {}),
  };
}

export async function resolveServerRoute(
  input: RouteResolutionInput,
  database: BookingDatabase,
  fetcher: typeof fetch = fetch,
): Promise<ServerRouteMetrics> {
  if (input.originAddress.length > 500 || input.destinationAddress.length > 500) {
    throw new Error("Address exceeds the maximum supported length");
  }
  const originCity = await loadActiveCity(database, input.originCityId);
  const destinationCity =
    input.tripType === "outstation"
      ? null
      : await loadActiveCity(database, input.destinationCityId ?? input.originCityId);
  const [origin, destination] = await Promise.all([
    resolveEndpoint(database, originCity, input.originAddress, input.originLocationId, fetcher),
    input.tripType === "outstation"
      ? geocodeIndianAddress(input.destinationAddress, fetcher).then(
          (coordinates): ResolvedEndpoint => ({ coordinates }),
        )
      : resolveEndpoint(
          database,
          destinationCity!,
          input.destinationAddress,
          input.destinationLocationId,
          fetcher,
        ),
  ]);
  const routeUrl = `https://router.project-osrm.org/route/v1/driving/${origin.coordinates[0]},${origin.coordinates[1]};${destination.coordinates[0]},${destination.coordinates[1]}`;
  const url = new URL(routeUrl);
  url.search = new URLSearchParams({ overview: "false", steps: "false" }).toString();
  let response: Response;
  try {
    response = await fetcher(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new RouteResolutionError("service_unavailable");
  }
  let body: {
    code?: string;
    routes?: { distance?: number; duration?: number }[];
  };
  try {
    if (!response.ok) throw new RouteResolutionError("service_unavailable");
    body = (await response.json()) as typeof body;
  } catch {
    throw new RouteResolutionError("service_unavailable");
  }
  const route = body.routes?.[0];
  if (
    body.code !== "Ok" ||
    !route ||
    !Number.isFinite(route.distance) ||
    !Number.isFinite(route.duration) ||
    route.distance! < 0 ||
    route.duration! < 0
  ) {
    throw new RouteResolutionError("service_unavailable");
  }
  return {
    distanceKm: route.distance! / 1000,
    durationHours: route.duration! / 3600,
    ...(origin.airportLocationId ? { originAirportLocationId: origin.airportLocationId } : {}),
    ...(destination.airportLocationId
      ? { destinationAirportLocationId: destination.airportLocationId }
      : {}),
  };
}

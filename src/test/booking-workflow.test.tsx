import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/book";

vi.mock("@/components/booking/BookingRouteMap", () => ({
  BookingRouteMap: () => <div role="region" aria-label="Interactive route map" />,
}));

vi.mock("@/lib/map/geocoding", () => ({
  defaultGeocodingProvider: {
    search: vi.fn(async (query: string) => {
      if (/Bandra/i.test(query)) {
        return [{
          id: "geo-bkc",
          name: "Bandra Kurla Complex (BKC)",
          placeFormatted: "Mumbai, Maharashtra, India",
          city: "Mumbai",
          state: "Maharashtra",
          country: "India",
          coordinates: [72.865725, 19.067115] as [number, number],
        }];
      }
      if (/Terminal 1/i.test(query)) {
        return [{
          id: "geo-terminal-1",
          name: "Mumbai Airport Terminal 1",
          placeFormatted: "Mumbai, Maharashtra, India",
          city: "Mumbai",
          state: "Maharashtra",
          country: "India",
          coordinates: [72.855744, 19.092617] as [number, number],
        }];
      }
      return [];
    }),
  },
}));

const cityRows = [
  { id: "pune", name: "Pune", timezone: "Asia/Kolkata" },
  { id: "delhi", name: "Delhi", timezone: "Asia/Kolkata" },
  { id: "mumbai", name: "Mumbai", timezone: "Asia/Kolkata" },
];

const locations = [
  {
    id: "pickup-test",
    city_id: "mumbai",
    name: "Bandra Kurla Complex (BKC)",
    address: "Local test fixture · synthetic catalog location",
    latitude: 19.067115,
    longitude: 72.865725,
  },
  {
    id: "destination-test",
    city_id: "mumbai",
    name: "Mumbai Airport Terminal 1",
    address: "Local test fixture · synthetic catalog location",
    latitude: 19.092617,
    longitude: 72.855744,
  },
];

const vehicleCategory = {
  id: "category-sedan",
  code: "SEDAN",
  name: "Sedan",
  passenger_capacity: 4,
  luggage_capacity: 2,
  models: ["Maruti Dzire", "Honda City"],
  model_availability: {
    "Maruti Dzire": "unavailable" as const,
    "Honda City": "available" as const,
  },
  pricing_type: "fixed" as const,
};

function jsonResponse(data: unknown) {
  return new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("customer booking workflow", () => {
  it("runs the local Mumbai journey preview and never submits quote or booking requests", async () => {
    vi.stubEnv("VITE_LOCAL_CATALOG_MOCK", "true");
    const networkFetch = vi.fn<typeof fetch>(() => {
      throw new Error("The local mock workflow must not access a backend.");
    });
    vi.stubGlobal("fetch", networkFetch);

    try {
      const BookingPage = Route.options.component;
      if (!BookingPage) throw new Error("The booking route component is missing.");
      render(<BookingPage />);

      const cityInput = screen.getByRole("textbox", { name: "City" });
      fireEvent.focus(cityInput);
      fireEvent.click(await screen.findByRole("option", { name: "Mumbai" }));
      fireEvent.click(await screen.findByRole("button", { name: /^Sedan\b/ }));

      expect(await screen.findByRole("heading", { name: "Add your journey" })).toBeInTheDocument();
      expect(screen.queryByText("Choose the exact vehicle model")).toBeNull();
      expect(screen.queryByRole("combobox", { name: /vehicle model/i })).toBeNull();
      const packageHeading = await screen.findByText("Local rental package");
      const pickup = await screen.findByRole("combobox", { name: "From (Pickup)" });
      expect(
        Boolean(packageHeading.compareDocumentPosition(pickup) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true);
      expect(screen.getByText("Local Rental – 8 Hours / 80 KM")).toBeInTheDocument();
      expect(screen.queryByText("Local Rental – 4 Hours / 40 KM")).toBeNull();
      expect(screen.getByText(/For this pickup-only request/)).toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "To (Dropoff)" })).toBeNull();

      fireEvent.change(pickup, { target: { value: "Bandra Kurla Complex" } });
      fireEvent.click(await screen.findByRole("option", { name: /Bandra Kurla Complex/ }));

      const date = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      fireEvent.change(screen.getByLabelText(/Pickup date/), { target: { value: date } });
      fireEvent.change(screen.getByLabelText(/Pickup time/), { target: { value: "12:00" } });
      fireEvent.click(await screen.findByRole("button", { name: "Continue to fare" }));

      expect(await screen.findByRole("heading", { name: "Request your fare" })).toBeInTheDocument();
      expect(
        screen.getByText(/Local preview: no fare, enquiry, booking or payment request was sent/i),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Request fare" })).toBeNull();
      expect(networkFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("auto-opens journey planning after vehicle selection and preserves selections on back", async () => {
    const scrolledTargets: string[] = [];
    const originalScrollIntoView = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "scrollIntoView",
    );
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(function (this: HTMLElement) {
        scrolledTargets.push(this.id);
      }),
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "https://dccabs.test");
      if (url.pathname === "/api/v1/catalog/countries") {
        return jsonResponse([{ id: "india-test", iso2: "IN", name: "India" }]);
      }
      if (url.pathname === "/api/v1/catalog/cities") return jsonResponse(cityRows);
      if (url.pathname === "/api/v1/catalog/locations") return jsonResponse(locations);
      if (url.pathname === "/api/v1/catalog/vehicle-categories") {
        return jsonResponse([{ vehicle_categories: vehicleCategory }]);
      }
      throw new Error(`Unexpected fetch in isolated workflow test: ${url.pathname}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const BookingPage = Route.options.component;
      if (!BookingPage) throw new Error("The booking route component is missing.");
      render(<BookingPage />);

      const cityInput = await screen.findByRole("textbox", { name: "City" });
      fireEvent.focus(cityInput);
      const cityList = await screen.findByRole("listbox", { name: "Supported Indian cities" });
      const cityOptions = within(cityList).getAllByRole("option");
      expect(cityOptions.map((option) => option.textContent?.trim())).toEqual([
        "Mumbai",
        "Delhi",
        "Pune",
      ]);
      fireEvent.click(within(cityList).getByRole("option", { name: "Mumbai" }));

      expect(await screen.findByText("2 passengers")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Add one passenger" }));
      expect(screen.getByText("3 passengers")).toBeInTheDocument();

      fireEvent.click(await screen.findByRole("button", { name: /^Sedan\b/ }));
      expect(await screen.findByRole("heading", { name: "Add your journey" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Continue to journey" })).toBeNull();
      expect(screen.getByText(/Mumbai · 3 passengers · Sedan/)).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Interactive route map" })).toBeInTheDocument();
      await waitFor(() => expect(scrolledTargets).toContain("booking-step-1"));

      const pickupInput = screen.getByRole("combobox", { name: "From (Pickup)" });
      fireEvent.change(pickupInput, { target: { value: "Bandra Kurla Complex" } });
      fireEvent.click(await screen.findByRole("option", { name: /Bandra Kurla Complex \(BKC\)/ }));
      expect(pickupInput).toHaveValue("Bandra Kurla Complex (BKC)");
      expect(screen.queryByRole("combobox", { name: "To (Dropoff)" })).toBeNull();
      expect(screen.getByText("Local Rental – 8 Hours / 80 KM")).toBeInTheDocument();
      expect(screen.queryByText("Local Rental – 4 Hours / 40 KM")).toBeNull();

      fireEvent.change(screen.getByLabelText(/Pickup date/), { target: { value: "2027-01-01" } });
      fireEvent.change(screen.getByLabelText(/Pickup time/), { target: { value: "10:30" } });
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Continue to fare" })).toBeEnabled();
      });

      fireEvent.click(screen.getByRole("button", { name: "Edit ride selection" }));
      expect(await screen.findByRole("textbox", { name: "City" })).toHaveValue("Mumbai");
      await waitFor(() => expect(scrolledTargets).toContain("booking-step-0"));
      expect(screen.getByText("3 passengers")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Sedan\b/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      fireEvent.click(screen.getByRole("button", { name: /^Sedan\b/ }));
      await waitFor(() => expect(scrolledTargets).toHaveLength(3));
      expect(await screen.findByRole("combobox", { name: "From (Pickup)" })).toHaveValue(
        "Bandra Kurla Complex (BKC)",
      );
      expect(screen.getByLabelText(/Pickup date/)).toHaveValue("2027-01-01");
      expect(screen.getByLabelText(/Pickup time/)).toHaveValue("10:30");

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining("/api/v1/catalog/vehicle-categories?city_id=mumbai"),
          expect.objectContaining({ signal: expect.any(AbortSignal) }),
        );
      });
    } finally {
      if (originalScrollIntoView) {
        Object.defineProperty(
          HTMLElement.prototype,
          "scrollIntoView",
          originalScrollIntoView,
        );
      } else {
        delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
      }
    }
  });

  it("uses an outstation destination city input and sends the typed city for server validation", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "https://dccabs.test");
      if (url.pathname === "/api/v1/catalog/countries") {
        return jsonResponse([{ id: "india-test", iso2: "IN", name: "India" }]);
      }
      if (url.pathname === "/api/v1/catalog/cities") return jsonResponse(cityRows);
      if (url.pathname === "/api/v1/catalog/vehicle-categories") {
        return jsonResponse([{ vehicle_categories: vehicleCategory }]);
      }
      if (url.pathname === "/api/v1/quotes") {
        return new Response(JSON.stringify({ error: { code: "invalid_request" } }), {
          status: 422,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch in isolated workflow test: ${url.pathname}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const BookingPage = Route.options.component;
    if (!BookingPage) throw new Error("The booking route component is missing.");
    render(<BookingPage />);

    const cityInput = await screen.findByRole("textbox", { name: "City" });
    fireEvent.focus(cityInput);
    fireEvent.click(await screen.findByRole("option", { name: "Mumbai" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Sedan\b/ }));
    fireEvent.click(screen.getByRole("button", { name: "outstation" }));

    const destinationCity = screen.getByLabelText(/Destination\s+City/);
    fireEvent.change(destinationCity, { target: { value: "Jaipur" } });
    expect(screen.queryByRole("combobox", { name: "To (Dropoff)" })).toBeNull();

    const pickupInput = screen.getByRole("combobox", { name: "From (Pickup)" });
    fireEvent.change(pickupInput, { target: { value: "Bandra Kurla Complex" } });
    fireEvent.click(await screen.findByRole("option", { name: /Bandra Kurla Complex \(BKC\)/ }));
    fireEvent.change(screen.getByLabelText(/Pickup date/), { target: { value: "2027-01-01" } });
    fireEvent.change(screen.getByLabelText(/Pickup time/), { target: { value: "10:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to fare" }));
    fireEvent.click(await screen.findByRole("button", { name: "Request fare" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/quotes",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const quoteCall = fetchMock.mock.calls.find(([input]) => String(input) === "/api/v1/quotes");
    expect(quoteCall).toBeDefined();
    const payload = JSON.parse(String(quoteCall?.[1]?.body)) as Record<string, unknown>;
    expect(payload["destinationAddress"]).toBe("Jaipur, India");
    expect(payload["vehicleModel"]).toBe("Honda City");
    expect(payload).not.toHaveProperty("destinationCityId");
    expect(payload).not.toHaveProperty("destinationLocationId");
  });
});

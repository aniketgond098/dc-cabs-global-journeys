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
  models: ["Maruti Dzire"],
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
      fireEvent.click(screen.getByRole("button", { name: "Continue to journey" }));

      const packageHeading = await screen.findByText("Local rental package");
      const pickup = await screen.findByRole("combobox", { name: "From (Pickup)" });
      expect(
        Boolean(packageHeading.compareDocumentPosition(pickup) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true);
      const eightHourPackage = screen.getByRole("button", {
        name: "Local Rental – 8 Hours / 80 KM",
      });
      fireEvent.click(eightHourPackage);
      expect(screen.getByText(/For this pickup-only request/)).toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "To (Dropoff)" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Local Rental – 4 Hours / 40 KM" }));

      fireEvent.change(pickup, { target: { value: "Bandra Kurla Complex" } });
      fireEvent.click(await screen.findByRole("option", { name: /Bandra Kurla Complex/ }));
      const destination = screen.getByRole("combobox", { name: "To (Dropoff)" });
      fireEvent.change(destination, { target: { value: "Mumbai Airport Terminal 1" } });
      fireEvent.click(await screen.findByRole("option", { name: /Mumbai Airport Terminal 1/ }));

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

  it("selects catalog-backed ride details, opens journey planning, and preserves selections on back", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo");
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

    const passengerCount = await screen.findByText("2 passengers");
    expect(passengerCount).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add one passenger" }));
    expect(screen.getByText("3 passengers")).toBeInTheDocument();

    const categoryButton = await screen.findByRole("button", { name: /^Sedan\b/ });
    fireEvent.click(categoryButton);
    expect(categoryButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Add one passenger" }));
    fireEvent.click(screen.getByRole("button", { name: "Add one passenger" }));
    await waitFor(() => expect(categoryButton).toBeDisabled());
    expect(screen.getByRole("button", { name: "Continue to journey" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove one passenger" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove one passenger" }));
    fireEvent.click(categoryButton);
    expect(categoryButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Continue to journey" }));

    expect(await screen.findByRole("heading", { name: "Add your journey" })).toBeInTheDocument();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    expect(screen.getByText(/Mumbai · 3 passengers · Sedan/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Interactive route map" })).toBeInTheDocument();

    const pickupInput = screen.getByRole("combobox", { name: "From (Pickup)" });
    fireEvent.change(pickupInput, { target: { value: "Bandra Kurla Complex" } });
    fireEvent.click(await screen.findByRole("option", { name: /Bandra Kurla Complex \(BKC\)/ }));
    expect(pickupInput).toHaveValue("Bandra Kurla Complex (BKC)");

    const destinationInput = screen.getByRole("combobox", { name: "To (Dropoff)" });
    fireEvent.change(destinationInput, { target: { value: "Mumbai Airport Terminal 1" } });
    fireEvent.click(await screen.findByRole("option", { name: /Mumbai Airport Terminal 1/ }));
    expect(destinationInput).toHaveValue("Mumbai Airport Terminal 1");

    fireEvent.change(screen.getByLabelText(/Pickup date/), { target: { value: "2027-01-01" } });
    fireEvent.change(screen.getByLabelText(/Pickup time/), { target: { value: "10:30" } });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Continue to fare" })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit ride selection" }));
    expect(await screen.findByRole("textbox", { name: "City" })).toHaveValue("Mumbai");
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(2));
    expect(screen.getByText("3 passengers")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Sedan\b/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Continue to journey" }));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole("combobox", { name: "From (Pickup)" })).toHaveValue(
      "Bandra Kurla Complex (BKC)",
    );
    expect(screen.getByRole("combobox", { name: "To (Dropoff)" })).toHaveValue(
      "Mumbai Airport Terminal 1",
    );
    expect(screen.getByLabelText(/Pickup date/)).toHaveValue("2027-01-01");
    expect(screen.getByLabelText(/Pickup time/)).toHaveValue("10:30");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/catalog/vehicle-categories?city_id=mumbai"),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });
});

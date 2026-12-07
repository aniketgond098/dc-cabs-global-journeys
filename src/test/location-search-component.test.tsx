import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mumbaiSuggestion = {
  id: "mumbai-powai",
  name: "Powai",
  placeFormatted: "Mumbai, Maharashtra, India",
  city: "Mumbai",
  state: "Maharashtra",
  country: "India",
  coordinates: [72.9052, 19.1176] as [number, number],
};
const delhiSuggestion = {
  id: "delhi-connaught-place",
  name: "Connaught Place",
  placeFormatted: "New Delhi, Delhi, India",
  city: "New Delhi",
  state: "Delhi",
  country: "India",
  coordinates: [77.2197, 28.6315] as [number, number],
};
const puneSuggestion = {
  id: "pune-place",
  name: "Pune Station",
  placeFormatted: "Pune, Maharashtra, India",
  city: "Pune",
  state: "Maharashtra",
  country: "India",
  coordinates: [73.874, 18.528] as [number, number],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function renderLocationSearch({
  scope = "selected_city",
  suggestions = [mumbaiSuggestion],
} = {}) {
  vi.resetModules();
  const { LocationSearch } = await import("@/components/booking/LocationSearch");
  const onChange = vi.fn();
  const provider = { search: vi.fn().mockResolvedValue(suggestions) };
  render(
    <LocationSearch
      label="Destination"
      value={null}
      onChange={onChange}
      cityName="Mumbai"
      cityId="mumbai-city-id"
      searchScope={scope as "selected_city" | "india"}
      geocodingProvider={provider}
    />,
  );
  const input = screen.getByRole("combobox", { name: "Destination" });
  fireEvent.change(input, { target: { value: "Powai" } });
  await waitFor(() => expect(provider.search).toHaveBeenCalledOnce());
  return { input, onChange, provider };
}

describe("LocationSearch geographic suggestions", () => {
  it("suggests in-city places without catalog-only location IDs or labels", async () => {
    const { input, onChange, provider } = await renderLocationSearch();
    await screen.findByText("Mumbai, Maharashtra, India");
    fireEvent.click(screen.getByRole("option", { name: /Powai Mumbai/ }));

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cityId: "mumbai-city-id",
        label: "Powai",
        context: "Mumbai, Maharashtra, India",
        coordinates: [72.9052, 19.1176],
        bookable: false,
        source: "geocoding",
      }),
    );
    expect(onChange.mock.lastCall?.[0]).not.toHaveProperty("id");
    expect(input).toHaveValue("Powai");
    expect(screen.queryByText(/DC Cabs location/i)).not.toBeInTheDocument();
    expect(provider.search).toHaveBeenCalledWith(
      expect.stringContaining("Mumbai, India"),
      expect.any(AbortSignal),
      expect.any(String),
      "IN",
    );
  });

  it("does not show another city's result in the selected-city search", async () => {
    const { input } = await renderLocationSearch({ suggestions: [puneSuggestion] });
    expect(
      await screen.findByText(/No matching places found in the selected city/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Pune Station/ })).not.toBeInTheDocument();
    expect(input).toHaveValue("Powai");
  });

  it("accepts Mumbai locations returned with the Bombay alias", async () => {
    await renderLocationSearch({
      suggestions: [
        {
          ...mumbaiSuggestion,
          city: "Bombay",
          placeFormatted: "Bombay, Maharashtra, India",
        },
      ],
    });

    expect(await screen.findByRole("option", { name: /Powai Bombay/ })).toBeInTheDocument();
  });

  it("searches India-wide for an outstation destination", async () => {
    const { onChange, provider } = await renderLocationSearch({
      scope: "india",
      suggestions: [delhiSuggestion],
    });
    fireEvent.click(await screen.findByRole("option", { name: /Connaught Place/ }));

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cityId: "mumbai-city-id",
        label: "Connaught Place",
        source: "geocoding",
      }),
    );
    expect(onChange.mock.lastCall?.[0]).not.toHaveProperty("id");
    expect(provider.search).toHaveBeenCalledWith(
      expect.stringContaining(", India"),
      expect.any(AbortSignal),
      expect.any(String),
      "IN",
    );
  });

  it("allows a typed address without inventing catalog identity or coordinates", async () => {
    const { onChange } = await renderLocationSearch({ suggestions: [] });
    fireEvent.click(await screen.findByRole("option", { name: /Use “Powai” as an address/i }));

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cityId: "mumbai-city-id",
        label: "Powai",
        source: "custom_address",
        bookable: false,
        coordinates: null,
      }),
    );
    expect(onChange.mock.lastCall?.[0]).not.toHaveProperty("id");
  });

  it("shows a temporary search error and allows retry", async () => {
    const { LocationSearch } = await import("@/components/booking/LocationSearch");
    const provider = { search: vi.fn().mockRejectedValue(new TypeError("network failure")) };
    render(
      <LocationSearch
        label="Destination"
        value={null}
        onChange={vi.fn()}
        cityName="Mumbai"
        cityId="mumbai-city-id"
        geocodingProvider={provider}
      />,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Destination" }), {
      target: { value: "Powai" },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Place search is temporarily unavailable/i,
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(provider.search).toHaveBeenCalledTimes(2));
  });
});

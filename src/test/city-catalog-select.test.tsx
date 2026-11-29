import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CityCatalogSelect } from "@/components/booking/CityCatalogSelect";
import type { SupportedCity } from "@/lib/booking-catalog";

const cities: SupportedCity[] = [
  { id: "mumbai-id", name: "Mumbai", timezone: "Asia/Kolkata" },
  { id: "bengaluru-id", name: "Bengaluru", timezone: "Asia/Kolkata" },
];

describe("CityCatalogSelect", () => {
  it("searches supported cities, presents the Bangalore label and returns the catalog ID", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <CityCatalogSelect
        cities={cities}
        selectedCityId=""
        loading={false}
        error=""
        onRetry={() => {}}
        onSelect={onSelect}
      />,
    );

    const input = screen.getByRole("searchbox", { name: "City" });
    fireEvent.change(input, { target: { value: "bangalore" } });
    fireEvent.click(screen.getByRole("option", { name: "Bangalore" }));

    expect(onSelect).toHaveBeenCalledWith("bengaluru-id");
    rerender(
      <CityCatalogSelect
        cities={cities}
        selectedCityId="bengaluru-id"
        loading={false}
        error=""
        onRetry={() => {}}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByRole("searchbox", { name: "City" })).toHaveValue("Bangalore");
  });

  it("shows retryable catalog errors without presenting fake city options", () => {
    const onRetry = vi.fn();
    render(
      <CityCatalogSelect
        cities={[]}
        selectedCityId=""
        loading={false}
        error="Catalog unavailable"
        onRetry={onRetry}
        onSelect={() => {}}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("Catalog unavailable");
    expect(screen.queryByRole("option")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry city catalog" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

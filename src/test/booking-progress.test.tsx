import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BookingProgress } from "@/components/booking/BookingProgress";

describe("booking progress navigation", () => {
  it("lets the customer go back while disabling steps that are not ready", () => {
    const onStep = vi.fn();
    render(<BookingProgress step={1} onStep={onStep} canNavigateToStep={(index) => index <= 1} />);

    const rideSelectionStep = screen.getByRole("button", { name: /ride selection/i });
    const journeyDetailsStep = screen.getByRole("button", { name: /journey details/i });
    const fareStep = screen.getByRole("button", { name: /fare/i });
    expect(rideSelectionStep).not.toBeDisabled();
    expect(journeyDetailsStep).not.toBeDisabled();
    expect(fareStep).toBeDisabled();

    fireEvent.click(rideSelectionStep);
    expect(onStep).toHaveBeenCalledWith(0);
  });
});

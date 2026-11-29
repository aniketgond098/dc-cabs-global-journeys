import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScrollToTop } from "@/components/site/ScrollToTop";

describe("ScrollToTop", () => {
  afterEach(() => vi.restoreAllMocks());

  it("moves to the top when the route pathname changes", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const { rerender } = render(<ScrollToTop pathname="/" />);

    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    rerender(<ScrollToTop pathname="/book" />);

    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it("does not scroll again for same-page state changes", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const { rerender } = render(<ScrollToTop pathname="/book" />);

    rerender(<ScrollToTop pathname="/book" />);

    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

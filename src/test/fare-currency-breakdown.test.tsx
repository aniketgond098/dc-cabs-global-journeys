import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FareCurrencyBreakdown } from "@/components/booking/FareCurrencyBreakdown";
import { SiteLanguageProvider } from "@/components/site/SiteLanguageProvider";

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("fare currency display", () => {
  it("converts displayed quote amounts while clearly keeping the server quote in its source currency", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("visitor-context")) {
        return new Response(JSON.stringify({ countryCode: "XX" }), { status: 200 });
      }
      if (url.includes("currency-rate")) {
        return new Response(
          JSON.stringify({ base: "INR", currency: "USD", rate: 0.01, date: "2026-11-30" }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SiteLanguageProvider>
        <FareCurrencyBreakdown
          quoteCurrency="INR"
          totalAmount={1329}
          lines={[
            ["baseFare", 1000],
            ["tax", 180],
            ["taxRatePercent", 18],
            ["extraDistance", 149],
            ["total", 1329],
          ]}
        />
      </SiteLanguageProvider>,
    );

    const currencySelect = await screen.findByRole("combobox", { name: "Display currency" });
    fireEvent.change(currencySelect, { target: { value: "USD" } });
    await waitFor(() => expect(screen.getByText("$13")).toBeInTheDocument());
    expect(screen.getByText("$10")).toBeInTheDocument();
    expect(screen.getByText("$2")).toBeInTheDocument();
    expect(screen.getByText("$1")).toBeInTheDocument();
    expect(screen.getByText("18%")).toBeInTheDocument();
    expect(screen.getByText(/remain in the quote currency/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/currency-rate?base=INR&currency=USD",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("keeps the server amount in the quote currency when the reference rate is unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("visitor-context")) {
          return new Response(JSON.stringify({ countryCode: "XX" }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: "unavailable" }), { status: 503 });
      }),
    );

    render(
      <SiteLanguageProvider>
        <FareCurrencyBreakdown quoteCurrency="INR" totalAmount={1180} lines={[["total", 1180]]} />
      </SiteLanguageProvider>,
    );
    fireEvent.change(await screen.findByRole("combobox", { name: "Display currency" }), {
      target: { value: "EUR" },
    });

    expect(await screen.findByText(/conversion is temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.getByText("₹1,180.00")).toBeInTheDocument();
  });

  it("keeps INR precision unchanged when the selected currency is INR", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("visitor-context")) {
          return new Response(JSON.stringify({ countryCode: "XX" }), { status: 200 });
        }
        if (String(input).includes("currency-rate")) {
          return new Response(
            JSON.stringify({ base: "USD", currency: "INR", rate: 83.25, date: "2026-11-30" }),
            { status: 200 },
          );
        }
        return new Response("{}", { status: 404 });
      }),
    );

    render(
      <SiteLanguageProvider>
        <FareCurrencyBreakdown quoteCurrency="USD" totalAmount={1.23} lines={[["total", 1.23]]} />
      </SiteLanguageProvider>,
    );

    fireEvent.change(await screen.findByRole("combobox", { name: "Display currency" }), {
      target: { value: "INR" },
    });
    expect(await screen.findByText("₹102.40")).toBeInTheDocument();
  });
});

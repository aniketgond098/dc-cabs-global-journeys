import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteLanguageProvider } from "@/components/site/SiteLanguageProvider";
import { useSiteLanguage } from "@/lib/site-language";

function LanguageProbe() {
  const { setLanguage, t, copy, currency, countryCode } = useSiteLanguage();
  return (
    <div>
      <p>{copy.label}</p>
      <p>{t("Choose your ride")}</p>
      <p>{currency}</p>
      <p>{countryCode}</p>
      <button type="button" onClick={() => setLanguage("ar")}>
        Switch language
      </button>
    </div>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
});

describe("site language provider", () => {
  it("persists the selected language and updates page language and direction", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ countryCode: "IN" }), { status: 200 })),
    );
    render(
      <SiteLanguageProvider pathname="/book">
        <LanguageProbe />
      </SiteLanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));

    expect(screen.getByText("العربية")).toBeInTheDocument();
    expect(screen.getByText("اختر مركبتك")).toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem("dc-cabs-language")).toBe("ar");
      expect(window.localStorage.getItem("dc-cabs-language-manual")).toBe("1");
      expect(document.documentElement.lang).toBe("ar");
      expect(document.documentElement.dir).toBe("rtl");
      expect(document.title).toBe("خطط لرحلتك");
    });
  });

  it("chooses a first-visit language and display currency from the visitor country", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ countryCode: "IT" }), { status: 200 })),
    );
    render(
      <SiteLanguageProvider>
        <LanguageProbe />
      </SiteLanguageProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText("Italiano")).toBeInTheDocument();
      expect(screen.getByText("EUR")).toBeInTheDocument();
      expect(screen.getByText("IT")).toBeInTheDocument();
      expect(document.documentElement.lang).toBe("it");
    });
  });

  it("keeps a manually selected language when country detection completes", async () => {
    let resolveLocation!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveLocation = resolve;
          }),
      ),
    );
    render(
      <SiteLanguageProvider>
        <LanguageProbe />
      </SiteLanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));
    resolveLocation(new Response(JSON.stringify({ countryCode: "IT" }), { status: 200 }));
    await waitFor(() => {
      expect(screen.getByText("العربية")).toBeInTheDocument();
      expect(screen.getByText("INR")).toBeInTheDocument();
    });
  });
});

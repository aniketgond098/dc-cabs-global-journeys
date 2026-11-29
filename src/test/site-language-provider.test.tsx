import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SiteLanguageProvider } from "@/components/site/SiteLanguageProvider";
import { useSiteLanguage } from "@/lib/site-language";

function LanguageProbe() {
  const { setLanguage, t, copy } = useSiteLanguage();
  return (
    <div>
      <p>{copy.label}</p>
      <p>{t("Choose your ride")}</p>
      <button type="button" onClick={() => setLanguage("ar")}>
        Switch language
      </button>
    </div>
  );
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
});

describe("site language provider", () => {
  it("persists the selected language and updates page language and direction", async () => {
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
      expect(document.documentElement.lang).toBe("ar");
      expect(document.documentElement.dir).toBe("rtl");
      expect(document.title).toBe("خطط لرحلتك");
    });
  });
});

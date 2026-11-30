import { createContext, useContext } from "react";
import type { HomeLanguage } from "@/content/home-language";
import { homeLanguages } from "@/content/home-language";
import { translate } from "@/content/site-translations";
import type { DisplayCurrency } from "@/lib/currency";

export type SiteLanguageContextValue = {
  language: HomeLanguage;
  setLanguage: (language: HomeLanguage) => void;
  currency: DisplayCurrency;
  setCurrency: (currency: DisplayCurrency) => void;
  countryCode: string | null;
  copy: (typeof homeLanguages)[HomeLanguage];
  t: (source: string) => string;
};

export const SiteLanguageContext = createContext<SiteLanguageContextValue>({
  language: "en",
  setLanguage: () => undefined,
  currency: "INR",
  setCurrency: () => undefined,
  countryCode: null,
  copy: homeLanguages.en,
  t: (source) => translate("en", source),
});

export function useSiteLanguage() {
  return useContext(SiteLanguageContext);
}

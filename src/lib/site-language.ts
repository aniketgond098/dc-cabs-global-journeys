import { createContext, useContext } from "react";
import type { HomeLanguage } from "@/content/home-language";
import { homeLanguages } from "@/content/home-language";
import { translate } from "@/content/site-translations";

export type SiteLanguageContextValue = {
  language: HomeLanguage;
  setLanguage: (language: HomeLanguage) => void;
  copy: (typeof homeLanguages)[HomeLanguage];
  t: (source: string) => string;
};

export const SiteLanguageContext = createContext<SiteLanguageContextValue>({
  language: "en",
  setLanguage: () => undefined,
  copy: homeLanguages.en,
  t: (source) => translate("en", source),
});

export function useSiteLanguage() {
  return useContext(SiteLanguageContext);
}

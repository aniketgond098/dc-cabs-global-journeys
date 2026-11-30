import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { homeLanguages, type HomeLanguage } from "@/content/home-language";
import { translate } from "@/content/site-translations";
import {
  defaultCurrencyForCountry,
  defaultLanguageForCountry,
  isDisplayCurrency,
  type DisplayCurrency,
} from "@/lib/currency";
import { SiteLanguageContext } from "@/lib/site-language";

const LANGUAGE_STORAGE_KEY = "dc-cabs-language";
const LANGUAGE_MANUAL_KEY = "dc-cabs-language-manual";
const CURRENCY_STORAGE_KEY = "dc-cabs-display-currency";
const pageTitleCopy: Record<string, string> = {
  "/about": "About DC Cabs",
  "/fleet": "The collection",
  "/corporate-mobility": "Corporate mobility",
  "/destinations": "Destinations",
  "/india-tours": "India tours",
  "/contact": "Contact / Partner with us",
  "/book": "Plan your journey",
};

export function SiteLanguageProvider({
  children,
  pathname = "/",
}: {
  children: ReactNode;
  pathname?: string;
}) {
  const [language, setLanguage] = useState<HomeLanguage>("en");
  const [currency, setCurrencyState] = useState<DisplayCurrency>("INR");
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const t = useCallback((source: string) => translate(language, source), [language]);
  const chooseLanguage = useCallback((nextLanguage: HomeLanguage) => {
    setLanguage(nextLanguage);
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
    window.localStorage.setItem(LANGUAGE_MANUAL_KEY, "1");
  }, []);
  const setCurrency = useCallback((nextCurrency: DisplayCurrency) => {
    setCurrencyState(nextCurrency);
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, nextCurrency);
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const hasManualLanguage =
      window.localStorage.getItem(LANGUAGE_MANUAL_KEY) === "1" ||
      (saved !== null && saved !== "en");
    if (hasManualLanguage && saved && saved in homeLanguages) setLanguage(saved as HomeLanguage);
    const savedCurrency = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (savedCurrency && isDisplayCurrency(savedCurrency)) setCurrencyState(savedCurrency);

    let active = true;
    const applyCountry = (detectedCountry: string | null) => {
      if (!active || !detectedCountry) return;
      const code = detectedCountry.toUpperCase();
      setCountryCode(code);
      const manualChoiceExists =
        window.localStorage.getItem(LANGUAGE_MANUAL_KEY) === "1" ||
        (saved !== null && saved !== "en");
      const currencyChoice = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
      if (!manualChoiceExists) setLanguage(defaultLanguageForCountry(code));
      if (!currencyChoice || !isDisplayCurrency(currencyChoice)) {
        setCurrencyState(defaultCurrencyForCountry(code));
      }
    };

    void fetch("/api/v1/visitor-context", { headers: { accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error("Visitor location is unavailable.");
        const body: unknown = await response.json();
        if (
          typeof body === "object" &&
          body !== null &&
          "countryCode" in body &&
          typeof body.countryCode === "string"
        ) {
          applyCountry(body.countryCode);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = homeLanguages[language].htmlLang;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);

  useEffect(() => {
    const source = pageTitleCopy[pathname];
    const localizedTitle = source
      ? t(source)
      : pathname === "/"
        ? `DC Cabs — ${homeLanguages[language].from} ${homeLanguages[language].to}`
        : undefined;
    if (!localizedTitle) return;

    const syncTitle = () => {
      if (document.title !== localizedTitle) document.title = localizedTitle;
    };
    syncTitle();
    const titleObserver = new MutationObserver(syncTitle);
    titleObserver.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => titleObserver.disconnect();
  }, [language, pathname, t]);

  const value = useMemo(
    () => ({
      language,
      setLanguage: chooseLanguage,
      currency,
      setCurrency,
      countryCode,
      copy: homeLanguages[language],
      t,
    }),
    [language, chooseLanguage, t, currency, setCurrency, countryCode],
  );

  return <SiteLanguageContext.Provider value={value}>{children}</SiteLanguageContext.Provider>;
}

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { homeLanguages, type HomeLanguage } from "@/content/home-language";
import { translate } from "@/content/site-translations";
import { SiteLanguageContext } from "@/lib/site-language";

const LANGUAGE_STORAGE_KEY = "dc-cabs-language";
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
  const t = useCallback((source: string) => translate(language, source), [language]);

  useEffect(() => {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && saved in homeLanguages) setLanguage(saved as HomeLanguage);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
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
    () => ({ language, setLanguage, copy: homeLanguages[language], t }),
    [language, t],
  );

  return <SiteLanguageContext.Provider value={value}>{children}</SiteLanguageContext.Provider>;
}

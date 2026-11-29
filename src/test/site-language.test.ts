import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { homeLanguages } from "@/content/home-language";
import { differentiators, fleet, leadershipContacts, regions, requirementTypes, services, stats, tours } from "@/content/site";
import { translate } from "@/content/site-translations";
import { siteUiTranslations } from "@/content/site-ui-translations";

describe("site language copy", () => {
  it("offers the requested languages alongside English", () => {
    expect(Object.keys(homeLanguages)).toEqual([
      "en",
      "it",
      "fr",
      "es",
      "de",
      "pt",
      "hi",
      "ar",
      "ja",
      "zh",
    ]);
  });

  it("translates shared booking and site labels in each supported language", () => {
    for (const language of Object.keys(homeLanguages).filter((locale) => locale !== "en")) {
      expect(translate(language as keyof typeof homeLanguages, "Contact us")).not.toBe(
        "Contact us",
      );
      expect(translate(language as keyof typeof homeLanguages, "Choose your ride")).not.toBe(
        "Choose your ride",
      );
    }
  });

  it("provides localized copy for every added shared UI and runtime message", () => {
    const languages = Object.keys(homeLanguages).filter((locale) => locale !== "en") as Array<
      keyof typeof homeLanguages
    >;
    const properNames = new Set([
      "Innova Hycross / Maruti Suzuki Invicto",
      "Toyota Fortuner · Kia Carnival",
      "Toyota Camry",
      "BMW 5 Series · Audi A6 · Mercedes E-Class · Mercedes S-Class · BMW 7 Series",
      "Mercedes GLE 350 · Toyota Vellfire · Mercedes V-Class",
      "Urbania 9 Seater · Urbania 16 Seater · 35 Seater BharatBenz · 45 Seater BharatBenz · 45 Seater Volvo",
    ]);
    for (const [source, translations] of Object.entries(siteUiTranslations)) {
      for (const language of languages) {
        expect(translations[language], `${language}: ${source}`).toBeTruthy();
        const unchangedTerms =
          source === "WhatsApp" ||
          source === "km" ||
          source === "GST (5%)" ||
          source === "SUV" ||
          properNames.has(source) ||
          (language === "pt" && (source === "Sedan" || source === "Local" || source === "Subtotal")) ||
          ((language === "fr" || language === "es") && source === "Local") ||
          (language === "fr" && source === "Destination");
        if (!unchangedTerms)
          expect(translate(language, source), `${language}: ${source}`).not.toBe(source);
      }
    }
  });

  it("preserves English copy in English and safely falls back for untranslated content", () => {
    expect(translate("en", "Choose your ride")).toBe("Choose your ride");
    expect(translate("it", "Untranslated technical identifier")).toBe(
      "Untranslated technical identifier",
    );
  });

  it("has translations for literal interface copy used across every page", () => {
    const sourceDirectories = [
      "src/routes",
      "src/components/site",
      "src/components/booking",
    ];
    const sources = sourceDirectories.flatMap((directory) =>
      readdirSync(join(process.cwd(), directory), { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".tsx"))
        .map((entry) => readFileSync(join(process.cwd(), directory, entry.name), "utf8")),
    );
    const literals = new Set<string>();

    for (const source of sources) {
      for (const match of source.matchAll(/t\("([^"\n]+)"\)/g)) {
        const preceding = source[(match.index ?? 0) - 1] ?? " ";
        const literal = match[1];
        if (literal && !/[a-zA-Z0-9_.$]/.test(preceding)) literals.add(literal);
      }
    }

    // These are established cognates or proper-name labels in those locales.
    const unchangedByLocale: Partial<Record<keyof typeof homeLanguages, string[]>> = {
      it: ["INDIA"],
      fr: ["DESTINATION", "Destination", "Message", "Total", "Contact"],
      es: ["INDIA", "India,", "Total"],
      de: ["Name *", "in", "Optional", "Route"],
      pt: ["Total"],
    };
    const sharedTechnicalLabels = new Set(["GST", "GSTIN:", "min", "WhatsApp", "km"]);

    expect(literals.size).toBeGreaterThan(0);
    for (const language of Object.keys(homeLanguages).filter((locale) => locale !== "en")) {
      const locale = language as keyof typeof homeLanguages;
      const allowed = new Set(unchangedByLocale[locale] ?? []);
      const untranslated = [...literals].filter(
        (literal) =>
          translate(locale, literal) === literal &&
          !allowed.has(literal) &&
          !sharedTechnicalLabels.has(literal),
      );
      expect(untranslated, `${locale} untranslated interface copy`).toEqual([]);
    }
  });

  it("translates copy passed into shared page components and CTA links", () => {
    const sourceDirectories = ["src/routes", "src/components/site", "src/components/booking"];
    const sources = sourceDirectories.flatMap((directory) =>
      readdirSync(join(process.cwd(), directory), { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".tsx"))
        .map((entry) => readFileSync(join(process.cwd(), directory, entry.name), "utf8")),
    );
    const copy = new Set<string>();

    for (const source of sources) {
      for (const match of source.matchAll(/\b(?:eyebrow|intro|title|body)="([^"\n]+)"/g)) {
        const value = match[1];
        if (value) copy.add(value);
      }
      for (const match of source.matchAll(/<CTALink\b[^>]*>([^<{]+)<\/CTALink>/gs)) {
        const label = match[1]?.trim();
        if (label) copy.add(label);
      }
    }

    const unchangedByLocale: Partial<Record<keyof typeof homeLanguages, string[]>> = {
      fr: ["Destinations", "Services"],
    };
    for (const localeName of Object.keys(homeLanguages).filter((locale) => locale !== "en")) {
      const locale = localeName as keyof typeof homeLanguages;
      const allowed = new Set(["DC Cabs", ...(unchangedByLocale[locale] ?? [])]);
      const untranslated = [...copy].filter(
        (source) => translate(locale, source) === source && !allowed.has(source),
      );
      expect(untranslated, `${locale} shared component copy`).toEqual([]);
    }
  });

  it("translates data-driven marketing sections and contact categories", () => {
    const content = new Set<string>();
    for (const item of stats) {
      content.add(item.label);
      if (item.text) content.add(item.text);
    }
    for (const item of [...services, ...differentiators, ...tours]) {
      content.add(item.title);
      content.add(item.body);
    }
    for (const item of fleet) {
      content.add(item.name);
      content.add(item.use);
    }
    for (const item of regions) content.add(item.name);
    for (const requirement of requirementTypes) content.add(requirement);
    for (const person of leadershipContacts) content.add(person.role);
    for (const routeCopy of [
      "Ground transportation across 45+ major Indian cities.",
      "International network",
      "Mobility solutions in key international destinations.",
      "Corporate mobility",
      "Airport transfers, executive and daily corporate travel.",
      "International travelers",
      "Chauffeurs skilled in caring for overseas guests.",
      "Verified chauffeurs",
      "Trained, uniformed, English-speaking, background-checked.",
      "Tech-enabled fleet",
      "GPS, real-time dispatch, 24/7 support, automated billing.",
      "Airport Transfers",
      "Executive Travel",
      "Corporate Daily Mobility",
      "VIP Transportation",
      "MICE & Delegation Travel",
      "Outstation Corporate Travel",
      "International Destination Mobility",
      "Customized Travel",
      "Executive meet-and-greet pickups and drops, timed to every arrival.",
      "C-suite and senior leadership movement in premium sedans and SUVs.",
      "Daily employee and guest travel with real-time dispatch and automated billing.",
      "Discreet, punctual movement for dignitaries and high-profile guests.",
      "Coaches, MUVs and coordinated transfers for conferences and incentive groups.",
      "Intercity business travel across our 45+ city network.",
      "Ground mobility coordinated across key international destinations.",
      "Retreats, offsites and bespoke itineraries for corporate teams.",
      "International Tour Operators",
      "DMCs",
      "Corporate Travel Departments",
      "Travel Management Companies",
      "Global Travel Partners",
      "MICE Organizers",
    ]) {
      content.add(routeCopy);
    }

    const unchangedByLocale: Partial<Record<keyof typeof homeLanguages, string[]>> = {
      it: ["24/7", "India", "Asia", "Dubai", "Abu Dhabi", "Russia", "Bali", "Sri Lanka", "Australia", "Mauritius", "Oceania"],
      fr: ["24/7", "Europe", "France", "Bali", "Sri Lanka", "Chauffeurs"],
      es: ["24/7", "India", "Global", "Asia", "Bali", "Sri Lanka", "Australia"],
      de: ["24/7", "Global", "Dubai", "Abu Dhabi", "Thailand", "Bali", "Sri Lanka", "USA", "Mauritius"],
      pt: ["24/7", "Global", "Dubai", "Abu Dhabi", "Bali", "Sri Lanka"],
      hi: ["24/7"],
      ar: ["24/7"],
      ja: ["24/7"],
      zh: ["24/7"],
    };

    for (const language of Object.keys(homeLanguages).filter((locale) => locale !== "en")) {
      const locale = language as keyof typeof homeLanguages;
      const allowed = new Set(unchangedByLocale[locale] ?? []);
      const untranslated = [...content].filter(
        (source) => translate(locale, source) === source && !allowed.has(source),
      );
      expect(untranslated, `${locale} dynamic site content`).toEqual([]);
    }
  });

  it("translates catalog availability, packages, and quote line item labels", () => {
    const dynamicCopy = [
      "Custom quotation",
      "Classification pending",
      "Custom quotation · rates not configured",
      "Mumbai rate card · final fare after journey details",
      "Local Rental – 4 Hours / 40 KM",
      "Local Rental – 8 Hours / 80 KM",
      "Airport Transfer",
      "Base Fare",
      "Extra Kilometres",
      "One-way Distance Fare",
      "Extra Hours",
      "Driver Allowance",
      "Night Charge (10 PM – 6 AM)",
      "Airport Entry / Parking",
      "Tolls",
      "Subtotal",
      "GST (5%)",
      "Total Authoritative Fare",
      "pending",
      "awaiting payment",
      "confirmed",
      "paid",
      "failed",
      "expired",
      "cancelled",
    ];
    for (const language of Object.keys(homeLanguages).filter((locale) => locale !== "en")) {
      const locale = language as keyof typeof homeLanguages;
      for (const source of dynamicCopy) {
        const localized = translate(locale, source);
        expect(localized, `${locale}: ${source}`).toBeTruthy();
        if (source !== "GST (5%)" && !(locale === "pt" && source === "Subtotal")) {
          expect(localized, `${locale}: ${source}`).not.toBe(source);
        }
      }
    }
  });
});

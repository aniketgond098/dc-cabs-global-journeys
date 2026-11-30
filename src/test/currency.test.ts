import { describe, expect, it } from "vitest";
import {
  defaultCurrencyForCountry,
  defaultLanguageForCountry,
  isDisplayCurrency,
} from "@/lib/currency";

describe("visitor currency and language defaults", () => {
  it("maps supported visitor countries to their local display currency", () => {
    expect(defaultCurrencyForCountry("US")).toBe("USD");
    expect(defaultCurrencyForCountry("gb")).toBe("GBP");
    expect(defaultCurrencyForCountry("IT")).toBe("EUR");
    expect(defaultCurrencyForCountry("IN")).toBe("INR");
    expect(defaultCurrencyForCountry("AE")).toBe("AED");
    expect(defaultCurrencyForCountry("AZ")).toBe("AZN");
  });

  it("uses a safe INR default for unknown countries and maps available languages", () => {
    expect(defaultCurrencyForCountry("XX")).toBe("INR");
    expect(defaultLanguageForCountry("IT")).toBe("it");
    expect(defaultLanguageForCountry("JP")).toBe("ja");
    expect(defaultLanguageForCountry("US")).toBe("en");
  });

  it("only accepts currencies offered in the display selector", () => {
    expect(isDisplayCurrency("EUR")).toBe(true);
    expect(isDisplayCurrency("INR")).toBe(true);
    expect(isDisplayCurrency("FAKE")).toBe(false);
  });
});

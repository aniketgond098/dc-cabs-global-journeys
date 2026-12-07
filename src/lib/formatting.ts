export function formatKilometres(value: unknown, locale: string) {
  if (typeof value !== "number" && typeof value !== "string") return String(value);
  const kilometres = Number(value);
  if (!Number.isFinite(kilometres)) return String(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(kilometres);
}

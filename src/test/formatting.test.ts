import { describe, expect, it } from "vitest";
import { formatKilometres } from "@/lib/formatting";

describe("distance display formatting", () => {
  it("limits route distances to two fractional digits without adding trailing zeros", () => {
    expect(formatKilometres(18.0293, "en-US")).toBe("18.03");
    expect(formatKilometres(18, "en-US")).toBe("18");
  });
});

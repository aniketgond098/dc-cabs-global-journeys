import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BusinessGstInformation } from "@/components/site/BusinessGstInformation";

describe("business and GST information", () => {
  it("shows DC Cabs and the GSTIN without exposing the legal name or certificate link", () => {
    render(<BusinessGstInformation />);

    expect(screen.getByRole("heading", { name: "Business & GST Information" })).toBeInTheDocument();
    expect(screen.getByText("DC Cabs")).toBeInTheDocument();
    expect(screen.getByText(/27CVLPM5705J1Z6/)).toBeInTheDocument();
    expect(screen.getByText("GST Registered Business")).toBeInTheDocument();
    expect(screen.queryByText(/PUNITA RAM SURESH MAHTO/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View GST Registration Certificate" }),
    ).not.toBeInTheDocument();
  });

  it("keeps compact booking/payment identity limited to the trade name and GSTIN", () => {
    render(<BusinessGstInformation compact />);

    expect(screen.getByText(/DC CABS · GSTIN 27CVLPM5705J1Z6/)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View GST Registration Certificate" }),
    ).not.toBeInTheDocument();
  });
});

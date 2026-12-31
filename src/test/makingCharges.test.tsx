import { describe, expect, it } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MakingChargeFields } from "@/components/MakingChargeFields";
import { makingBasisOptions, makingDisplayValue, makingStoredValue, purchaseMakingAmount } from "@/lib/makingCharges";
import { computeLineTotal } from "@/lib/format";

describe("silver making charges", () => {
  it("offers only per-tola entry (stored per gram) and fixed for silver", () => {
    expect(makingBasisOptions("silver")).toEqual(["per_gram", "fixed"]);
    expect(makingBasisOptions("silver", "flat")).toEqual(["per_gram", "flat"]);
    expect(makingBasisOptions("gold")).toEqual(["per_gram", "fixed", "percentage"]);
  });
  it("converts per-tola making into the existing per-gram money grid", () => {
    expect(makingStoredValue(1166.38, "per_gram", "silver")).toBe(100);
    expect(makingDisplayValue(100, "per_gram", "silver")).toBe(1166.38);
    expect(makingStoredValue(500, "per_gram", "silver")).toBe(42.87);
    expect(computeLineTotal({ netWeight: 20, ratePerGram: 0, makingCharge: makingStoredValue(1166.38, "per_gram", "silver"), makingChargeType: "per_gram", wastageType: "fixed", wastageValue: 0, stoneValue: 0 }).making).toBe(2000);
  });
  it("leaves fixed silver and every gold basis unchanged", () => {
    expect(makingStoredValue(500, "fixed", "silver")).toBe(500);
    expect(makingDisplayValue(500, "fixed", "silver")).toBe(500);
    expect(makingStoredValue(100, "per_gram", "gold")).toBe(100);
    expect(makingStoredValue(5, "percentage", "gold")).toBe(5);
  });
  it("stores the per-piece making amount for purchases without multiplying a fixed cost", () => {
    expect(purchaseMakingAmount(makingStoredValue(1166.38, "per_gram", "silver"), "per_gram", 20)).toBe(2000);
    expect(purchaseMakingAmount(500, "fixed", 20)).toBe(500);
    expect(purchaseMakingAmount(500, undefined, 20)).toBe(500);
  });
  it("retains the per-tola number typed during a canonical-value rerender", () => {
    function Editor() {
      const [value, setValue] = useState(0);
      return <><MakingChargeFields metal="silver" value={value} basis="per_gram" onChange={setValue} /><output data-testid="stored">{value}</output></>;
    }
    render(<Editor />);
    fireEvent.change(screen.getByRole("textbox", { name: "Making charge value" }), { target: { value: "500" } });
    expect(screen.getByTestId("stored")).toHaveTextContent("42.87");
    expect(screen.getByRole("textbox", { name: "Making charge value" })).toHaveValue("500");
  });
});
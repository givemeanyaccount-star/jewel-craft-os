import { describe, expect, it } from "vitest";
import { needsSaleCreditConfirmation } from "@/lib/saleCreditConfirmation";

describe("sale credit confirmation", () => {
  it("requires confirmation when Rs 500 remains unpaid", () => {
    expect(needsSaleCreditConfirmation(500)).toBe(true);
  });
  it("requires confirmation even for Rs 0.01 due", () => {
    expect(needsSaleCreditConfirmation(0.01)).toBe(true);
  });
  it("does not prompt on fully paid or surplus bills", () => {
    expect(needsSaleCreditConfirmation(0)).toBe(false);
    expect(needsSaleCreditConfirmation(-500)).toBe(false);
  });
  it("allows completion only after confirming the current due", () => {
    expect(needsSaleCreditConfirmation(500, 500)).toBe(false);
    expect(needsSaleCreditConfirmation(510, 500)).toBe(true);
  });
});
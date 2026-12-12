import { describe, expect, it } from "vitest";
import { normalizeIndianMobile, phoneLoginEmail } from "./phone-auth";

describe("mobile number login", () => {
  it("accepts a 10-digit Indian mobile with or without +91 / 0", () => {
    expect(normalizeIndianMobile("9876543210")).toBe("9876543210");
    expect(normalizeIndianMobile("+91 98765 43210")).toBe("9876543210");
    expect(normalizeIndianMobile("09876543210")).toBe("9876543210");
  });

  it("rejects numbers that are not Indian mobiles", () => {
    expect(normalizeIndianMobile("12345")).toBeNull();
    expect(normalizeIndianMobile("5876543210")).toBeNull();
    expect(normalizeIndianMobile("98765432101")).toBeNull();
  });

  it("gives the same account for every way of writing one number", () => {
    const first = normalizeIndianMobile("+919876543210");
    const second = normalizeIndianMobile("98765 43210");
    if (!first || !second) throw new Error("Expected valid numbers");
    const a = phoneLoginEmail(first);
    const b = phoneLoginEmail(second);
    expect(a).toBe(b);
  });
});

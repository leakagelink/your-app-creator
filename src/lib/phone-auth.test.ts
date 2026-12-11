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
    const a = phoneLoginEmail(normalizeIndianMobile("+919876543210")!);
    const b = phoneLoginEmail(normalizeIndianMobile("98765 43210")!);
    expect(a).toBe(b);
  });
});

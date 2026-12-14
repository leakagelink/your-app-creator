import { describe, expect, it } from "vitest";
import { parseUpiCreditSms } from "./upi-sms";

describe("bank payment SMS", () => {
  it("reads amount and reference from a credit message", () => {
    expect(parseUpiCreditSms("VM-HDFCBK", "Rs.500.00 credited to a/c XX1234 on 14-12-26 by a/c linked to VPA ram@ybl (UPI Ref No 634812345678).")).toEqual({ amountPaise: 50000, utr: "634812345678" });
    expect(parseUpiCreditSms("AD-KOTAKB", "Received Rs 1,250 in your Kotak Bank AC X1234 from ram@okaxis on 14-12-26. UPI Ref:412345678901. Bal:9,000.50")).toEqual({ amountPaise: 125000, utr: "412345678901" });
  });
  it("ignores a message sent from a plain phone number", () => {
    expect(parseUpiCreditSms("+919301499921", "Rs.500.00 credited to a/c XX1234 UPI Ref No 634812345678")).toBeNull();
  });
  it("ignores money going out, OTPs and requests", () => {
    expect(parseUpiCreditSms("VM-HDFCBK", "Rs.500.00 debited from a/c XX1234 and credited to shop@upi UPI Ref 634812345678")).toBeNull();
    expect(parseUpiCreditSms("VM-HDFCBK", "123456 is OTP for Rs.500.00 to be credited")).toBeNull();
    expect(parseUpiCreditSms("VM-HDFCBK", "ram has requested Rs.500 from you. Ref 634812345678")).toBeNull();
  });
  it("keeps a credit without a reference number for admin review only", () => {
    expect(parseUpiCreditSms("VM-SBIUPI", "Your a/c is credited with INR 200.00")).toEqual({ amountPaise: 20000, utr: null });
  });
});

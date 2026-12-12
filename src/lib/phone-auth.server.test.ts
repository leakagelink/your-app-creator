import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
import { hashCode, randomCode, useOtp } from "./phone-auth.server";

describe("OTP server protection", () => {
  beforeEach(() => {
    rpc.mockReset();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-hashing-key");
  });

  it("stores a keyed hash, not the OTP digits", async () => {
    const hash = await hashCode("9876543210", "123456");
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toBe(await hashCode("9876543210", "123457"));
    expect(hash).not.toBe(await hashCode("9876543211", "123456"));
  });

  it("generates a six-digit SMS OTP", () => {
    for (let i = 0; i < 20; i++) expect(randomCode()).toMatch(/^\d{6}$/);
  });

  it("consumes the OTP on successful verification", async () => {
    rpc.mockResolvedValue({ data: "ok", error: null });
    expect(await useOtp("9876543210", "123456")).toBeNull();
    expect(rpc).toHaveBeenCalledWith("verify_phone_otp", {
      _mobile: "9876543210", _code_hash: await hashCode("9876543210", "123456"), _consume: true,
    });
  });

  it("does not accept an expired or already consumed OTP", async () => {
    rpc.mockResolvedValue({ data: "expired", error: null });
    expect(await useOtp("9876543210", "123456")).not.toBeNull();
  });

  it("does not accept a locked OTP after too many wrong attempts", async () => {
    rpc.mockResolvedValue({ data: "locked", error: null });
    expect(await useOtp("9876543210", "123456")).not.toBeNull();
  });

  it("fails closed when verification cannot reach the database", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Unavailable" } });
    expect(await useOtp("9876543210", "123456")).not.toBeNull();
  });
});
import { phoneLoginEmail } from "./phone-auth";

export async function hashCode(mobile: string, code: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("Server secret missing");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${mobile}:${code}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomCode(): string {
  const buf = new Uint32Array(1);
  // Rejection sampling avoids modulo bias.
  do { crypto.getRandomValues(buf); } while ((buf[0] ?? 0) >= 4_294_000_000);
  return String((buf[0] ?? 0) % 1_000_000).padStart(6, "0");
}

export async function useOtp(mobile: string, code: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: status, error } = await supabaseAdmin.rpc("verify_phone_otp", {
    _mobile: mobile, _code_hash: await hashCode(mobile, code), _consume: true,
  });
  if (error) return "Verify nahi ho paya — dobara koshish karein";
  if (status === "ok") return null;
  if (status === "wrong") return "OTP galat hai";
  if (status === "locked") return "Bahut baar galat OTP — naya OTP mangayein";
  return "OTP expire ho gaya — naya OTP mangayein";
}

export async function findUserId(mobile: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("phone_login_user_id", { _email: phoneLoginEmail(mobile) });
  if (error) throw new Error("Mobile account lookup failed");
  return data;
}
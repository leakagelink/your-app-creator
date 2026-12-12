import { createServerFn } from "@tanstack/react-start";
import { MIN_PASSWORD_LENGTH, normalizeIndianMobile, phoneLoginEmail } from "./phone-auth";
import { findUserId, hashCode, randomCode, useOtp } from "./phone-auth.server";

type SignupInput = {
  name: string;
  city: string;
  accountType: "user" | "worker";
  serviceId: string;
  expYears: string;
};

export type PhoneAuthResult = { ok: true } | { ok: false; error: string };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const fail = (error: string): PhoneAuthResult => ({ ok: false, error });

export const sendPhoneOtp = createServerFn({ method: "POST" })
  .inputValidator((input: { mobile: string }) => ({ mobile: str(input?.mobile, 20) }))
  .handler(async ({ data }): Promise<PhoneAuthResult> => {
    const mobile = normalizeIndianMobile(data.mobile);
    if (!mobile) return fail("Sahi 10 ank ka mobile number likhein");
    const apiKey = process.env["COMNEXA_API_KEY"];
    if (!apiKey) return fail("OTP service abhi set nahi hai");

    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const ip =
      getRequestHeader("cf-connecting-ip") ??
      getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ??
      "";

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = randomCode();
    const { data: req, error } = await supabaseAdmin.rpc("request_phone_otp", {
      _mobile: mobile,
      _code_hash: await hashCode(mobile, code),
      _ip: ip,
    });
    if (error) {
      console.error("request_phone_otp failed", error.message);
      return fail("OTP nahi bhej paye — thodi der baad koshish karein");
    }
    const r = req as { status?: string; id?: string } | null;
    if (r?.status === "wait") return fail("OTP abhi bheja gaya hai — 1 minute baad dobara bhejein");
    if (r?.status === "limit") return fail("Bahut zyada OTP maange gaye — 1 ghante baad koshish karein");
    if (r?.status !== "ok" || !r.id) return fail("OTP service abhi busy hai — thodi der baad koshish karein");

    let sent = false;
    try {
      const res = await fetch("https://comnexaapi.com/api/v1/otp/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ mobile, otp: code, channel: "sms" }),
        signal: AbortSignal.timeout(20_000),
      });
      sent = res.ok;
      if (!sent) console.error("Comnexa OTP send failed", res.status);
    } catch (e) {
      console.error("Comnexa OTP send error", e instanceof Error ? e.message : e);
    }
    if (!sent) {
      await supabaseAdmin.rpc("cancel_phone_otp", { _id: r.id });
      return fail("OTP SMS nahi ja paya — thodi der baad koshish karein");
    }
    return { ok: true };
  });

/** Creates the account once the OTP proves the number; the user then logs in with their own password. */
export const signUpWithPhone = createServerFn({ method: "POST" })
  .inputValidator(
    (input: { mobile: string; code: string; password: string; signup: Partial<SignupInput> }) => ({
      mobile: str(input?.mobile, 20),
      code: str(input?.code, 8).replace(/\D/g, ""),
      password: typeof input?.password === "string" ? input.password : "",
      signup: {
        name: str(input?.signup?.name, 80),
        city: str(input?.signup?.city, 80),
        accountType: input?.signup?.accountType === "worker" ? ("worker" as const) : ("user" as const),
        serviceId: str(input?.signup?.serviceId, 60),
        expYears: str(input?.signup?.expYears, 2).replace(/\D/g, ""),
      },
    }),
  )
  .handler(async ({ data }): Promise<PhoneAuthResult> => {
    const mobile = normalizeIndianMobile(data.mobile);
    if (!mobile) return fail("Sahi 10 ank ka mobile number likhein");
    if (!/^\d{6}$/.test(data.code)) return fail("6 ank ka OTP likhein");
    if (data.password.length < MIN_PASSWORD_LENGTH) return fail("Password kam se kam 6 akshar ka rakhein");
    if (data.password.length > 72) return fail("Password 72 akshar se chhota rakhein");
    const s = data.signup;
    if (s.name.length < 2) return fail("Apna naam likhein");
    if (s.accountType === "worker" && (!s.serviceId || !s.city))
      return fail("Worker ke liye service aur sheher zaroori hai");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (s.accountType === "worker") {
      const { data: service, error } = await supabaseAdmin.from("services").select("id").eq("id", s.serviceId).maybeSingle();
      if (error || !service) return fail("Sahi service chunein");
    }

    const otpError = await useOtp(mobile, data.code);
    if (otpError) return fail(otpError);

    try {
      if (await findUserId(mobile)) return fail("Is number se account pehle se hai — Login karein");
    } catch (e) {
      console.error("phone lookup failed", e instanceof Error ? e.message : e);
      return fail("Account nahi ban paya — dobara koshish karein");
    }

    const { error } = await supabaseAdmin.auth.admin.createUser({
      email: phoneLoginEmail(mobile),
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: s.name,
        phone: mobile,
        city: s.city,
        account_type: s.accountType,
        ...(s.accountType === "worker" ? { service_id: s.serviceId, exp_years: s.expYears || "0" } : {}),
      },
    });
    if (error) {
      console.error("phone signup failed", error.message);
      return fail("Account nahi ban paya — dobara koshish karein");
    }
    return { ok: true };
  });

/** Sets a new password the user chose, once the OTP proves they hold the number. */
export const resetPhonePassword = createServerFn({ method: "POST" })
  .inputValidator((input: { mobile: string; code: string; password: string }) => ({
    mobile: str(input?.mobile, 20),
    code: str(input?.code, 8).replace(/\D/g, ""),
    password: typeof input?.password === "string" ? input.password : "",
  }))
  .handler(async ({ data }): Promise<PhoneAuthResult> => {
    const mobile = normalizeIndianMobile(data.mobile);
    if (!mobile) return fail("Sahi 10 ank ka mobile number likhein");
    if (!/^\d{6}$/.test(data.code)) return fail("6 ank ka OTP likhein");
    if (data.password.length < MIN_PASSWORD_LENGTH) return fail("Password kam se kam 6 akshar ka rakhein");
    if (data.password.length > 72) return fail("Password 72 akshar se chhota rakhein");

    const otpError = await useOtp(mobile, data.code);
    if (otpError) return fail(otpError);

    let userId: string | null;
    try {
      userId = await findUserId(mobile);
    } catch (e) {
      console.error("phone lookup failed", e instanceof Error ? e.message : e);
      return fail("Password nahi badal paya — dobara koshish karein");
    }
    if (!userId) return fail("Is number se koi account nahi hai — pehle account banayein");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: data.password });
    if (error) {
      console.error("phone password reset failed", error.message);
      return fail("Password nahi badal paya — dobara koshish karein");
    }
    return { ok: true };
  });

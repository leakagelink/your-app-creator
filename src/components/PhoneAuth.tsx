import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Phone, MessageSquare, KeyRound, UserRound, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useStore } from "@/lib/store";
import { normalizeIndianMobile, phoneLoginEmail } from "@/lib/phone-auth";
import { sendPhoneOtp, signUpWithPhone, resetPhonePassword } from "@/lib/phone-auth.functions";

const inputCls = "w-full rounded-lg bg-background px-4 py-3 text-sm ring-1 ring-border outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring";

export function PhoneAuth() {
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [accountType, setAccountType] = useState<"user" | "worker">("user");
  const [serviceId, setServiceId] = useState("");
  const [exp, setExp] = useState("");
  const [sent, setSent] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { services } = useStore();
  const send = useServerFn(sendPhoneOtp);
  const signup = useServerFn(signUpWithPhone);
  const reset = useServerFn(resetPhonePassword);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const changeMode = (next: typeof mode) => {
    setMode(next); setSent(false); setCode(""); setPassword(""); setError("");
  };
  const sendCode = async () => {
    const number = normalizeIndianMobile(mobile);
    if (!number) { setError("Sahi 10 ank ka mobile number likhein"); return; }
    setBusy(true); setError("");
    try {
      const result = await send({ data: { mobile: number } });
      if (!result.ok) { setError(result.error); return; }
      setSent(true); setSeconds(60); setCode(""); toast.success("OTP SMS bhej diya");
    } catch { setError("OTP nahi bhej paye — dobara koshish karein"); }
    finally { setBusy(false); }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    const number = normalizeIndianMobile(mobile);
    if (!number) { setError("Sahi 10 ank ka mobile number likhein"); return; }
    if (password.length < 6) { setError("Password kam se kam 6 akshar ka rakhein"); return; }
    if (mode !== "login" && !/^\d{6}$/.test(code)) { setError("6 ank ka OTP likhein"); return; }
    if (mode === "signup" && name.trim().length < 2) { setError("Apna poora naam likhein"); return; }
    if (mode === "signup" && accountType === "worker" && (!serviceId || !city.trim())) {
      setError("Worker ke liye service aur sheher zaroori hai"); return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const result = await signup({ data: { mobile: number, code, password, signup: { name, city, accountType, serviceId, expYears: exp } } });
        if (!result.ok) { setError(result.error); return; }
        toast.success("Account ban gaya");
      } else if (mode === "reset") {
        const result = await reset({ data: { mobile: number, code, password } });
        if (!result.ok) { setError(result.error); return; }
        toast.success("Password badal gaya");
      }
      const { error: loginError } = await supabase.auth.signInWithPassword({ email: phoneLoginEmail(number), password });
      if (loginError) {
        setError(mode === "login" ? "Mobile number ya password galat hai. Purana email account hai to Email login chunein." : "Account taiyar hai — Mobile login se dobara login karein.");
        return;
      }
      toast.success("Login ho gaya");
    } catch { setError("Abhi nahi ho paya — dobara koshish karein"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-center text-sm font-bold">{mode === "signup" ? "Mobile se account banayein" : mode === "reset" ? "Naya password banayein" : "Mobile se login karein"}</h2>
      <form onSubmit={submit} className="space-y-3">
        {mode === "signup" && <>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Account type">
            <Button type="button" variant={accountType === "user" ? "default" : "outline"} aria-pressed={accountType === "user"} onClick={() => setAccountType("user")}><UserRound />Customer</Button>
            <Button type="button" variant={accountType === "worker" ? "default" : "outline"} aria-pressed={accountType === "worker"} onClick={() => setAccountType("worker")}><Wrench />Worker</Button>
          </div>
          <label className="block space-y-1 text-xs font-medium">Poora naam<input required maxLength={80} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
          <label className="block space-y-1 text-xs font-medium">Sheher {accountType === "user" ? "(optional)" : ""}<input required={accountType === "worker"} maxLength={80} className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" /></label>
          {accountType === "worker" && <>
            <label className="block space-y-1 text-xs font-medium">Aapki service<select required className={inputCls} value={serviceId} onChange={(e) => setServiceId(e.target.value)}><option value="">Service chunein</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="block space-y-1 text-xs font-medium">Anubhav (saal)<input className={inputCls} type="number" min={0} max={60} value={exp} onChange={(e) => setExp(e.target.value)} /></label>
          </>}
        </>}
        <label className="block space-y-1 text-xs font-medium"><span className="inline-flex items-center gap-1"><Phone className="size-3" />Mobile number</span><input required className={inputCls} type="tel" inputMode="tel" maxLength={16} placeholder="10 ank ka mobile number" autoComplete="tel" value={mobile} onChange={(e) => { setMobile(e.target.value); setSent(false); setCode(""); setError(""); }} disabled={busy} /></label>
        {mode !== "login" && <>
          <Button type="button" variant="outline" className="w-full" disabled={busy || seconds > 0} onClick={sendCode}><MessageSquare />{seconds > 0 ? `Dobara bhejein (${seconds}s)` : sent ? "OTP dobara bhejein" : "OTP bhejein"}</Button>
          {sent && <label className="block space-y-1 text-xs font-medium">SMS ka OTP<input required className={inputCls} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" placeholder="6 ank ka OTP" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>}
        </>}
        <label className="block space-y-1 text-xs font-medium"><span className="inline-flex items-center gap-1"><KeyRound className="size-3" />{mode === "reset" ? "Naya password" : "Password"}</span><input required className={inputCls} type="password" minLength={6} maxLength={72} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="Kam se kam 6 akshar" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="w-full min-h-11" type="submit" disabled={busy || (mode !== "login" && !sent)}>{busy ? "Ruko..." : mode === "signup" ? "OTP verify karke account banayein" : mode === "reset" ? "Password badlein aur login karein" : "Mobile se login"}</Button>
      </form>
      <div className="flex flex-col items-center gap-1">
        <Button variant="link" size="sm" onClick={() => changeMode(mode === "signup" ? "login" : "signup")}>{mode === "signup" ? "Pehle se account hai? Login karein" : "Naya account banayein"}</Button>
        {mode === "login" && <Button variant="link" size="sm" onClick={() => changeMode("reset")}>Password bhool gaye?</Button>}
        {mode === "reset" && <Button variant="link" size="sm" onClick={() => changeMode("login")}>Login par wapas</Button>}
      </div>
    </div>
  );
}
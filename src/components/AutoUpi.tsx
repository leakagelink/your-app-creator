import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { inr } from "@/lib/store";
import { SectionTitle } from "@/components/AppShell";
import { disableReaderPhone, enableReaderPhone, readerPhoneStatus } from "@/lib/upi-reader";

const card = "rounded-3xl bg-glass/80 p-4 ring-1 ring-white/60";
type Device = { id: string; label: string; created_at: string; last_seen_at: string | null };
type Credit = { id: string; utr: string | null; amount_paise: number; sender: string; body: string; status: string; deposit_code: string | null; created_at: string };
const when = (v: string | null) => (v ? new Date(v).toLocaleString("en-IN") : "abhi tak koi SMS nahi");

export function AdminAutoUpi() {
  const [enabled, setEnabled] = useState(true);
  const [device, setDevice] = useState<Device | null>(null);
  const [credits, setCredits] = useState<Credit[]>([]);
  const [thisPhone, setThisPhone] = useState<{ granted: boolean; configured: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, d, c] = await Promise.all([
      supabase.from("app_settings").select("auto_upi_enabled").eq("id", 1).maybeSingle(),
      supabase.from("upi_reader_devices").select("id,label,created_at,last_seen_at").is("revoked_at", null).order("created_at", { ascending: false }).limit(1),
      supabase.from("upi_credits").select("*").order("created_at", { ascending: false }).limit(30),
    ]);
    setEnabled(s.data?.auto_upi_enabled ?? true);
    setDevice((d.data?.[0] as Device | undefined) ?? null);
    setCredits((c.data ?? []) as Credit[]);
  }, []);
  useEffect(() => { void load(); void readerPhoneStatus().then(setThisPhone).catch(() => setThisPhone(null)); }, [load]);

  const connect = async () => {
    setBusy(true);
    try {
      const result = await enableReaderPhone();
      if ("error" in result) { toast.error(result.error); return; }
      const { error } = await supabase.rpc("admin_register_upi_reader", { _token_hash: result.hash, _label: navigator.userAgent.match(/Android[^;)]*;?\s*([^;)]+)/)?.[1]?.trim() ?? "Android phone" });
      if (error) { await disableReaderPhone(); toast.error(error.message); return; }
      toast.success("Yeh phone ab payment reader hai");
      setThisPhone(await readerPhoneStatus());
      void load();
    } catch { toast.error("Phone connect nahi hua"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_revoke_upi_reader");
    await disableReaderPhone().catch(() => undefined);
    setBusy(false);
    if (error) toast.error(error.message); else { toast.success("Payment reader band kar diya"); setThisPhone(await readerPhoneStatus().catch(() => null)); void load(); }
  };
  const toggle = async () => {
    const { error } = await supabase.rpc("admin_set_auto_upi", { _enabled: !enabled });
    if (error) toast.error(error.message); else { setEnabled(!enabled); toast.success(!enabled ? "Automatic approve chalu" : "Automatic approve band"); }
  };

  return <>
    <section className={`${card} space-y-3`}>
      <SectionTitle tag={enabled ? "Chalu" : "Band"}>Automatic UPI payment</SectionTitle>
      <p className="text-xs text-ink-soft">Aapke phone par bank ka "paisa aaya" SMS aate hi customer ka deposit apne aap approve ho jata hai. Sirf bank ke paise aane wale SMS padhe jate hain — OTP ya doosre SMS nahi.</p>
      <div className="rounded-2xl bg-ink/5 p-3 text-xs">
        {device ? <><p className="font-bold text-ink">📱 Reader phone juda hai — {device.label || "Android phone"}</p><p className="text-ink-soft">Aakhri SMS: {when(device.last_seen_at)}</p></> : <p className="font-bold text-ink">Abhi koi reader phone juda nahi hai</p>}
        {thisPhone === null ? <p className="mt-1 text-ink-soft">Phone jodne ke liye naya Android app install karke admin login karein aur yahin button dabayein.</p> : thisPhone.configured && !thisPhone.granted ? <p className="mt-1 font-bold text-red">Is phone par SMS permission band hai — dobara jodein.</p> : null}
      </div>
      <button disabled={busy} onClick={() => void connect()} className="w-full rounded-2xl bg-volt py-3 text-sm font-bold text-white disabled:opacity-50">{device ? "Is phone ko dobara jodein" : "Is phone ko payment reader banayein"}</button>
      <div className="flex gap-2">
        <button onClick={() => void toggle()} className="flex-1 rounded-2xl bg-ink/5 py-2.5 text-xs font-bold">{enabled ? "Automatic approve band karein" : "Automatic approve chalu karein"}</button>
        {device ? <button disabled={busy} onClick={() => void disconnect()} className="flex-1 rounded-2xl bg-red/10 py-2.5 text-xs font-bold text-red">Reader phone hatayein</button> : null}
      </div>
    </section>
    <section><SectionTitle tag={`${credits.length}`}>Bank se aaye payment</SectionTitle>
      {credits.map((c) => <div key={c.id} className={`mb-2 ${card}`}><div className="flex justify-between gap-2"><div className="min-w-0"><p className="font-mono text-sm font-bold">{inr(c.amount_paise / 100)}</p><p className="text-[10px] text-ink-soft">{c.sender} · {when(c.created_at)}</p><p className="text-xs">Ref: <span className="font-mono font-bold">{c.utr ?? "—"}</span></p></div><span className={`shrink-0 text-[10px] font-bold ${c.status === "matched" ? "text-volt" : "text-amber"}`}>{c.status === "matched" ? `Juda ✓ ${c.deposit_code ?? ""}` : "Kisi deposit se nahi juda"}</span></div><p className="mt-1 break-words text-[10px] text-ink-soft">{c.body}</p></div>)}
      {credits.length === 0 ? <p className="text-center text-xs text-ink-soft">Abhi tak bank ka koi payment SMS nahi aaya.</p> : null}
    </section>
  </>;
}

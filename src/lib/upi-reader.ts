// Bridge to the Android app's bank-SMS reader. Only works inside the installed app.
import { newReaderToken, sha256Hex } from "./upi-sms";

type ReaderStatus = { granted: boolean; configured: boolean };
type ReaderPlugin = {
  status(): Promise<ReaderStatus>;
  enable(options: { token: string; endpoint: string }): Promise<ReaderStatus>;
  disable(): Promise<void>;
  flush(): Promise<void>;
};

async function plugin(): Promise<ReaderPlugin | null> {
  const { Capacitor, registerPlugin } = await import("@capacitor/core");
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("UpiSms")) return null;
  return registerPlugin<ReaderPlugin>("UpiSms");
}

export async function readerPhoneStatus(): Promise<ReaderStatus | null> {
  const p = await plugin();
  if (!p) return null;
  const status = await p.status();
  if (status.configured) void p.flush().catch(() => undefined);
  return status;
}

/** Asks for SMS permission and stores a fresh key on this phone. Returns the key's hash to register. */
export async function enableReaderPhone(): Promise<{ hash: string } | { error: string }> {
  const p = await plugin();
  if (!p) return { error: "Yeh button naye Android app ke andar se dabayein" };
  const token = newReaderToken();
  const status = await p.enable({ token, endpoint: `${window.location.origin}/api/public/upi-sms` });
  if (!status.granted) { await p.disable(); return { error: "SMS permission nahi mili — permission dein" }; }
  return { hash: await sha256Hex(token) };
}

export async function disableReaderPhone() {
  const p = await plugin();
  if (p) await p.disable();
}

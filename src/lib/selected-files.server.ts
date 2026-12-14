import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export async function publishedApkLink(): Promise<{ url: string | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: release, error } = await supabaseAdmin.from("app_release")
    .select("apk_path").eq("id", 1).maybeSingle();
  if (error || !release?.apk_path) return { url: null };
  const signed = await supabaseAdmin.storage.from("app-apk")
    .createSignedUrl(release.apk_path, 60, { download: "BadreElectrician.apk" });
  return { url: signed.error ? null : signed.data.signedUrl };
}

export async function savedMerchantQrLink(caller: SupabaseClient<Database>, path: string): Promise<{ url: string | null }> {
  // Read as the verified caller before using privileged signing.
  const { data: settings, error } = await caller.from("app_settings")
    .select("merchant_qr_path").eq("id", 1).maybeSingle();
  if (error || !settings?.merchant_qr_path || settings.merchant_qr_path !== path)
    return { url: null };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const signed = await supabaseAdmin.storage.from("merchant-qr")
    .createSignedUrl(settings.merchant_qr_path, 60);
  return { url: signed.error ? null : signed.data.signedUrl };
}
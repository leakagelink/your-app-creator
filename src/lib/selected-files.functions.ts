import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// No path input: the public caller cannot request old or unpublished uploads.
export const getPublishedApkLink = createServerFn({ method: "GET" })
  .handler(async (): Promise<{ url: string | null }> => {
    const { publishedApkLink } = await import("./selected-files.server");
    return publishedApkLink();
  });

export const getSavedMerchantQrLink = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ path: z.string().min(1).max(1024) }))
  .handler(async ({ data, context }): Promise<{ url: string | null }> => {
    const { savedMerchantQrLink } = await import("./selected-files.server");
    return savedMerchantQrLink(context.supabase, data.path);
  });
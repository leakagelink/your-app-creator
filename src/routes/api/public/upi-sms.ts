import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { parseUpiCreditSms, sha256Hex } from "@/lib/upi-sms";

const Input = z.object({ sender: z.string().min(1).max(30), body: z.string().min(1).max(2000) });
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

// Called by the admin's registered payment-reader phone when a bank SMS arrives.
export const Route = createFileRoute("/api/public/upi-sms")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const header = request.headers.get("authorization") ?? "";
        const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
        if (!/^[0-9a-f]{64}$/.test(token)) return json({ ok: false }, 401);
        const raw = await request.text();
        if (raw.length > 6000) return json({ ok: false }, 413);
        let input: z.infer<typeof Input>;
        try { input = Input.parse(JSON.parse(raw)); } catch { return json({ ok: false }, 400); }

        const credit = parseUpiCreditSms(input.sender, input.body);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        // The database checks the phone's key before it saves or matches anything.
        const { data, error } = await supabaseAdmin.rpc("record_upi_credit", {
          _token_hash: await sha256Hex(token),
          _sender: input.sender.trim(),
          _body: credit ? input.body : "",
          _amount_paise: credit?.amountPaise ?? 0,
          _utr: credit?.utr ?? "",
        });
        if (error) { console.error("record_upi_credit failed", error.message); return json({ ok: false }, 500); }
        if (data === "unauthorized") return json({ ok: false }, 401);
        return json({ ok: true, result: data });
      },
    },
  },
});

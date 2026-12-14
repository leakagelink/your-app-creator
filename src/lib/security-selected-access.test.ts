import { describe, expect, test } from "vitest";
import { loadEnv } from "vite";

// Integration checks use only the app's public key, never privileged credentials.
const env = loadEnv("development", process.cwd(), "VITE_SUPABASE_");
const url = env["VITE_SUPABASE_URL"];
const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url || !key) throw new Error("Public app connection required for access tests");
const headers = { apikey: key, "Content-Type": "application/json" };
const request = (path: string, init?: RequestInit) => fetch(`${url}${path}`, { ...init, headers });

describe("selected security access rules (live public client)", () => {
  test("signed-out visitors can read commission but not bank settings", async () => {
    const commission = await request("/rest/v1/app_settings?select=id,commission_percent&id=eq.1");
    expect(commission.status).toBe(200);
    expect(await commission.json()).toHaveLength(1);
    const bank = await request("/rest/v1/app_settings?select=merchant_account_number&id=eq.1");
    expect(bank.status).toBe(401);
  });

  test("public clients cannot list or directly sign even the published APK", async () => {
    const releaseResponse = await request("/rest/v1/app_release?select=apk_path&id=eq.1");
    expect(releaseResponse.status).toBe(200);
    const releases = await releaseResponse.json() as { apk_path: string | null }[];
    const path = releases[0]?.apk_path;
    const listing = await request("/storage/v1/object/list/app-apk", { method: "POST", body: JSON.stringify({ prefix: "", limit: 100 }) });
    expect(listing.status).toBe(200);
    const files = await listing.json() as { name: string }[];
    expect(files).toEqual([]);
    if (path) {
      const signed = await request(`/storage/v1/object/sign/app-apk/${path}`, { method: "POST", body: JSON.stringify({ expiresIn: 60 }) });
      expect(signed.status).toBe(400);
    }
  });

  test("signed-out visitors cannot list merchant QR images", async () => {
    const listing = await request("/storage/v1/object/list/merchant-qr", { method: "POST", body: JSON.stringify({ prefix: "", limit: 100 }) });
    expect(listing.status).toBe(200);
    expect(await listing.json()).toEqual([]);
  });
});
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  release: vi.fn(),
  settings: vi.fn(),
  sign: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.release }) }) }),
    storage: { from: () => ({ createSignedUrl: mocks.sign }) },
  },
}));
import { publishedApkLink as apk, savedMerchantQrLink } from "./selected-files.server";

const caller = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.settings }) }) }) };
const qr = (path: string) => savedMerchantQrLink(caller as unknown as Parameters<typeof savedMerchantQrLink>[0], path);

beforeEach(() => { vi.resetAllMocks(); });
describe("sign only admin-selected files", () => {
  test("only the current APK is signed", async () => {
    mocks.release.mockResolvedValue({ data: { apk_path: "current.apk" }, error: null });
    mocks.sign.mockResolvedValue({ data: { signedUrl: "https://example.test/current" }, error: null });
    expect(await apk()).toEqual({ url: "https://example.test/current" });
    expect(mocks.sign).toHaveBeenCalledWith("current.apk", 60, { download: "BadreElectrician.apk" });
  });
  test("no release means no file is signed", async () => {
    mocks.release.mockResolvedValue({ data: null, error: null });
    expect(await apk()).toEqual({ url: null });
    expect(mocks.sign).not.toHaveBeenCalled();
  });
  test("a requested QR different from the saved QR is rejected", async () => {
    mocks.settings.mockResolvedValue({ data: { merchant_qr_path: "saved.png" }, error: null });
    expect(await qr("other.png")).toEqual({ url: null });
    expect(mocks.sign).not.toHaveBeenCalled();
  });
  test("the saved QR can be signed after caller-scoped settings lookup", async () => {
    mocks.settings.mockResolvedValue({ data: { merchant_qr_path: "saved.png" }, error: null });
    mocks.sign.mockResolvedValue({ data: { signedUrl: "https://example.test/saved" }, error: null });
    expect(await qr("saved.png")).toEqual({ url: "https://example.test/saved" });
    expect(mocks.sign).toHaveBeenCalledWith("saved.png", 60);
  });
});
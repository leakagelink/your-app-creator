// Reads a bank "money received" SMS. Client-safe: no secrets here.
export type UpiCredit = { amountPaise: number; utr: string | null };

const CREDIT = /\b(credited|received|deposited)\b/i;
const NOT_CREDIT = /\b(debited|otp|one time password|will be|requested|request|due|failed|declined|reversed|refund)\b/i;
const AMOUNT = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
const REF_KEYWORD = /(?:upi|ref|rrn|utr|txn|transaction)[^0-9\n]{0,25}([0-9]{12})(?![0-9])/i;
const REF_ANY = /(?<![0-9])([0-9]{12})(?![0-9])/;

/** Bank messages come from a named sender (e.g. "VM-HDFCBK"), never a plain phone number. */
export function isBankSender(sender: string) {
  return /^[A-Za-z0-9-]{3,15}$/.test(sender) && /[A-Za-z]/.test(sender);
}

export function parseUpiCreditSms(sender: string, body: string): UpiCredit | null {
  if (!isBankSender(sender.trim())) return null;
  if (!CREDIT.test(body) || NOT_CREDIT.test(body)) return null;
  const amount = AMOUNT.exec(body)?.[1];
  if (!amount) return null;
  const amountPaise = Math.round(Number(amount.replace(/,/g, "")) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise <= 0 || amountPaise > 1_000_000_00) return null;
  const utr = REF_KEYWORD.exec(body)?.[1] ?? REF_ANY.exec(body)?.[1] ?? null;
  return { amountPaise, utr };
}

export async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function newReaderToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}

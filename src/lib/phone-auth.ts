/** Returns the 10-digit Indian mobile, or null when the input is not one. */
export function normalizeIndianMobile(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** Auth accounts need an email, so a phone account uses this fixed address. */
export function phoneLoginEmail(mobile: string): string {
  return `91${mobile}@phone.badreelectricianservice.online`;
}

export const MIN_PASSWORD_LENGTH = 6;

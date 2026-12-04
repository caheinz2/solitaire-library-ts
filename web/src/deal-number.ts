// Parsing for the deal-number dialog. Kept apart from the DOM so the rules
// can be unit tested.

// Nine digits stays inside the 32-bit range the seeded RNG works in
// (mulberry32 truncates its seed with `| 0`), so every number the dialog
// accepts is a different deal.
export const MAX_DEAL_DIGITS = 9;

// What the field keeps of whatever was typed or pasted: digits only, at most
// MAX_DEAL_DIGITS of them.
export const sanitizeDealInput = (raw: string): string =>
  raw.replace(/\D/g, "").slice(0, MAX_DEAL_DIGITS);

// The deal number the field holds, or null if it can't be dealt (empty, zero,
// anything but digits, or too long).
export const parseDealNumber = (text: string): number | null => {
  if (!/^\d+$/.test(text)) return null;
  const digits = text.replace(/^0+/, "");
  if (digits.length === 0 || digits.length > MAX_DEAL_DIGITS) return null;
  return Number(digits);
};

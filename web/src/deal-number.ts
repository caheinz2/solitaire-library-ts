// Parsing for the deal-number dialog. Kept apart from the DOM so the rules
// can be unit tested.

// Nine digits stays inside the 32-bit range the seeded RNG works in
// (mulberry32 truncates its seed with `| 0`), so every number the dialog
// accepts is a different deal.
export const MAX_DEAL_DIGITS = 9;

// How many digits the field will hold. Longer than MAX_DEAL_DIGITS on purpose:
// a pasted number that is too long stays too long, and is rejected, instead of
// being cut down to a different deal the player never asked for.
export const MAX_FIELD_DIGITS = MAX_DEAL_DIGITS + 3;

// What the field keeps of whatever was typed or pasted: digits only (full-width
// digits from phone and IME keyboards count), at most MAX_FIELD_DIGITS.
export const sanitizeDealInput = (raw: string): string =>
  raw
    .replace(/[\uFF10-\uFF19]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/\D/g, "")
    .slice(0, MAX_FIELD_DIGITS);

// The deal number the field holds, or null if it can't be dealt (empty, zero,
// anything but digits, or too long).
export const parseDealNumber = (text: string): number | null => {
  if (!/^\d+$/.test(text)) return null;
  const digits = text.replace(/^0+/, "");
  if (digits.length === 0 || digits.length > MAX_DEAL_DIGITS) return null;
  return Number(digits);
};

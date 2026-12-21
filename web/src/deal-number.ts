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

// What a deal link's URL hash asks for. "invalid" carries what the deal
// dialog's field should show, so a mistyped link can be fixed there rather
// than ignored (issue #87).
export type DealLink =
  | { readonly kind: "none" }
  | { readonly kind: "deal"; readonly seed: number }
  | { readonly kind: "invalid"; readonly field: string };

export const readDealLink = (hash: string): DealLink => {
  const raw = hash.replace(/^#/, "");
  if (raw === "") return { kind: "none" };
  const seed = parseDealNumber(raw);
  if (seed !== null) return { kind: "deal", seed };
  // Links are percent-encoded, so full-width digits arrive as %EF%BC%91 and
  // the like.
  let text: string;
  try {
    text = decodeURIComponent(raw);
  } catch {
    // Malformed encoding: drop the escapes, whose hex would read as digits.
    text = raw.replace(/%[0-9a-f]{2}/gi, "");
  }
  return { kind: "invalid", field: sanitizeDealInput(text) };
};

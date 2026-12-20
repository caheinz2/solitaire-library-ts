// The shipped answers to "can deal N be won?" (issue #63), worked out once for
// every random deal by web/presolve. Two bits per deal after a short header,
// about 25 KB for 99,999 deals.

import type { SolveVerdict } from "@caheinz2/solitaire-core";

// In web/public, so the build copies it as it is and the service worker
// precaches it for offline play.
export const PRESOLVED_FILE = "winnable-deals.bin";

// The header: the letters WIN and the format's version, then two 32-bit
// little-endian numbers, the fingerprint of the rules the answers were worked
// out under (web/presolve/fingerprint.ts) and how many deals there are.
const MAGIC = [0x57, 0x49, 0x4e, 1];
const HEADER_BYTES = 12;

const CODES: ReadonlyArray<SolveVerdict> = ["unknown", "winnable", "unwinnable"];

export type PresolvedDeals = Readonly<{
  fingerprint: number;
  // Deals 1 to `count` are covered.
  count: number;
  // Null for a deal that isn't covered. "unknown" means the pre-solve looked
  // and couldn't settle it.
  verdictFor: (seed: number) => SolveVerdict | null;
}>;

// `verdicts[0]` is deal 1.
export const encodePresolved = (
  verdicts: ReadonlyArray<SolveVerdict>,
  fingerprint: number,
): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(HEADER_BYTES + Math.ceil(verdicts.length / 4));
  bytes.set(MAGIC);
  const header = new DataView(bytes.buffer);
  header.setUint32(4, fingerprint, true);
  header.setUint32(8, verdicts.length, true);
  verdicts.forEach((verdict, index) => {
    bytes[HEADER_BYTES + (index >> 2)]! |= CODES.indexOf(verdict) << (2 * (index & 3));
  });
  return bytes;
};

// Returns null for anything that isn't a whole file in this format.
export const decodePresolved = (bytes: Uint8Array): PresolvedDeals | null => {
  if (bytes.length < HEADER_BYTES || MAGIC.some((byte, index) => bytes[index] !== byte)) {
    return null;
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = header.getUint32(8, true);
  if (bytes.length !== HEADER_BYTES + Math.ceil(count / 4)) return null;
  return {
    fingerprint: header.getUint32(4, true),
    count,
    verdictFor: (seed) => {
      if (!Number.isInteger(seed) || seed < 1 || seed > count) return null;
      const index = seed - 1;
      return CODES[(bytes[HEADER_BYTES + (index >> 2)]! >> (2 * (index & 3))) & 3] ?? null;
    },
  };
};

// Long enough for a slow connection; after that the live search is quicker.
const LOAD_TIMEOUT_MS = 5_000;

// Loads the answers the first time one is wanted, so they cost nothing at
// startup, and keeps them. Gives null if they can't be had, and tries again
// the next time. A page still open after a deploy gets the new build's file,
// which is fine: the answers are the same or better, and a change of format
// fails to decode and counts as not having them.
export const createPresolvedLoader = (
  url: string,
  fetchFile: (url: string, init: RequestInit) => Promise<Response> = (...args) => fetch(...args),
): (() => Promise<PresolvedDeals | null>) => {
  let loaded: PresolvedDeals | null = null;
  return async () => {
    if (loaded) return loaded;
    try {
      const response = await fetchFile(url, { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
      if (response.ok) loaded = decodePresolved(new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      console.warn("pre-solved deals not available", error);
    }
    return loaded;
  };
};

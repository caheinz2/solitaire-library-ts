import { jest } from "@jest/globals";
import type { SolveVerdict } from "@caheinz2/solitaire-core";
import { createPresolvedLoader, decodePresolved, encodePresolved } from "../src/presolved";

const VERDICTS: ReadonlyArray<SolveVerdict> = [
  "winnable",
  "unknown",
  "unwinnable",
  "winnable",
  "unwinnable",
];
const FILE = encodePresolved(VERDICTS, 0xfedcba98);

describe("pre-solved deals file", () => {
  it("gives back what was put in, with deal 1 first", () => {
    const deals = decodePresolved(FILE);
    expect(deals?.count).toBe(5);
    expect(deals?.fingerprint).toBe(0xfedcba98);
    expect([1, 2, 3, 4, 5].map((seed) => deals?.verdictFor(seed))).toEqual(VERDICTS);
  });

  it("has no answer for deals it doesn't cover", () => {
    const deals = decodePresolved(FILE);
    for (const seed of [0, -1, 1.5, 6, 8, 123_456_789]) {
      expect(deals?.verdictFor(seed)).toBeNull();
    }
  });

  it("refuses anything that isn't a whole file of this format", () => {
    const otherVersion = FILE.slice();
    otherVersion[3] = 2;
    const html = new TextEncoder().encode("<!doctype html><title>404</title>");
    for (const bytes of [new Uint8Array(), FILE.slice(0, -1), otherVersion, html]) {
      expect(decodePresolved(bytes)).toBeNull();
    }
  });
});

describe("createPresolvedLoader", () => {
  it("loads once and keeps the answers", async () => {
    let calls = 0;
    const load = createPresolvedLoader("deals.bin", (url) => {
      calls += 1;
      expect(url).toBe("deals.bin");
      return Promise.resolve(new Response(FILE));
    });
    expect((await load())?.verdictFor(1)).toBe("winnable");
    expect((await load())?.verdictFor(3)).toBe("unwinnable");
    expect(calls).toBe(1);
  });

  it("gives null when the file can't be had, and tries again next time", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const answers = [
      () => Promise.reject(new Error("offline")),
      () => Promise.resolve(new Response("gone", { status: 404 })),
      () => Promise.resolve(new Response(FILE)),
    ];
    const load = createPresolvedLoader("deals.bin", () => answers.shift()!());
    expect(await load()).toBeNull();
    expect(await load()).toBeNull();
    expect((await load())?.count).toBe(5);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

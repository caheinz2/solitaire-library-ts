import { parseUsageEvent } from "../src/usage-event.js";

const start = { event: "start", game: "0123456789abcdef".repeat(2), seed: 4821, build: "Ab_c-123" };
const outcome = { ...start, event: "outcome", result: "won", moves: 120, seconds: 345 };
const parse = (value: unknown) => parseUsageEvent(JSON.stringify(value));

describe("parseUsageEvent", () => {
  it("accepts a start and every kind of outcome", () => {
    expect(parse(start)).toEqual(start);
    for (const result of ["won", "stuck", "abandoned"]) {
      expect(parse({ ...outcome, result })).toEqual({ ...outcome, result });
    }
  });

  it.each([
    ["no body", ""],
    ["broken JSON", "{"],
    ["null", "null"],
    ["an array", "[]"],
  ])("rejects %s", (_, body) => {
    expect(parseUsageEvent(body)).toBeNull();
  });

  it.each([
    ["an unknown event", { ...start, event: "undo" }],
    ["an extra field", { ...start, device: "phone" }],
    ["a start with outcome fields", { ...outcome, event: "start" }],
    ["an outcome without its result", { ...start, event: "outcome" }],
    ["an unknown result", { ...outcome, result: "lost" }],
    ["a malformed game id", { ...start, game: "abc" }],
    ["seed zero", { ...start, seed: 0 }],
    ["a ten-digit seed", { ...start, seed: 1_000_000_000 }],
    ["a seed as text", { ...start, seed: "4821" }],
    ["a build id with a line break", { ...start, build: "abc\n" }],
    ["negative moves", { ...outcome, moves: -1 }],
    ["fractional seconds", { ...outcome, seconds: 1.5 }],
  ])("rejects %s", (_, value) => {
    expect(parse(value)).toBeNull();
  });
});

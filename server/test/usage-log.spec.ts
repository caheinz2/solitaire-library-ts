import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LogEntry } from "../src/usage-event.js";
import { createUsageLog, logFiles } from "../src/usage-log.js";

const entry = (seed: number): LogEntry => ({
  time: "2026-12-20T10:00:00.000Z",
  ip: "203.0.113.7",
  event: "start",
  game: "a".repeat(32),
  seed,
  build: "dev",
});
const LINE_BYTES = JSON.stringify(entry(1)).length + 1;

describe("createUsageLog", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "usage-log-"));
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  const seedsIn = (file: string): number[] =>
    readFileSync(file, "utf8")
      .trimEnd()
      .split("\n")
      .map((line) => (JSON.parse(line) as LogEntry).seed);

  it("appends one line per entry, also after a restart", () => {
    const path = join(dir, "new", "usage.jsonl");
    const limits = { maxBytes: 10_000, keep: 2 };
    createUsageLog(path, limits)(entry(1));
    createUsageLog(path, limits)(entry(2));

    expect(seedsIn(path)).toEqual([1, 2]);
  });

  it("rotates at the size cap and drops the oldest file", () => {
    const path = join(dir, "usage.jsonl");
    const maxBytes = LINE_BYTES * 2;
    const log = createUsageLog(path, { maxBytes, keep: 2 });
    for (let seed = 1; seed <= 9; seed += 1) log(entry(seed));

    const files = logFiles(path, 2);
    expect(files.map(seedsIn)).toEqual([[5, 6], [7, 8], [9]]);
    expect(readdirSync(dir)).toHaveLength(3);
    for (const file of files) expect(statSync(file).size).toBeLessThanOrEqual(maxBytes);
  });
});

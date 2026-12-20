import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";
import type { LogEntry } from "./usage-event.js";

/** The log's files, oldest first: usage.jsonl.4 … usage.jsonl.1, usage.jsonl. */
export const logFiles = (path: string, keep: number): string[] => [
  ...Array.from({ length: keep }, (_, index) => `${path}.${keep - index}`),
  path,
];

/**
 * Appends entries to `path` as JSON lines. A file that would pass `maxBytes`
 * is first moved to `path.1` (`.1` to `.2` and so on, dropping the oldest past
 * `keep`), so the log never takes more than `maxBytes * (keep + 1)`.
 *
 * Writes are synchronous: there are two small ones per game, and it means
 * lines and rotations can't interleave.
 */
export const createUsageLog = (
  path: string,
  { maxBytes, keep }: Readonly<{ maxBytes: number; keep: number }>,
): ((entry: LogEntry) => void) => {
  mkdirSync(dirname(path), { recursive: true });
  const rotate = (): void => {
    const files = logFiles(path, keep);
    for (const [index, file] of files.entries()) {
      const older = files[index - 1];
      if (older !== undefined && existsSync(file)) renameSync(file, older);
    }
  };
  return (entry) => {
    const line = `${JSON.stringify(entry)}\n`;
    const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
    if (size > 0 && size + Buffer.byteLength(line) > maxBytes) rotate();
    appendFileSync(path, line);
  };
};

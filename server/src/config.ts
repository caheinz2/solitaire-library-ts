import { resolve } from "node:path";

// Shared by the server and the summary script, so both read the same log.
export const LOG_PATH = resolve(process.env.USAGE_LOG ?? "data/usage.jsonl");

// About 50,000 events a file, and at most 100 MB in all.
export const LOG_LIMITS = { maxBytes: 10_000_000, keep: 9 } as const;

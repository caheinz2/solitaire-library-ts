// Solves every random deal and writes web/public/winnable-deals.bin.
//
//   npm run presolve -- [--levels N] [--workers N]
//
// This takes hours. It can be stopped at any time and run again: results are
// added to web/presolve/progress.log as they come, and deals already settled
// are skipped. Each level goes over the deals the one before left unknown,
// with more effort (solve-seed.ts); --levels 3 stops after level 2. The file
// is written after every level, so it's usable after the first.
//
// The app and the tests only use the .bin. Delete the log to start over. That
// is needed after a change to the rules or the shuffle (the log is refused
// then), and after fixing a bug in the search that could have given a wrong
// answer (which nothing but you will notice).
//
// Needs a Node that runs TypeScript files directly: 22.18 or later.

import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { PRESOLVED_FILE, encodePresolved } from "../src/presolved.ts";
import { MAX_RANDOM_SEED } from "../src/rng.ts";
import { DealSearch } from "../src/search/deal-search.ts";
import { rulesFingerprint } from "./fingerprint.ts";
import { LEVELS, TABLE_BITS, solveSeed } from "./solve-seed.ts";

const LOG = fileURLToPath(new URL("./progress.log", import.meta.url));
const OUTPUT = fileURLToPath(new URL(`../public/${PRESOLVED_FILE}`, import.meta.url));
const REPORT_MS = 30_000;

if (isMainThread) {
  await main();
} else {
  const search = new DealSearch(TABLE_BITS);
  parentPort.on("message", ({ seed, level }) => {
    parentPort.postMessage({ seed, level, verdict: solveSeed(search, seed, level) });
  });
}

async function main() {
  const { values } = parseArgs({
    options: { levels: { type: "string" }, workers: { type: "string" } },
  });
  const levels = Math.min(positive("levels", values.levels ?? LEVELS.length), LEVELS.length);
  const workerCount = positive("workers", values.workers ?? availableParallelism());
  const fingerprint = rulesFingerprint();
  const results = readLog(fingerprint);

  const workers = Array.from({ length: workerCount }, () => new Worker(new URL(import.meta.url)));
  for (let level = 0; level < levels; level += 1) {
    const todo = [];
    for (let seed = 1; seed <= MAX_RANDOM_SEED; seed += 1) {
      const result = results.get(seed);
      if (!result || (result.verdict === "unknown" && result.level < level)) todo.push(seed);
    }
    if (todo.length > 0) await runLevel(workers, level, todo, results);
    writeOutput(results, fingerprint);
  }
  await Promise.all(workers.map((worker) => worker.terminate()));
}

function positive(name, value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Error(`--${name} must be 1 or more`);
  return number;
}

// Log lines are "seed level verdict", after a first line with the fingerprint.
function readLog(fingerprint) {
  const results = new Map();
  if (!existsSync(LOG) || statSync(LOG).size === 0) {
    writeFileSync(LOG, `rules ${fingerprint}\n`);
    return results;
  }
  const text = readFileSync(LOG, "utf8");
  // Being stopped can cut the last line short.
  if (!text.endsWith("\n")) appendFileSync(LOG, "\n");
  const [first, ...lines] = text.split("\n");
  if (first !== `rules ${fingerprint}`) {
    throw new Error("progress.log is from other rules: delete it to start over");
  }
  for (const line of lines) {
    const match = /^(\d+) (\d+) (winnable|unwinnable|unknown)$/.exec(line);
    if (match) results.set(Number(match[1]), { level: Number(match[2]), verdict: match[3] });
  }
  return results;
}

function runLevel(workers, level, todo, results) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let next = 0;
    let done = 0;
    const report = () => {
      const left = ((Date.now() - started) / Math.max(done, 1)) * (todo.length - done);
      const counts = JSON.stringify(countVerdicts(results));
      const minutes = Math.round(left / 60_000);
      console.log(`level ${level}: ${done}/${todo.length}, about ${minutes} min left ${counts}`);
    };
    const timer = setInterval(report, REPORT_MS);
    const finish = (settle) => {
      clearInterval(timer);
      // By name: without one, this also removes the listeners Node itself
      // relies on, and the next level would never hear from the workers.
      for (const worker of workers) {
        worker.removeAllListeners("message");
        worker.removeAllListeners("error");
      }
      report();
      settle();
    };
    const give = (worker) => {
      if (next < todo.length) worker.postMessage({ seed: todo[next++], level });
    };
    for (const worker of workers) {
      worker.on("error", (error) => finish(() => reject(error)));
      worker.on("message", (result) => {
        appendFileSync(LOG, `${result.seed} ${result.level} ${result.verdict}\n`);
        results.set(result.seed, result);
        done += 1;
        if (done === todo.length) finish(resolve);
        else give(worker);
      });
      give(worker);
    }
  });
}

function countVerdicts(results) {
  const counts = { winnable: 0, unwinnable: 0, unknown: 0 };
  for (const { verdict } of results.values()) counts[verdict] += 1;
  return counts;
}

function writeOutput(results, fingerprint) {
  const verdicts = Array.from(
    { length: MAX_RANDOM_SEED },
    (_, index) => results.get(index + 1)?.verdict ?? "unknown",
  );
  writeFileSync(OUTPUT, encodePresolved(verdicts, fingerprint));
  console.log(`wrote ${OUTPUT}`, countVerdicts(results));
}

import type { GameResult, LogEntry } from "./usage-event.js";

type Game = { start?: LogEntry; result?: GameResult };

// Lines are written whole, but a crash or a full disk can cut the last one.
const parseLine = (line: string): LogEntry[] => {
  try {
    return [JSON.parse(line) as LogEntry];
  } catch {
    return [];
  }
};

const percent = (part: number, whole: number): string =>
  whole === 0 ? "--" : `${Math.round((part / whole) * 100)}%`;

const countBy = (values: ReadonlyArray<string>): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
};

/** A plain-text report on the log's contents. Days are in UTC. */
export const summarise = (log: string): string => {
  const entries = log.split("\n").flatMap(parseLine);
  // By game id, so an outcome sent twice (two tabs share one saved game)
  // counts once. A win stands whatever the other tab said.
  const games = new Map<string, Game>();
  for (const entry of entries) {
    const game = games.get(entry.game) ?? {};
    if (entry.event === "start") game.start = entry;
    else if (game.result !== "won") game.result = entry.result;
    games.set(entry.game, game);
  }

  const all = [...games.values()];
  const starts = all.flatMap(({ start }) => (start ? [start] : []));
  const results = countBy(all.map(({ result }) => result ?? "unfinished"));
  const won = results.get("won") ?? 0;
  const seeds = [...countBy(starts.map(({ seed }) => `#${seed}`))]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const table = (rows: Iterable<readonly [string, number]>): string[] =>
    [...rows].map(([label, count]) => `  ${label.padEnd(12)} ${count}`);
  return [
    `Games: ${games.size}   Addresses: ${new Set(entries.map(({ ip }) => ip)).size}`,
    `Win rate: ${percent(won, games.size)} of games played`,
    "",
    "Results",
    ...table(results),
    "",
    "Games started per day",
    ...table(countBy(starts.map(({ time }) => time.slice(0, 10)))),
    "",
    "Deals played more than once",
    ...(seeds.length > 0 ? table(seeds) : ["  none"]),
  ].join("\n");
};

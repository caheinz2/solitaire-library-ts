// What the web app may send (web/src/usage.ts builds it). The owner chose
// these fields and no others (issue #69), so anything extra is rejected rather
// than quietly logged.

export type GameResult = "won" | "stuck" | "abandoned";

type GameFields = Readonly<{
  /** Random per game: pairs a start with its outcome, and nothing else. */
  game: string;
  seed: number;
  build: string;
}>;

export type UsageEvent =
  | (GameFields & Readonly<{ event: "start" }>)
  | (GameFields &
      Readonly<{ event: "outcome"; result: GameResult; moves: number; seconds: number }>);

/** One line of the log: the event, plus what only the server knows. */
export type LogEntry = Readonly<{ time: string; ip: string }> & UsageEvent;

const START_KEYS = ["event", "game", "seed", "build"];
const OUTCOME_KEYS = [...START_KEYS, "result", "moves", "seconds"];
const RESULTS: ReadonlyArray<unknown> = ["won", "stuck", "abandoned"] satisfies GameResult[];

// The deal dialog takes up to nine digits.
const MAX_SEED = 999_999_999;
// Far past any real game; they only keep junk out of the log.
const MAX_MOVES = 1_000_000;
const MAX_SECONDS = 1_000_000_000;

const isIntegerIn = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

const matches = (value: unknown, pattern: RegExp): value is string =>
  typeof value === "string" && pattern.test(value);

const hasExactly = (value: object, keys: ReadonlyArray<string>): boolean =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

/** The event in a request body, or null if it isn't exactly one. */
export const parseUsageEvent = (body: string): UsageEvent | null => {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { event, game, seed, build, result, moves, seconds } = value as Record<string, unknown>;
  if (
    !matches(game, /^[0-9a-f]{32}$/) ||
    !isIntegerIn(seed, 1, MAX_SEED) ||
    !matches(build, /^[\w-]{1,32}$/)
  ) {
    return null;
  }
  if (event === "start" && hasExactly(value, START_KEYS)) return { event, game, seed, build };
  if (
    event === "outcome" &&
    hasExactly(value, OUTCOME_KEYS) &&
    RESULTS.includes(result) &&
    isIntegerIn(moves, 0, MAX_MOVES) &&
    isIntegerIn(seconds, 0, MAX_SECONDS)
  ) {
    return { event, game, seed, build, result: result as GameResult, moves, seconds };
  }
  return null;
};

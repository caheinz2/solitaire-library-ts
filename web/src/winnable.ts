// "Was this deal winnable?" on the NO MOVES LEFT notice (issue #62). Kept
// apart from the canvas code so the wording and the slicing can be tested.
//
// The answer is about the deal as first dealt, not the position the player is
// stuck in, and nothing is searched until the player asks: some players
// would rather not know.

import type { DealSolver, SolveVerdict } from "@caheinz2/solitaire-core";
import { dealGame } from "./recording-game";

export const WINNABLE_LABEL = "WINNABLE?";

// THINKING with one to three dots, a step every DOT_MS.
const DOT_MS = 350;
export const thinkingLabel = (elapsedMs: number): string =>
  `THINKING${".".repeat(1 + (Math.floor(elapsedMs / DOT_MS) % 3))}`;
export const WIDEST_THINKING_LABEL = thinkingLabel(2 * DOT_MS);

export type WinnableAnswer = Readonly<{ text: string; tone: "yes" | "no" | "unsure" }>;

// "unknown" is said plainly rather than guessed: the search ran out of
// budget before it could find a win or rule one out.
export const winnableAnswer = (verdict: SolveVerdict): WinnableAnswer => {
  switch (verdict) {
    case "winnable":
      return { text: "YES - IT WAS WINNABLE", tone: "yes" };
    case "unwinnable":
      return { text: "NO - NO WAY TO WIN", tone: "no" };
    case "unknown":
      return { text: "COULDN'T TELL", tone: "unsure" };
  }
};

export const WINNABLE_ANSWERS: ReadonlyArray<WinnableAnswer> = (
  ["winnable", "unwinnable", "unknown"] as const
).map(winnableAnswer);

// A search of deal `seed` from its first position.
export const solveDeal = (seed: number): DealSolver => dealGame(seed).createSolver();

// Positions searched between looks at the clock: a few milliseconds' work.
const CHUNK_NODES = 100;

// Runs the search for about `budgetMs`, so a frame keeps time for drawing and
// input. Returns the verdict once there is one, or null to go on next frame.
export const runSlice = (
  solver: DealSolver,
  budgetMs: number,
  now: () => number,
): SolveVerdict | null => {
  const end = now() + budgetMs;
  let verdict = solver.step(CHUNK_NODES);
  while (verdict === null && now() < end) verdict = solver.step(CHUNK_NODES);
  return verdict;
};

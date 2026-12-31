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

// "unknown" is said plainly rather than guessed: the search ran out of
// budget before it could find a win or rule one out.
export const winnableAnswer = (verdict: SolveVerdict): string => {
  switch (verdict) {
    case "winnable":
      return "YES";
    case "unwinnable":
      return "NO";
    case "unknown":
      return "UNSURE";
  }
};

// The question stays in front of the answer: the button that asked it has
// gone, and a bare YES under the other buttons doesn't say what it's about.
export const answerLine = (answer: string): string => `${WINNABLE_LABEL} ${answer}`;

export const WINNABLE_ANSWERS: ReadonlyArray<string> = (
  ["winnable", "unwinnable", "unknown"] as const
).map(winnableAnswer);

// The answer's entrance (issue #68): the panel opens up to make room, then
// the text fades in, so it never shows outside the panel.
export const PANEL_GROW_MS = 160;
export const ANSWER_FADE_MS = 260;

/** How far the panel has opened, and how solid the answer is, each 0 to 1. */
export type AnswerReveal = Readonly<{ open: number; alpha: number }>;

export const answerReveal = (elapsedMs: number, reducedMotion: boolean): AnswerReveal => {
  if (reducedMotion) return { open: 1, alpha: 1 };
  const part = (ms: number): number => Math.min(1, Math.max(0, ms));
  const grown = part(elapsedMs / PANEL_GROW_MS);
  return {
    open: 1 - (1 - grown) ** 2,
    alpha: part((elapsedMs - PANEL_GROW_MS) / ANSWER_FADE_MS),
  };
};

// A search of deal `seed` from its first position.
export const solveDeal = (seed: number): DealSolver => dealGame(seed).createSolver();

// Positions searched between looks at the clock: a few milliseconds' work.
const CHUNK_NODES = 100;

// Runs the search for about `budgetMs`, so a frame keeps time for drawing and
// input. Returns the answer once there is one, or null to go on next frame.
export const runSlice = <Answer>(
  solver: { step: (nodes: number) => Answer | null },
  budgetMs: number,
  now: () => number,
): Answer | null => {
  const end = now() + budgetMs;
  let answer = solver.step(CHUNK_NODES);
  while (answer === null && now() < end) answer = solver.step(CHUNK_NODES);
  return answer;
};

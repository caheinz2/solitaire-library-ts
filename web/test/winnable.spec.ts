import type { DealSolver, SolveVerdict } from "@caheinz2/solitaire-core";
import {
  ANSWER_FADE_MS,
  PANEL_GROW_MS,
  WIDEST_THINKING_LABEL,
  WINNABLE_ANSWERS,
  answerLine,
  answerReveal,
  runSlice,
  solveDeal,
  thinkingLabel,
  winnableAnswer,
} from "../src/winnable";
import { RecordingGame, dealGame } from "../src/recording-game";

// A solver that answers after a set number of calls.
const fakeSolver = (callsUntilDone: number, verdict: SolveVerdict) => {
  let calls = 0;
  const solver: DealSolver = {
    step: () => {
      calls += 1;
      return calls >= callsUntilDone ? verdict : null;
    },
    get nodesSearched() {
      return calls;
    },
  };
  return solver;
};

describe("winnableAnswer", () => {
  it("answers each verdict differently, owning up to not knowing", () => {
    expect(winnableAnswer("winnable")).toBe("YES");
    expect(winnableAnswer("unwinnable")).toBe("NO");
    expect(winnableAnswer("unknown")).toBe("UNSURE");
    expect(new Set(WINNABLE_ANSWERS).size).toBe(3);
  });

  it("is shown with the question it answers", () => {
    expect(WINNABLE_ANSWERS.map(answerLine)).toEqual([
      "WINNABLE? YES",
      "WINNABLE? NO",
      "WINNABLE? UNSURE",
    ]);
  });
});

describe("answerReveal", () => {
  it("opens the panel before the text starts to show", () => {
    expect(answerReveal(0, false)).toEqual({ open: 0, alpha: 0 });
    const growing = answerReveal(PANEL_GROW_MS / 2, false);
    expect(growing.open).toBeGreaterThan(0);
    expect(growing.open).toBeLessThan(1);
    expect(growing.alpha).toBe(0);
    expect(answerReveal(PANEL_GROW_MS, false)).toEqual({ open: 1, alpha: 0 });
    expect(answerReveal(PANEL_GROW_MS + ANSWER_FADE_MS / 2, false).alpha).toBeCloseTo(0.5);
  });

  it("settles, and stays, fully shown", () => {
    expect(answerReveal(PANEL_GROW_MS + ANSWER_FADE_MS, false)).toEqual({ open: 1, alpha: 1 });
    expect(answerReveal(60000, false)).toEqual({ open: 1, alpha: 1 });
  });

  it("treats a frame time just before the answer as the start", () => {
    expect(answerReveal(-5, false)).toEqual({ open: 0, alpha: 0 });
  });

  it("shows at once with reduced motion", () => {
    expect(answerReveal(0, true)).toEqual({ open: 1, alpha: 1 });
  });
});

describe("thinkingLabel", () => {
  it("cycles one to three dots", () => {
    expect([0, 350, 700, 1050].map(thinkingLabel)).toEqual([
      "THINKING.",
      "THINKING..",
      "THINKING...",
      "THINKING.",
    ]);
    expect(WIDEST_THINKING_LABEL).toBe("THINKING...");
  });
});

describe("runSlice", () => {
  it("stops at the time budget and carries on in the next slice", () => {
    let clock = 0;
    const now = (): number => (clock += 1);
    const solver = fakeSolver(20, "winnable");
    expect(runSlice(solver, 5, now)).toBeNull();
    const afterFirst = solver.nodesSearched;
    expect(afterFirst).toBeGreaterThan(1);
    expect(afterFirst).toBeLessThan(20);
    let verdict = runSlice(solver, 5, now);
    while (verdict === null) verdict = runSlice(solver, 5, now);
    expect(verdict).toBe("winnable");
  });

  it("always makes some progress, even with no time left", () => {
    const solver = fakeSolver(1, "unknown");
    expect(runSlice(solver, 0, () => 0)).toBe("unknown");
  });
});

describe("solveDeal", () => {
  it("deals the same cards the player was dealt", () => {
    const board = (game: {
      stock: unknown;
      waste: unknown;
      foundations: unknown;
      tableau: unknown;
    }) => JSON.stringify([game.stock, game.waste, game.foundations, game.tableau]);
    expect(board(dealGame(47918))).toBe(board(RecordingGame.deal(47918)));
  });

  it("answers for deal #47918", () => {
    // Deal #47918 is stuck from the start (issue #51).
    const solver = solveDeal(47918);
    let verdict = solver.step(1000);
    while (verdict === null) verdict = solver.step(1000);
    expect(verdict).toBe("unwinnable");
  });
});

import type { DealSolver, SolveVerdict } from "@caheinz2/solitaire-core";
import {
  WIDEST_THINKING_LABEL,
  WINNABLE_ANSWERS,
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
    expect(winnableAnswer("winnable")).toEqual({ text: "YES - IT WAS WINNABLE", tone: "yes" });
    expect(winnableAnswer("unwinnable")).toEqual({ text: "NO - NO WAY TO WIN", tone: "no" });
    expect(winnableAnswer("unknown")).toEqual({ text: "COULDN'T TELL", tone: "unsure" });
    expect(new Set(WINNABLE_ANSWERS.map((answer) => answer.text)).size).toBe(3);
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

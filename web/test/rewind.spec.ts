import { RecordingGame } from "../src/recording-game";
import {
  BoundarySearch,
  LATER_LINE,
  NO_REWIND_LINE,
  RewindSearch,
  offersRewind,
  rewoundLines,
  startingGap,
} from "../src/rewind";
import type { Gap, RewindPoint } from "../src/rewind";
import { layoutOf } from "../src/search/cards.ts";
import type { Layout } from "../src/search/cards.ts";
import type { Verdict } from "../src/search/deal-search.ts";
import { runSlice } from "../src/winnable";
import { playUntilStuck } from "./simulated-player";
import type { PlayedGame } from "./simulated-player";

// Runs a boundary search against made-up answers: `answers[index]` is a
// letter, W(innable), L(ost), or the effort (1 or 2) it takes to find out what
// the letter after it says; "?" never settles.
const findIn = (answers: string[], known: Partial<Gap> = {}): Gap & { checks: number } => {
  const search = new BoundarySearch(
    { winnable: known.winnable ?? -1, lost: known.lost ?? answers.length - 1 },
    3,
  );
  let checks = 0;
  for (let next = search.next(); next; next = search.next()) {
    checks += 1;
    if (checks > 1_000) throw new Error("the search goes round in circles");
    const answer = answers[next.index]!;
    const needs = /\d/.test(answer) ? Number(answer[0]) : 0;
    const letter = answer.at(-1);
    const verdict: Verdict =
      letter === "?" || next.effort < needs
        ? "unknown"
        : letter === "W"
          ? "winnable"
          : "unwinnable";
    search.report(next.index, verdict);
  }
  return { ...search.gap, checks };
};
const game = (text: string): string[] => text.split(" ");

describe("BoundarySearch", () => {
  it("finds the exact boundary wherever it is, in a few checks", () => {
    for (let winnable = 0; winnable < 99; winnable += 1) {
      const answers = Array.from({ length: 100 }, (_, index) => (index <= winnable ? "W" : "L"));
      const found = findIn(answers, { winnable: 0 });
      expect(found).toMatchObject({ winnable, lost: winnable + 1 });
      expect(found.checks).toBeLessThanOrEqual(7);
    }
  });

  it("closes in on unknown positions from both sides, and keeps to what's proven", () => {
    expect(findIn(game("W W W W ? ? ? L L L L"))).toMatchObject({ winnable: 3, lost: 7 });
    expect(findIn(game("W ? L"))).toMatchObject({ winnable: 0, lost: 2 });
  });

  it("tries harder in the gap that's left", () => {
    expect(findIn(game("W W W 1W 2W 1L L L L"))).toMatchObject({ winnable: 4, lost: 5 });
    expect(findIn(game("W W 1W 2L 1L L L"))).toMatchObject({ winnable: 2, lost: 3 });
    // The part it can settle, when some never is.
    expect(findIn(game("W 1W 2W ? 2L 1L L"))).toMatchObject({ winnable: 2, lost: 4 });
  });

  it("proves later positions winnable when the deal itself is unknown", () => {
    expect(findIn(game("? ? ? W W L L L"))).toMatchObject({ winnable: 4, lost: 5 });
  });

  it("finds nothing when nothing can be proven", () => {
    expect(findIn(game("? ? ? ? ? L"))).toMatchObject({ winnable: -1, lost: 5 });
  });

  it("proves a deal lost from the start", () => {
    expect(findIn(game("L L L L L"))).toMatchObject({ winnable: -1, lost: 0 });
    expect(findIn(game("L"))).toMatchObject({ winnable: -1, lost: 0, checks: 0 });
  });
});

describe("startingGap", () => {
  const first = (found: number[]): Layout => ({ talon: [], piles: [], found });
  it("trusts a winnable deal, but not auto-play past the twos", () => {
    expect(startingGap("winnable", 10, first([2, 0, 1, 0]))).toEqual({ winnable: 0, lost: 9 });
    expect(startingGap("winnable", 10, first([3, 2, 1, 2]))).toEqual({ winnable: -1, lost: 9 });
    expect(startingGap("unknown", 10, first([0, 0, 0, 0]))).toEqual({ winnable: -1, lost: 9 });
  });
  it("never calls the one stuck position winnable", () => {
    expect(startingGap("winnable", 1, first([0, 0, 0, 0]))).toEqual({ winnable: -1, lost: 0 });
  });
});

describe("RewindSearch", () => {
  const layoutsOf = (seed: number, { game: played, groups }: PlayedGame) => {
    const boundaries = groups.boundaries();
    const layoutAt = (index: number): Layout =>
      layoutOf(RecordingGame.replay(seed, played.log.slice(0, boundaries[index]))!);
    return { layoutAt, last: boundaries.length - 1 };
  };
  const finish = (search: RewindSearch, slice: number): RewindPoint => {
    let point = search.step(slice);
    while (point === null) point = search.step(slice);
    return point;
  };

  it("goes back to the last winnable position of a real game, however it is sliced", () => {
    let found = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      const played = playUntilStuck(seed);
      if (!played) continue;
      const { layoutAt, last } = layoutsOf(seed, played);
      const search = (): RewindSearch =>
        new RewindSearch({ winnable: -1, lost: last }, layoutAt, 60_000);
      const point = finish(search(), Number.POSITIVE_INFINITY);
      expect(finish(search(), 700)).toEqual(point);
      if (point.index === null || !point.exact) continue;
      found += 1;
      // The position itself can be won, and the next is lost.
      const around = new RewindSearch(
        { winnable: point.index - 1, lost: point.index + 1 },
        layoutAt,
      );
      expect(finish(around, 5_000)).toEqual({ index: point.index, exact: true });
      expect(point.index).toBeLessThan(last);
    }
    expect(found).toBeGreaterThan(2);
  });

  it("stops at its budget with the best answer it has", () => {
    const played = playUntilStuck(5)!;
    const { layoutAt, last } = layoutsOf(5, played);
    const search = new RewindSearch({ winnable: 0, lost: last }, () => layoutAt(0), 10);
    expect(search.best).toEqual({ index: 0, exact: false });
    expect(finish(search, 3)).toEqual({ index: 0, exact: false });
    expect(search.nodes).toBeLessThanOrEqual(10);
  });

  it("runs in the slices WINNABLE? uses", () => {
    const search = new RewindSearch({ winnable: 3, lost: 4 }, () => {
      throw new Error("nothing left to look at");
    });
    expect(runSlice(search, 5, () => 0)).toEqual({ index: 3, exact: true });
  });
});

describe("the wording", () => {
  it("offers REWIND unless the deal was lost all along", () => {
    expect(
      [null, "winnable", "unknown", "unwinnable"].map((v) => offersRewind(v as never)),
    ).toEqual([false, true, true, false]);
  });
  it("says how far back it went, and owns up to a later chance", () => {
    expect(rewoundLines(14, true)).toEqual(["BACK 14 MOVES"]);
    expect(rewoundLines(1, true)).toEqual(["BACK 1 MOVE"]);
    expect(rewoundLines(3, false)).toEqual(["BACK 3 MOVES", LATER_LINE]);
    expect(NO_REWIND_LINE).not.toBe("");
  });
});

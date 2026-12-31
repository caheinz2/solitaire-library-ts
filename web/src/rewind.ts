// REWIND on the NO MOVES LEFT notice (issue #66): finds the latest point in
// the player's own game from which a win was still possible. Kept apart from
// the canvas code so the search and its wording can be tested.
//
// If a position can be won, so can every earlier one, because the player's own
// moves lead from it to the winnable one. So a game has one boundary, with
// winnable positions before it and lost ones after it, and halving the gap
// finds it in a few checks. The catch is that a check can run out of budget
// without an answer. That proves nothing either way: only proven positions
// ever move the ends of the gap.

import type { SolveVerdict } from "@caheinz2/solitaire-core";
import { Board } from "./search/board.ts";
import { RANKS } from "./search/cards.ts";
import type { Layout } from "./search/cards.ts";
import { DealSearch } from "./search/deal-search.ts";
import type { SearchLimits, Verdict } from "./search/deal-search.ts";

// Positions are numbered from 0, the earliest UNDO can reach, to the current
// one. `winnable` is the latest proven winnable (-1 if none is) and `lost` the
// earliest proven lost. They are next to each other once the boundary is found.
export type Gap = Readonly<{ winnable: number; lost: number }>;

/** Picks which position to check next, and how hard to try. */
export class BoundarySearch {
  private winnable: number;
  private lost: number;
  private effort = 0;
  // The first and last position left unknown at this effort. Positions near
  // the ends of the gap are the easiest to settle: the later one is, the fewer
  // cards are left to place, and the closer to the end, the plainer a loss. So
  // the unknown ones lie together in the middle, and both sides get halved.
  private unknown: Readonly<{ first: number; last: number }> | null = null;

  constructor(
    gap: Gap,
    // How many levels of effort there are.
    private readonly efforts: number,
  ) {
    this.winnable = gap.winnable;
    this.lost = gap.lost;
  }

  get gap(): Gap {
    return { winnable: this.winnable, lost: this.lost };
  }

  // Null when the boundary is found, or nothing more can be tried.
  next(): Readonly<{ index: number; effort: number }> | null {
    for (; this.effort < this.efforts; this.effort += 1, this.unknown = null) {
      const { first, last } = this.unknown ?? { first: this.lost, last: this.lost };
      const index = middle(this.winnable, first) ?? middle(last, this.lost);
      if (index !== null) return { index, effort: this.effort };
      // Nothing between the two ends: they are proven, or all tried.
      if (this.lost - this.winnable <= 1) return null;
    }
    return null;
  }

  report(index: number, verdict: Verdict): void {
    if (verdict === "winnable") this.winnable = Math.max(this.winnable, index);
    else if (verdict === "unwinnable") this.lost = Math.min(this.lost, index);
    else {
      const { first, last } = this.unknown ?? { first: index, last: index };
      this.unknown = { first: Math.min(first, index), last: Math.max(last, index) };
    }
    // A later win, or an earlier loss, answers for the unknown ones it passes.
    if (!this.unknown) return;
    const first = Math.max(this.unknown.first, this.winnable + 1);
    const last = Math.min(this.unknown.last, this.lost - 1);
    this.unknown = first <= last ? { first, last } : null;
  }
}

// The position halfway between two others, or null if there is none.
const middle = (before: number, after: number): number | null =>
  after - before > 1 ? (before + after) >> 1 : null;

const inOtherOrders = (count: number, maxNodes: number): SearchLimits[] =>
  Array.from({ length: count }, (_, index) => ({ maxNodes, noise: 60, seed: index + 1 }));

// How hard to try a position, at each effort. As in the pre-solve, many short
// searches in different orders find wins, and one long one finds the proofs.
const EFFORTS: ReadonlyArray<ReadonlyArray<SearchLimits>> = [
  [{ maxNodes: 1_000 }, { maxNodes: 20_000 }, ...inOtherOrders(5, 3_000)],
  [{ maxNodes: 150_000 }, ...inOtherOrders(10, 10_000)],
  [{ maxNodes: 800_000 }, ...inOtherOrders(5, 50_000)],
];

/** What a whole rewind may use: this many steps, about 5 s of searching on a
    Raspberry Pi 5, or this long on something slower. */
export const REWIND_MAX_NODES = 2_500_000;
export const REWIND_MAX_MS = 6_000;

// Sized for a phone, about 10 MB in all: 2^20 seen positions at 8 bytes, which
// is enough for the longest search above, and room for lines far deeper than
// a win needs.
const TABLE_BITS = 20;
const MAX_LOG = 40_000;
const SEARCH_SIZE = { maxDepth: 4_000, maxSteps: 1 << 16 };

export const createPhoneSearch = (): DealSearch =>
  new DealSearch(TABLE_BITS, new Board(7, RANKS - 1, MAX_LOG), SEARCH_SIZE);

/** What a rewind search came to. `exact` means the position after it is proven
    lost; otherwise a later one might be winnable too. `index` is null if no
    position could be proven winnable, and `exact` then means none is. */
export type RewindPoint = Readonly<{ index: number | null; exact: boolean }>;

// Says where it goes: "REWIND" alone didn't (issue #99).
export const REWIND_LABEL = "BACK TO WINNABLE";

/** Whether an answer to WINNABLE? leaves anywhere to go back to. */
export const offersRewind = (dealVerdict: SolveVerdict | null): boolean =>
  dealVerdict === "winnable" || dealVerdict === "unknown";

// Shown in place of the button when no position could be proven winnable.
export const NO_REWIND_LINE = "NO WAY BACK FOUND";

export const LATER_LINE = "LATER MIGHT WORK TOO";

/** What to say after going back `moves` moves. */
export const rewoundLines = (moves: number, exact: boolean): ReadonlyArray<string> => {
  const line = `BACK ${moves} ${moves === 1 ? "MOVE" : "MOVES"}`;
  return exact ? [line] : [line, LATER_LINE];
};

/** The gap to start from. The current position is stuck, which is a loss. A
    winnable deal still is after its aces and twos have gone up by themselves,
    since those are never needed again; other cards the deal's auto-play sent
    up aren't quite as certain, so the search looks at that position too. */
export const startingGap = (
  dealVerdict: SolveVerdict | null,
  positions: number,
  first: Layout,
): Gap => ({
  winnable:
    positions > 1 && dealVerdict === "winnable" && (first.found ?? []).every((count) => count <= 2)
      ? 0
      : -1,
  lost: positions - 1,
});

/** Finds the boundary in slices, like core's DealSolver. */
export class RewindSearch {
  nodes = 0;
  private readonly boundary: BoundarySearch;
  private readonly search = createPhoneSearch();
  // The searches of the check under way still to run, and its position.
  private index = 0;
  private layout: Layout | null = null;
  private queue: SearchLimits[] = [];
  private running = false;

  constructor(
    gap: Gap,
    private readonly layoutAt: (index: number) => Layout,
    private readonly maxNodes = REWIND_MAX_NODES,
  ) {
    this.boundary = new BoundarySearch(gap, EFFORTS.length);
  }

  // The best answer so far, which is what stands if the time runs out.
  get best(): RewindPoint {
    const { winnable, lost } = this.boundary.gap;
    return { index: winnable < 0 ? null : winnable, exact: lost - winnable === 1 };
  }

  // Searches up to `nodes` more steps. Returns null until it is done.
  step(nodes: number): RewindPoint | null {
    const stopAt = Math.min(this.maxNodes, this.nodes + nodes);
    for (;;) {
      if (!this.running && !this.startNext()) return this.best;
      if (this.nodes >= this.maxNodes) return this.best;
      if (this.nodes >= stopAt) return null;
      const before = this.search.nodes;
      const verdict = this.search.run(stopAt - this.nodes);
      this.nodes += this.search.nodes - before;
      if (verdict === null) continue;
      this.running = false;
      if (verdict === "unknown" && this.queue.length > 0) continue;
      this.boundary.report(this.index, verdict);
      this.layout = null;
    }
  }

  // Sets up the next search, for this position or the next one to check.
  private startNext(): boolean {
    if (!this.layout) {
      const next = this.boundary.next();
      if (!next) return false;
      this.index = next.index;
      this.layout = this.layoutAt(next.index);
      this.queue = [...EFFORTS[next.effort]!];
    }
    this.search.begin(this.layout, this.queue.shift()!);
    this.running = true;
    return true;
  }
}

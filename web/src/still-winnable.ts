// "Can I still win from here?" behind MORE (issue #98). Where WINNABLE? is
// about the deal as first dealt, this is about the position on the table.
// Kept apart from the canvas code so it can be tested.

import type { SolveVerdict } from "@caheinz2/solitaire-core";
import type { CoreMove } from "./recording-game";
import { RewindSearch } from "./rewind";
import type { Gap, RewindPoint } from "./rewind";
import type { Layout } from "./search/cards.ts";

// STILL, so that it can't be taken for a question about the deal.
export const STILL_LABEL = "STILL WINNABLE?";

/** A search of one position: a boundary search with nothing else in its gap,
    so it tries as hard as BACK TO WINNABLE does. */
export const searchPosition = (layout: Layout, maxNodes?: number): RewindSearch =>
  new RewindSearch({ winnable: -1, lost: 1 }, () => layout, maxNodes);

/** What searchPosition's result says about the position. */
export const positionVerdict = ({ index, exact }: RewindPoint): SolveVerdict => {
  if (index !== null) return "winnable";
  return exact ? "unwinnable" : "unknown";
};

const sameMove = (a: CoreMove, b: CoreMove): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

const sharedMoves = (a: ReadonlyArray<CoreMove>, b: ReadonlyArray<CoreMove>): number => {
  let count = 0;
  while (count < a.length && count < b.length && sameMove(a[count]!, b[count]!)) count += 1;
  return count;
};

/** Whether a change to the board drops the question and its answer. `delta` is
    the change in the player's move count: 0 is auto-play, which a question is
    made to wait for, so nothing has been searched or answered yet. */
export const dropsPositionCheck = (delta: number, won: boolean): boolean => delta !== 0 || won;

// How long a frame may search: most of a 60 Hz frame while the board is still,
// and less while a card is being dragged or is landing, which needs the time.
const STILL_SLICE_MS = 10;
const MOVING_SLICE_MS = 4;
export const searchSliceMs = (moving: boolean): number =>
  moving ? MOVING_SLICE_MS : STILL_SLICE_MS;

/** What has been proven about one deal's positions, each named by the moves
    that lead to it. If a position can be won, so can every one on the way to
    it; if it's lost, so is every one after it. So a proof still counts after
    an UNDO or RESTART, for as far as the player's moves are the same. */
export class PositionFacts {
  private readonly winnable: ReadonlyArray<CoreMove>[] = [];
  private readonly lost: ReadonlyArray<CoreMove>[] = [];

  constructor(readonly seed: number) {}

  // "unknown" proves nothing, so it isn't kept; nor is what's already known.
  add(log: ReadonlyArray<CoreMove>, verdict: SolveVerdict | null): void {
    if (this.verdictFor(log) !== null) return;
    if (verdict === "winnable") this.winnable.push([...log]);
    if (verdict === "unwinnable") this.lost.push([...log]);
  }

  // Null if it isn't known.
  verdictFor(log: ReadonlyArray<CoreMove>): SolveVerdict | null {
    const { winnableTo, lostFrom } = this.along(log);
    if (log.length <= winnableTo) return "winnable";
    return log.length >= lostFrom ? "unwinnable" : null;
  }

  /** Closes in a boundary search's gap. `boundaries` are the numbers of moves
      that lead to each of its positions (see UndoGroups). */
  narrow(gap: Gap, log: ReadonlyArray<CoreMove>, boundaries: ReadonlyArray<number>): Gap {
    const { winnableTo, lostFrom } = this.along(log);
    let { winnable, lost } = gap;
    boundaries.forEach((moves, index) => {
      if (moves <= winnableTo) winnable = Math.max(winnable, index);
      if (moves >= lostFrom) lost = Math.min(lost, index);
    });
    return { winnable, lost };
  }

  /** Keeps what a boundary search proved. */
  addPoint(
    { index, exact }: RewindPoint,
    log: ReadonlyArray<CoreMove>,
    boundaries: ReadonlyArray<number>,
  ): void {
    if (index !== null) this.add(log.slice(0, boundaries[index]), "winnable");
    if (exact) this.add(log.slice(0, boundaries[(index ?? -1) + 1]), "unwinnable");
  }

  // After how many moves of `log` the position is last known to be winnable
  // (-1 for never), and first known to be lost.
  private along(log: ReadonlyArray<CoreMove>): { winnableTo: number; lostFrom: number } {
    return {
      winnableTo: Math.max(-1, ...this.winnable.map((won) => sharedMoves(won, log))),
      lostFrom: Math.min(
        Number.POSITIVE_INFINITY,
        ...this.lost
          .filter((lost) => sharedMoves(lost, log) === lost.length)
          .map((lost) => lost.length),
      ),
    };
  }
}

/** Whether BACK TO WINNABLE may lead anywhere from a lost position: there are
    moves to take back, and the first position UNDO can reach isn't known to be
    lost as well, as it is when the deal is. */
export const hasWayBack = (
  facts: PositionFacts,
  log: ReadonlyArray<CoreMove>,
  boundaries: ReadonlyArray<number>,
): boolean =>
  boundaries.length > 1 && facts.verdictFor(log.slice(0, boundaries[0])) !== "unwinnable";

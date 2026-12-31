// The search behind the pre-solved deals (issue #63) and REWIND (issue #66):
// Klondike draw-3 with unlimited passes through the stock, knowing every
// face-down card. It answers the same question as core's solver, but is a
// separate implementation built for speed: around 60 times as many positions a
// second, and many fewer of them to look at. The tests check the two against
// each other.
//
// It can start from any position a game can reach, not just a deal. None of
// the rules below look at how a position came about, and the search meets
// every kind of position on its way down from a deal anyway.
//
// It is a depth-first search that skips positions it has seen. "Unwinnable"
// has to be a proof, so every move left out needs an argument that a deal
// that can be won can still be won without it. Each of these says when a move
// is worth making; making it any earlier gains nothing, because it can be put
// off until then:
//
// 1. Part of a run moves only if the card it uncovers goes up next. Otherwise
//    the point was to build something else on that card, and that can be built
//    on the card the run would have moved to, with the two swapped from then
//    on. The move is made when one of the two cards itself has to go up.
// 2. A run that is a whole pile, with nothing face down under it, moves only
//    if no pile is empty and a king fills the gap next.
// 3. A card is pulled off a foundation only if something is built on it next,
//    or after more pulls: a pull may be needed to reach the next lower card
//    of its suit, or as a place for another pulled card. So pulls come in
//    chains, and the chain ends by building on the last card pulled.
//    (Asking each pull to be built on straight away looks right and is wrong;
//    the tests have the deals that show it.)
// 4. A card that can go up does so at once, without trying anything else, if
//    it lies on a face-up card or is a king with nothing under it: a pull can
//    always put it back. So does a card nothing can need again (isDoneWith).
// 5. Of the two cards a run or a talon card could be built on, only one is
//    tried: the run can move from one to the other at any time. And a card
//    that can go up isn't built on another instead, as a pull can bring it
//    down there later.
//
// Positions whose only difference is the order of the piles are the same. So
// are positions where a run lies on one of two such cards and the other is
// free (`runOnTwin`).
//
// Skipping one for the other can't go round in circles, with each left out
// because of the other. Two positions that differ only in which of two like
// cards each run lies on have the same next steps: a run can move exactly when
// one of its two places is free, and where one position sends a card straight
// up, the other does it with a RUN_UP. That holds when both like cards are
// covered too, though those two positions can't reach each other directly. So
// a win from either is a win from both, and searching one is enough.
//
// dead-end.ts cuts off positions that are visibly lost.
//
// Positions are recognised by a 64-bit hash. Two different positions with the
// same hash could hide a win, but even the largest search here, with some 30
// million positions, has a chance of about 1 in 40,000 of any such pair, and
// most deals need a tiny fraction of that.

import {
  Board,
  LIES_ON,
  PULL,
  RUN,
  RUN_UP,
  STRIDE,
  TALON_DOWN,
  TALON_UP,
  UP,
  buildsOn,
  packStep,
  randomBits,
  stepA,
  stepB,
  stepKind,
} from "./board.ts";
import { CARDS, RANK, RANKS, RED, SUIT } from "./cards.ts";
import type { Layout } from "./cards.ts";
import { DeadEndTest } from "./dead-end.ts";
import { SeenTable } from "./seen-table.ts";

export type Verdict = "winnable" | "unwinnable" | "unknown";

export type SearchLimits = Readonly<{
  // Steps to try before giving up with "unknown".
  maxNodes: number;
  // How far to stray from the usual move order, at random. Short searches in
  // many different orders find wins that one long search misses.
  noise?: number;
  seed?: number;
}>;

// How much memory a search gets, beyond its table: how many steps deep it can
// go, and how many steps it can have waiting. A branch that needs more is left
// out, and the answer can then no longer be "unwinnable".
export type SearchSize = Readonly<{ maxDepth: number; maxSteps: number }>;

// What the step just made asks of the next one: rule 3's pull on pile p is
// the value p, rule 2's empty pile is FILL_GAP.
const ANYTHING = -1;
const FILL_GAP = 7;

// Move order: the likeliest to lead to a win first.
const ORDER_UP = 100;
const ORDER_TALON_UP = 90;
const ORDER_UNCOVER = 80;
const ORDER_RUN_UP = 75;
const ORDER_TALON_DOWN = 60;
const ORDER_EMPTY_PILE = 40;
const ORDER_PULL = 20;

// Room for the batch job's longest searches. See SearchSize.
const MAX_DEPTH = 20_000;
const MAX_STEPS = 1 << 20;
// More steps than any one position has.
const STEPS_MARGIN = 200;

const pendingBits = randomBits(3);
// One number per card that can be waiting to be built on, and one for a gap.
const WAITING_GAP = CARDS;
const WAITING_A = Int32Array.from({ length: CARDS + 1 }, () => pendingBits());
const WAITING_B = Int32Array.from({ length: CARDS + 1 }, () => pendingBits());

export class DealSearch {
  // Steps tried by the last search.
  nodes = 0;
  readonly board: Board;
  private readonly seen: SeenTable;
  private readonly deadEnd: DeadEndTest;

  // The steps still to try, for every depth, best first within a depth.
  private readonly steps: Int32Array;
  private readonly scores: Float64Array;
  private stepsSize = 0;
  private depthStart = 0;
  private noise = 0;
  private random = randomBits(0);

  // Per depth: its part of `steps`, and the board values undoTo leaves out.
  private readonly start: Int32Array;
  private readonly next: Int32Array;
  private readonly end: Int32Array;
  private readonly logSize: Int32Array;
  private readonly drawn: Int8Array;
  private readonly hashA: Int32Array;
  private readonly hashB: Int32Array;

  // The search under way.
  private maxNodes = 0;
  private depth = -1;
  // Whether a position was left out for lack of room rather than searched.
  private incomplete = false;
  private verdict: Verdict | null = "unknown";

  // `tableBits` sets the memory for seen positions: 2^tableBits of them, at
  // 8 bytes each. `board` is for the tests' small decks.
  constructor(
    tableBits: number,
    board = new Board(),
    { maxDepth, maxSteps }: SearchSize = { maxDepth: MAX_DEPTH, maxSteps: MAX_STEPS },
  ) {
    this.steps = new Int32Array(maxSteps);
    this.scores = new Float64Array(maxSteps);
    this.start = new Int32Array(maxDepth);
    this.next = new Int32Array(maxDepth);
    this.end = new Int32Array(maxDepth);
    this.logSize = new Int32Array(maxDepth);
    this.drawn = new Int8Array(maxDepth);
    this.hashA = new Int32Array(maxDepth);
    this.hashB = new Int32Array(maxDepth);
    this.board = board;
    this.seen = new SeenTable(tableBits);
    this.deadEnd = new DeadEndTest(board);
  }

  // Searches a position. After "winnable", board.log holds the steps that win.
  solve(layout: Layout, limits: SearchLimits): Verdict {
    this.begin(layout, limits);
    // An unlimited run always ends with a verdict.
    return this.run(Number.POSITIVE_INFINITY) ?? "unknown";
  }

  // Sets up a search for run() to carry out, in place of any before it.
  begin(layout: Layout, limits: SearchLimits): void {
    const { board, seen } = this;
    this.maxNodes = limits.maxNodes;
    this.noise = limits.noise ?? 0;
    this.random = randomBits(limits.seed ?? 0);
    this.nodes = 0;
    this.stepsSize = 0;
    this.incomplete = false;
    board.load(layout);
    seen.clear(limits.maxNodes);

    this.settle();
    this.verdict = board.isWon ? "winnable" : null;
    if (this.verdict !== null) return;
    this.isNew(ANYTHING);
    this.depth = 0;
    this.open(0, ANYTHING);
  }

  // Goes on with the search for up to `nodes` more steps. Returns the verdict,
  // or null if there isn't one yet. How it is sliced doesn't change the answer.
  run(nodes: number): Verdict | null {
    this.verdict ??= this.search(Math.min(this.maxNodes, this.nodes + nodes));
    return this.verdict;
  }

  private search(stopAt: number): Verdict | null {
    const { board, seen, maxNodes } = this;
    const maxDepth = this.start.length;
    const maxSteps = this.steps.length;
    let { depth } = this;
    while (depth >= 0) {
      if (board.logSize !== this.logSize[depth]) {
        board.undoTo(this.logSize[depth]!);
        board.drawn = this.drawn[depth]!;
        board.hashA = this.hashA[depth]!;
        board.hashB = this.hashB[depth]!;
      }
      const index = this.next[depth]!;
      if (index === this.end[depth]) {
        this.stepsSize = this.start[depth]!;
        depth -= 1;
        continue;
      }
      if (this.nodes >= maxNodes || seen.isFull) return "unknown";
      if (this.nodes >= stopAt) {
        this.depth = depth;
        return null;
      }
      this.next[depth] = index + 1;
      this.nodes += 1;

      const step = this.steps[index]!;
      board.apply(step);
      const pending = this.pendingAfter(step);
      if (pending === ANYTHING) {
        this.settle();
        if (board.isWon) return "winnable";
      }
      if (!this.isNew(pending)) continue;
      if (pending === ANYTHING && this.deadEnd.isDeadEnd()) continue;
      if (depth + 1 >= maxDepth || this.stepsSize + STEPS_MARGIN > maxSteps || board.logFull) {
        this.incomplete = true;
        continue;
      }
      depth += 1;
      this.open(depth, pending);
    }
    return this.incomplete ? "unknown" : "unwinnable";
  }

  private pendingAfter(step: number): number {
    if (stepKind(step) === PULL) return stepB(step);
    if (stepKind(step) === RUN && this.board.height[stepA(step)] === 0) return FILL_GAP;
    return ANYTHING;
  }

  // What the next step has to do is part of the position. A pulled card is
  // named by the card, not its pile, as the hash ignores the piles' order.
  private isNew(pending: number): boolean {
    const { board } = this;
    let { hashA, hashB } = board;
    if (pending !== ANYTHING) {
      const waiting =
        pending === FILL_GAP
          ? WAITING_GAP
          : board.cards[pending * STRIDE + board.height[pending]! - 1]!;
      hashA ^= WAITING_A[waiting]!;
      hashB ^= WAITING_B[waiting]!;
    }
    if (pending === ANYTHING) {
      for (let p = 0; p < board.piles; p += 1) {
        const run = this.runOnTwin(p);
        if (run < 0) continue;
        const top = board.cards[p * STRIDE + board.height[p]! - 1]!;
        const here = run * (CARDS + 1) + top;
        const there = run * (CARDS + 1) + twinOf(top);
        hashA ^= LIES_ON[0][here]! ^ LIES_ON[0][there]!;
        hashB ^= LIES_ON[1][here]! ^ LIES_ON[1][there]!;
      }
    }
    return this.seen.add(hashA, hashB, board.drawn, board.talonSize);
  }

  // The first card of the run that could move onto pile p from its top card's
  // twin, or -1. Only said of the lower-numbered twin, so that both positions
  // end up with the hash of the one where the run lies there.
  private runOnTwin(p: number): number {
    const { cards, height, down, piles } = this.board;
    if (height[p] === 0) return -1;
    const top = cards[p * STRIDE + height[p]! - 1]!;
    const twin = twinOf(top);
    if (twin < top) return -1;
    for (let from = 0; from < piles; from += 1) {
      if (from === p || height[from] === 0) continue;
      // Runs go down by one, so only one card of a run has the rank.
      const end = height[from]! - 1;
      const index = end - (RANK[top]! - RANK[cards[from * STRIDE + end]!]!);
      if (index < down[from]! || index >= end) continue;
      if (cards[from * STRIDE + index] === twin) return cards[from * STRIDE + index + 1]!;
    }
    return -1;
  }

  // Starts on the board's position at a new depth.
  private open(depth: number, pending: number): void {
    const { board } = this;
    this.logSize[depth] = board.logSize;
    this.drawn[depth] = board.drawn;
    this.hashA[depth] = board.hashA;
    this.hashB[depth] = board.hashB;
    this.start[depth] = this.stepsSize;
    this.next[depth] = this.stepsSize;
    this.depthStart = this.stepsSize;
    if (pending === ANYTHING) this.addUps();
    this.addRuns(pending);
    this.addPulls(pending);
    this.addTalon(pending);
    this.end[depth] = this.stepsSize;
  }

  // Rule 4.
  private settle(): void {
    for (let again = true; again;) {
      again = false;
      for (let p = 0; p < this.board.piles; p += 1) {
        while (this.goesUpFreely(p)) {
          this.board.apply(packStep(UP, p, 0, 0));
          again = true;
        }
      }
    }
  }

  private goesUpFreely(p: number): boolean {
    const { board } = this;
    const height = board.height[p]!;
    if (height === 0) return false;
    const card = board.cards[p * STRIDE + height - 1]!;
    const rank = RANK[card]!;
    if (board.found[SUIT[card]!] !== rank) return false;
    return (
      height - 1 > board.down[p]! ||
      (height === 1 && rank === board.king) ||
      board.isDoneWith(SUIT[card]!, rank)
    );
  }

  // Insertion sort: there are rarely more than ten steps.
  private add(step: number, order: number): void {
    const { steps, scores } = this;
    const score = this.noise > 0 ? order + (this.random() / 2 ** 32) * this.noise : order;
    let index = this.stepsSize;
    this.stepsSize += 1;
    while (index > this.depthStart && scores[index - 1]! < score) {
      scores[index] = scores[index - 1]!;
      steps[index] = steps[index - 1]!;
      index -= 1;
    }
    scores[index] = score;
    steps[index] = step;
  }

  // One empty pile stands for all of them.
  private emptyPile(): number {
    return this.board.height.indexOf(0);
  }

  // Whether `card` may go on pile `to` now.
  private fits(card: number, to: number, empty: number, pending: number): boolean {
    const { board } = this;
    if (pending === FILL_GAP ? to !== empty : pending !== ANYTHING && to !== pending) return false;
    const height = board.height[to]!;
    if (height === 0) return to === empty && RANK[card] === board.king;
    return buildsOn(card, board.cards[to * STRIDE + height - 1]!);
  }

  private addUps(): void {
    const { board } = this;
    for (let p = 0; p < board.piles; p += 1) {
      const height = board.height[p]!;
      if (height === 0) continue;
      const card = board.cards[p * STRIDE + height - 1]!;
      if (board.found[SUIT[card]!] === RANK[card]) this.add(packStep(UP, p, 0, 0), ORDER_UP);
    }
  }

  private addRuns(pending: number): void {
    const { cards, height, down, found, piles, king } = this.board;
    const empty = this.emptyPile();
    // Rule 5: bit set of the piles whose whole run has a place to go.
    let placed = 0;
    for (let to = 0; to < piles; to += 1) {
      const targetHeight = height[to]!;
      if (targetHeight === 0 && to !== empty) continue;
      const target = targetHeight > 0 ? cards[to * STRIDE + targetHeight - 1]! : -1;
      const rank = target < 0 ? king : RANK[target]! - 1;
      for (let from = 0; from < piles; from += 1) {
        const size = height[from]!;
        if (from === to || size === 0) continue;
        // Runs go down by one, so only one card of a run has the rank.
        const top = cards[from * STRIDE + size - 1]!;
        const index = size - 1 - (rank - RANK[top]!);
        if (index < down[from]! || index >= size) continue;
        if (!this.fits(cards[from * STRIDE + index]!, to, empty, pending)) continue;
        const count = size - index;
        if (index > down[from]!) {
          const uncovered = cards[from * STRIDE + index - 1]!;
          if (found[SUIT[uncovered]!] !== RANK[uncovered]) continue;
          this.add(packStep(RUN_UP, from, to, count), ORDER_RUN_UP);
          continue;
        }
        if (pending === ANYTHING) {
          const goesUp = count === 1 && found[SUIT[top]!] === RANK[top];
          if (goesUp || placed & (1 << from)) continue;
        }
        if (index > 0) {
          placed |= 1 << from;
          this.add(packStep(RUN, from, to, count), ORDER_UNCOVER + index);
        } else if (empty < 0) {
          placed |= 1 << from;
          this.add(packStep(RUN, from, to, count), ORDER_EMPTY_PILE);
        }
      }
    }
  }

  // Rule 3: a pull may follow a pull wherever it goes, so `pending` only
  // matters when it asks for a king.
  private addPulls(pending: number): void {
    const { cards, height, found, piles, king } = this.board;
    const empty = this.emptyPile();
    for (let to = 0; to < piles; to += 1) {
      const targetHeight = height[to]!;
      if (targetHeight === 0 ? to !== empty : pending === FILL_GAP) continue;
      const target = targetHeight > 0 ? cards[to * STRIDE + targetHeight - 1]! : -1;
      const rank = target < 0 ? king : RANK[target]! - 1;
      if (rank <= 0) continue;
      for (let suit = 0; suit < 4; suit += 1) {
        if (found[suit] !== rank + 1) continue;
        const red = suit === 1 || suit === 2 ? 1 : 0;
        if (target >= 0 && RED[target] === red) continue;
        if (!this.board.isDoneWith(suit, rank)) this.add(packStep(PULL, suit, to, 0), ORDER_PULL);
      }
    }
  }

  // The talon cards drawing can bring up: on from here to the end, then again
  // from the start.
  private addTalon(pending: number): void {
    const { drawn, talonSize } = this.board;
    const empty = this.emptyPile();
    let done = 0;
    const visit = (at: number): void => {
      if (done & (1 << at)) return;
      done |= 1 << at;
      this.addTalonCard(at, empty, pending);
    };
    if (drawn > 0) visit(drawn);
    for (let at = drawn; at < talonSize;) visit((at = Math.min(at + 3, talonSize)));
    for (let at = 0; at < talonSize;) visit((at = Math.min(at + 3, talonSize)));
  }

  private addTalonCard(at: number, empty: number, pending: number): void {
    const { talon, found, piles } = this.board;
    const card = talon[at - 1]!;
    const suit = SUIT[card]!;
    if (pending === ANYTHING && found[suit] === RANK[card]) {
      this.add(packStep(TALON_UP, at, 0, suit), ORDER_TALON_UP);
      return; // rule 5
    }
    for (let to = 0; to < piles; to += 1) {
      if (this.fits(card, to, empty, pending)) {
        this.add(packStep(TALON_DOWN, at, to, 0), ORDER_TALON_DOWN);
        return; // rule 5, and a pending step allows only one pile anyway
      }
    }
  }
}

// The other card of the same rank and colour.
const twinOf = (card: number): number => (3 - SUIT[card]!) * RANKS + RANK[card]!;

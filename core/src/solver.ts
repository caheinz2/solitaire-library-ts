// A solver for Klondike draw-3 with unlimited passes through the stock, under
// the same rules as Game. It knows where every face-down card is (a
// "thoughtful" solver), so "winnable" means some sequence of moves wins the
// deal, not that a player could have found it without peeking.
//
// It is a depth-first search that skips positions it has already seen. To
// keep an "unwinnable" answer a real proof, it only leaves out moves that
// can't matter:
// - Tableau piles are compared without regard to their order, and a pile moved
//   whole into an empty one is the same position.
// - Only cards that can never be needed in the tableau again go up to the
//   foundations without a choice (see isSafeToFoundation).
// Everything else stays in, including pulling cards back down from the
// foundations.

import { DRAW_COUNT, RANKS, SUITS, TABLEAU_INDICES } from "./game-constants.js";
import { drawCards } from "./moves/draw-cards.js";
import { moveFoundationCardToTableau } from "./moves/move-foundation-to-tableau.js";
import { moveTableauCardToFoundation } from "./moves/move-tableau-to-foundation.js";
import { moveTableauCardsToTableau } from "./moves/move-tableau-to-tableau.js";
import { moveWasteCardToFoundation } from "./moves/move-waste-to-foundation.js";
import { moveWasteCardToTableau } from "./moves/move-waste-to-tableau.js";
import type { Card } from "./types/cards.js";
import type { Move } from "./types/moves.js";
import type { DealSolver, SolveVerdict } from "./types/solver.js";
import type { FoundationIndex, GameState, TableauIndex } from "./types/state.js";
import { areStatesEqual, copyState } from "./utils/state-ops.js";

// Enough for most deals to settle in well under a second on a laptop, and a
// few seconds on a phone.
export const DEFAULT_MAX_NODES = 200_000;

// The part of the budget the quick pass may use before the full pass starts.
const QUICK_SHARE = 0.5;

// Cards are numbers: suit index (SUITS order) * 13 + rank index (RANKS order).
const RANK_COUNT = RANKS.length;
const KING = RANK_COUNT - 1;
export const suitOf = (card: number): number => Math.floor(card / RANK_COUNT);
export const rankOf = (card: number): number => card % RANK_COUNT;
// Diamonds and hearts, in SUITS order.
const isRed = (card: number): boolean => {
  const suit = suitOf(card);
  return suit === 1 || suit === 2;
};
export const cardId = (card: Card): number =>
  SUITS.indexOf(card.suit) * RANK_COUNT + RANKS.indexOf(card.rank);

// True when `card` can be placed on `target` in the tableau.
const buildsOn = (card: number, target: number): boolean =>
  rankOf(card) + 1 === rankOf(target) && isRed(card) !== isRed(target);

type Pile = { down: number[]; up: number[] };

// The stock and waste as one row of cards, the talon: the waste from bottom
// to top, then the stock in the order it will be drawn. Drawing only moves
// the boundary (`drawn`, the waste's size) and recycling sets it back to 0,
// so the card order never changes except when a card is played from it.
type Position = {
  talon: number[];
  drawn: number;
  // How many cards of each suit (SUITS order) are on the foundations.
  foundations: number[];
  tableau: Pile[];
};

// One step of the search. `at` is a talon position: the card that is on top
// of the waste once `at` cards are in it.
type Step =
  | Readonly<{ kind: "talonToFoundation"; at: number }>
  | Readonly<{ kind: "talonToTableau"; at: number; to: TableauIndex }>
  | Readonly<{ kind: "tableauToFoundation"; from: TableauIndex }>
  | Readonly<{ kind: "tableauToTableau"; from: TableauIndex; to: TableauIndex; count: number }>
  | Readonly<{ kind: "foundationToTableau"; suit: number; to: TableauIndex }>;

const toPosition = (state: GameState): Position => ({
  talon: [...state.waste, ...[...state.stock].reverse()].map(cardId),
  drawn: state.waste.length,
  foundations: SUITS.map(
    (suit) => state.foundations.find((foundation) => foundation.suit === suit)?.cards.length ?? 0,
  ),
  tableau: state.tableau.map((pile) => ({
    down: pile.filter((card) => !card.faceUp).map(cardId),
    up: pile.filter((card) => card.faceUp).map(cardId),
  })),
});

const copyPosition = (position: Position): Position => ({
  talon: [...position.talon],
  drawn: position.drawn,
  foundations: [...position.foundations],
  tableau: position.tableau.map((pile) => ({ down: [...pile.down], up: [...pile.up] })),
});

const topOf = (pile: Pile): number | undefined => pile.up[pile.up.length - 1];

// The talon positions drawing can bring to the top of the waste, the current
// one first: draw on to the end, then recycle and draw through again.
export const reachableTalonPositions = (talonSize: number, drawn: number): number[] => {
  const positions: number[] = [];
  const add = (at: number): void => {
    if (at > 0 && !positions.includes(at)) positions.push(at);
  };
  add(drawn);
  for (let at = drawn; at < talonSize;) {
    at = Math.min(at + DRAW_COUNT, talonSize);
    add(at);
  }
  for (let at = 0; at < talonSize;) {
    at = Math.min(at + DRAW_COUNT, talonSize);
    add(at);
  }
  return positions;
};

// A card can go up without a choice when no card could ever need it in the
// tableau again: both cards that could be built on it (one rank lower, the
// other colour) are already up, and so are the cards of its own colour that
// could be built on those. Aces and twos never hold anything that matters.
const isSafeToFoundation = (position: Position, card: number): boolean => {
  const suit = suitOf(card);
  const rank = rankOf(card);
  if (position.foundations[suit] !== rank) return false;
  if (rank <= 1) return true;
  const [otherColourA, otherColourB] = isRed(card) ? [0, 3] : [1, 2];
  const sameColour = 3 - suit;
  return (
    (position.foundations[otherColourA] ?? 0) >= rank &&
    (position.foundations[otherColourB] ?? 0) >= rank &&
    (position.foundations[sameColour] ?? 0) >= rank - 1
  );
};

// Turns over uncovered cards and sends safe cards up, until neither applies.
// Changes `position` and returns the foundation steps it took.
const settle = (position: Position): Step[] => {
  const steps: Step[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const from of TABLEAU_INDICES) {
      const pile = position.tableau[from]!;
      if (pile.up.length === 0 && pile.down.length > 0) {
        pile.up.push(pile.down.pop()!);
      }
      const top = topOf(pile);
      if (top !== undefined && isSafeToFoundation(position, top)) {
        pile.up.pop();
        position.foundations[suitOf(top)]! += 1;
        steps.push({ kind: "tableauToFoundation", from });
        changed = true;
      }
    }
  }
  return steps;
};

const isWon = (position: Position): boolean =>
  position.foundations.every((count) => count === RANK_COUNT);

// With the talon empty and every card face up, the game is won: the lowest
// cards left are always on top of their piles (anything above them would
// be lower still), so they can always go up next. Returns those steps.
const finishFaceUp = (position: Position): Step[] | null => {
  if (position.talon.length > 0) return null;
  if (position.tableau.some((pile) => pile.down.length > 0)) return null;
  const finished = copyPosition(position);
  const steps: Step[] = [];
  while (!isWon(finished)) {
    const from = TABLEAU_INDICES.find((index) => {
      const top = topOf(finished.tableau[index]!);
      return top !== undefined && finished.foundations[suitOf(top)] === rankOf(top);
    });
    if (from === undefined) throw new Error("solver: face-up finish got stuck");
    const card = finished.tableau[from]!.up.pop()!;
    finished.foundations[suitOf(card)]! += 1;
    steps.push({ kind: "tableauToFoundation", from });
  }
  return steps;
};

// The steps worth trying from a position, most promising first: cards up to
// the foundations, moves that turn a card over or empty a pile, cards from
// the waste, other tableau moves, and pulling cards back down last. A quick
// search leaves out the last two kinds unless the tableau move lets a card go
// straight up.
const candidateSteps = (position: Position, quick: boolean, allowPulls: boolean): Step[] => {
  const { tableau, foundations, talon } = position;
  const toFoundation: Step[] = [];
  const opening: Step[] = [];
  const fromTalon: Step[] = [];
  const shifting: Step[] = [];
  const pulls: Step[] = [];
  const tops = tableau.map(topOf);
  const firstEmpty = tops.indexOf(undefined);

  // Where a card could go in the tableau. One empty pile stands for all.
  const targetsFor = (card: number, from?: TableauIndex): TableauIndex[] => {
    const targets: TableauIndex[] = [];
    for (const to of TABLEAU_INDICES) {
      if (to === from) continue;
      const top = tops[to];
      if (top === undefined ? rankOf(card) === KING && to === firstEmpty : buildsOn(card, top)) {
        targets.push(to);
      }
    }
    return targets;
  };

  for (const from of TABLEAU_INDICES) {
    const pile = tableau[from]!;
    const top = topOf(pile);
    if (top !== undefined && foundations[suitOf(top)] === rankOf(top)) {
      toFoundation.push({ kind: "tableauToFoundation", from });
    }
    for (let count = 1; count <= pile.up.length; count += 1) {
      const head = pile.up[pile.up.length - count]!;
      const whole = count === pile.up.length;
      for (const to of targetsFor(head, from)) {
        // A bare pile moved into an empty one is the same position.
        if (whole && pile.down.length === 0 && tableau[to]!.up.length === 0) continue;
        const step: Step = { kind: "tableauToTableau", from, to, count };
        if (whole) {
          opening.push(step);
        } else if (!quick) {
          shifting.push(step);
        } else {
          const uncovered = pile.up[pile.up.length - count - 1]!;
          if (foundations[suitOf(uncovered)] === rankOf(uncovered)) opening.push(step);
        }
      }
    }
  }

  for (const at of reachableTalonPositions(talon.length, position.drawn)) {
    const card = talon[at - 1]!;
    if (foundations[suitOf(card)] === rankOf(card)) {
      toFoundation.push({ kind: "talonToFoundation", at });
    }
    for (const to of targetsFor(card)) fromTalon.push({ kind: "talonToTableau", at, to });
  }

  foundations.forEach((count, suit) => {
    if (count === 0 || quick || !allowPulls) return;
    const card = suit * RANK_COUNT + count - 1;
    // It would only go straight back up.
    const lowered = { ...position, foundations: [...foundations] };
    lowered.foundations[suit] = count - 1;
    if (isSafeToFoundation(lowered, card)) return;
    for (const to of targetsFor(card)) pulls.push({ kind: "foundationToTableau", suit, to });
  });

  return [...toFoundation, ...opening, ...fromTalon, ...shifting, ...pulls];
};

// The position after a step, before settle().
const applyStep = (position: Position, step: Step): Position => {
  const next = copyPosition(position);
  switch (step.kind) {
    case "talonToFoundation":
    case "talonToTableau": {
      const [card] = next.talon.splice(step.at - 1, 1);
      next.drawn = step.at - 1;
      if (step.kind === "talonToFoundation") next.foundations[suitOf(card!)]! += 1;
      else next.tableau[step.to]!.up.push(card!);
      break;
    }
    case "tableauToFoundation": {
      const card = next.tableau[step.from]!.up.pop()!;
      next.foundations[suitOf(card)]! += 1;
      break;
    }
    case "tableauToTableau": {
      const moving = next.tableau[step.from]!.up.splice(-step.count);
      next.tableau[step.to]!.up.push(...moving);
      break;
    }
    case "foundationToTableau": {
      next.foundations[step.suit]! -= 1;
      next.tableau[step.to]!.up.push(step.suit * RANK_COUNT + next.foundations[step.suit]!);
      break;
    }
  }
  return next;
};

// Identifies where the cards are, for the seen-set; the waste boundary is
// kept apart (see SeenPositions). The foundations follow from the other
// cards, so they're left out. Piles are sorted, since their order doesn't
// matter.
const cardsKey = (position: Position): string => {
  const chars = (cards: number[]): string => {
    let text = "";
    for (const card of cards) text += KEY_CHARS[card]!;
    return text;
  };
  const tableau = position.tableau.map((pile) => `${chars(pile.down)}|${chars(pile.up)}`);
  tableau.sort();
  return `${chars(position.talon)}:${tableau.join(",")}`;
};
// One printable character per card, clear of the separators above.
const KEY_CHARS = Array.from({ length: SUITS.length * RANK_COUNT }, (_, card) =>
  String.fromCharCode(card + 65),
);

// The positions a search has seen, or can do no better than one it has seen.
// Drawing is free, so a position can reach every waste boundary its draws
// lead to: from boundary b, b + 3, b + 6 and so on, then the multiples of
// three after a recycle (the end of the talon counts as a multiple: it
// reaches the same tops). With the same cards in the same places, a boundary
// that one already seen can draw to adds nothing new: whatever it can do,
// the seen one could. So for each card layout it's enough to remember, per
// remainder mod 3, the lowest boundary seen.
class SeenPositions {
  // Per card layout, the lowest boundary seen with remainder 1 and with
  // remainder 2. Having an entry at all means some boundary was seen, which
  // covers the multiples of three.
  private readonly lowest = new Map<string, [number, number]>();

  // Records `position` and returns true if it is new and worth searching.
  public add(position: Position): boolean {
    const { drawn, talon } = position;
    const boundary = drawn % DRAW_COUNT === 0 || drawn === talon.length ? 0 : drawn;
    const key = cardsKey(position);
    const lowest = this.lowest.get(key);
    if (boundary === 0) {
      if (lowest) return false;
      this.lowest.set(key, [Infinity, Infinity]);
      return true;
    }
    const slot = (boundary % DRAW_COUNT) - 1;
    if (!lowest) {
      const fresh: [number, number] = [Infinity, Infinity];
      fresh[slot] = boundary;
      this.lowest.set(key, fresh);
      return true;
    }
    if ((lowest[slot] ?? Infinity) <= boundary) return false;
    lowest[slot] = boundary;
    return true;
  }
}

// How promising a position looks to the quick pass: cards turned over count
// most, then cards on the foundations, then a shorter talon.
const promise = (position: Position): number => {
  let hidden = 0;
  for (const pile of position.tableau) hidden += pile.down.length;
  let up = 0;
  for (const count of position.foundations) up += count;
  return -hidden * HIDDEN_WEIGHT + up * FOUNDATION_WEIGHT - position.talon.length;
};
const HIDDEN_WEIGHT = 8;
const FOUNDATION_WEIGHT = 3;

type QuickNode = {
  position: Position;
  score: number;
  // Ties go to the newest node, so the search dives instead of spreading out.
  order: number;
  parent: QuickNode | null;
  // How this position was reached from its parent: the chosen step, then the
  // steps settle() took.
  steps: Step[];
};

// The quick pass's open positions, best first (a binary max-heap).
class QuickQueue {
  private readonly heap: QuickNode[] = [];

  public get size(): number {
    return this.heap.length;
  }

  public push(node: QuickNode): void {
    const heap = this.heap;
    heap.push(node);
    let index = heap.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!QuickQueue.before(node, heap[parent]!)) break;
      heap[index] = heap[parent]!;
      index = parent;
    }
    heap[index] = node;
  }

  public pop(): QuickNode | undefined {
    const heap = this.heap;
    const best = heap[0];
    const last = heap.pop();
    if (best === undefined || last === undefined || heap.length === 0) return best;
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      if (left >= heap.length) break;
      const right = left + 1;
      const child =
        right < heap.length && QuickQueue.before(heap[right]!, heap[left]!) ? right : left;
      if (!QuickQueue.before(heap[child]!, last)) break;
      heap[index] = heap[child]!;
      index = child;
    }
    heap[index] = last;
    return best;
  }

  private static before(a: QuickNode, b: QuickNode): boolean {
    return a.score !== b.score ? a.score > b.score : a.order > b.order;
  }
}

type Frame = {
  position: Position;
  candidates: Step[];
  next: number;
  // How this position was reached from the one below it on the stack: the
  // chosen step, then the steps settle() took.
  steps: Step[];
};

// Turns the search's steps into Game moves, inserting the draws that bring
// each talon card to the top and choosing foundation piles the way a player
// would: the suit's own pile, else the first empty one.
const toGameMoves = (start: GameState, steps: ReadonlyArray<Step>): Move[] => {
  let state = copyState(start);
  const moves: Move[] = [];
  const foundationFor = (suit: number): FoundationIndex => {
    const own = state.foundations.findIndex((foundation) => foundation.suit === SUITS[suit]);
    const index = own >= 0 ? own : state.foundations.findIndex((f) => f.cards.length === 0);
    return index as FoundationIndex;
  };
  const play = (move: Move): void => {
    const before = copyState(state);
    const after = copyState(state);
    switch (move.kind) {
      case "draw":
        state = drawCards(after);
        break;
      case "wasteToFoundation":
        state = moveWasteCardToFoundation(after, move.foundationIndex);
        break;
      case "wasteToTableau":
        state = moveWasteCardToTableau(after, move.tableauIndex);
        break;
      case "tableauToFoundation":
        state = moveTableauCardToFoundation(after, move.tableauIndex, move.foundationIndex);
        break;
      case "tableauToTableau":
        state = moveTableauCardsToTableau(after, move.from, move.to, move.count);
        break;
      case "foundationToTableau":
        state = moveFoundationCardToTableau(after, move.foundationIndex, move.tableauIndex);
        break;
    }
    if (areStatesEqual(before, state)) throw new Error(`solver: illegal ${move.kind}`);
    moves.push(move);
  };

  for (const step of steps) {
    switch (step.kind) {
      case "talonToFoundation":
      case "talonToTableau": {
        for (let guard = 0; state.waste.length !== step.at; guard += 1) {
          if (guard > 100) throw new Error("solver: talon card never came up");
          play({ kind: "draw" });
        }
        if (step.kind === "talonToTableau") {
          play({ kind: "wasteToTableau", tableauIndex: step.to });
        } else {
          const top = state.waste[state.waste.length - 1]!;
          play({ kind: "wasteToFoundation", foundationIndex: foundationFor(suitOf(cardId(top))) });
        }
        break;
      }
      case "tableauToFoundation": {
        const pile = state.tableau[step.from];
        const top = pile[pile.length - 1]!;
        play({
          kind: "tableauToFoundation",
          tableauIndex: step.from,
          foundationIndex: foundationFor(suitOf(cardId(top))),
        });
        break;
      }
      case "tableauToTableau":
        play({ kind: "tableauToTableau", from: step.from, to: step.to, count: step.count });
        break;
      case "foundationToTableau":
        play({
          kind: "foundationToTableau",
          foundationIndex: foundationFor(step.suit),
          tableauIndex: step.to,
        });
        break;
    }
  }
  return moves;
};

// Searches in two passes. The quick pass is a best-first search over only the
// moves that usually matter (see candidateSteps and promise), which finds most
// wins fast; a win it finds is a real win. If it runs out of positions or of
// its share of the budget, the full pass starts again: a depth-first search
// over every move, which is the only one that can prove a deal unwinnable.
export class DealSearch implements DealSolver {
  private readonly start: GameState;
  private readonly quickBudget: number;
  private seen = new SeenPositions();
  private queue: QuickQueue | null = new QuickQueue();
  private stack: Frame[] = [];
  private nodes = 0;
  private verdict: SolveVerdict | null = null;
  // The steps of the winning line, once found.
  private line: Step[] | null = null;

  public constructor(
    state: GameState,
    private readonly maxNodes: number,
    // Off only in tests that check the search against a brute-force one,
    // which can't afford pulls.
    private readonly pulls = true,
  ) {
    this.start = copyState(state);
    this.quickBudget = Math.floor(maxNodes * QUICK_SHARE);
    const position = toPosition(this.start);
    this.reach(position, null, settle(position));
  }

  public get nodesSearched(): number {
    return this.nodes;
  }

  public step(nodes: number): SolveVerdict | null {
    const limit = this.nodes + nodes;
    while (this.verdict === null) {
      if (this.nodes >= limit && this.nodes < this.maxNodes) return null;
      if (this.queue) {
        this.quickStep();
      } else {
        this.fullStep();
      }
    }
    return this.verdict;
  }

  // The Game moves of a winning line from the searched position, once the
  // search has found one. Not part of the public solver yet: it's here for
  // the tests, which replay it to check the solver keeps the game's rules.
  public winningLine(): Move[] | null {
    return this.line ? toGameMoves(this.start, this.line) : null;
  }

  private quickStep(): void {
    const node = this.queue?.pop();
    if (!node || this.nodes >= this.quickBudget) {
      // On to the full pass, from the start.
      this.queue = null;
      this.seen = new SeenPositions();
      const position = toPosition(this.start);
      this.visit(position, settle(position));
      return;
    }
    for (const candidate of candidateSteps(node.position, true, false)) {
      const position = applyStep(node.position, candidate);
      this.reach(position, node, [candidate, ...settle(position)]);
      if (this.verdict) return;
    }
  }

  private fullStep(): void {
    const frame = this.stack[this.stack.length - 1];
    if (!frame) {
      this.verdict = "unwinnable";
      return;
    }
    if (this.nodes >= this.maxNodes) {
      this.verdict = "unknown";
      return;
    }
    const candidate = frame.candidates[frame.next];
    frame.next += 1;
    if (!candidate) {
      this.stack.pop();
      return;
    }
    const position = applyStep(frame.position, candidate);
    this.visit(position, [candidate, ...settle(position)]);
  }

  // Records a win, and returns true, if `position` is won or as good as won.
  // `earlier` gives the steps that led here; it's only worth working out then.
  private won(position: Position, earlier: () => Step[]): boolean {
    const finish = isWon(position) ? [] : finishFaceUp(position);
    if (!finish) return false;
    this.line = [...earlier(), ...finish];
    this.verdict = "winnable";
    return true;
  }

  // The quick pass reaching a position.
  private reach(position: Position, parent: QuickNode | null, steps: Step[]): void {
    const earlier = (): Step[] => {
      const path: Step[][] = [steps];
      for (let node = parent; node; node = node.parent) path.unshift(node.steps);
      return path.flat();
    };
    if (this.won(position, earlier)) return;
    if (!this.seen.add(position)) return;
    this.nodes += 1;
    this.queue?.push({ position, score: promise(position), order: this.nodes, parent, steps });
  }

  // The full pass reaching a position.
  private visit(position: Position, steps: Step[]): void {
    const earlier = (): Step[] => [...this.stack.flatMap((frame) => frame.steps), ...steps];
    if (this.won(position, earlier)) return;
    if (!this.seen.add(position)) return;
    this.nodes += 1;
    this.stack.push({
      position,
      candidates: candidateSteps(position, false, this.pulls),
      next: 0,
      steps,
    });
  }
}

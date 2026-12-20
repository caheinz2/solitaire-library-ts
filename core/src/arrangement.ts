// The positions that can be reached from a game without making progress.
//
// Only two kinds of move can't be taken back: turning a face-down card over,
// and playing a card out of the stock or waste. Those are progress. All the
// others are shuffles: they only move the same face-up cards around, and can
// go round in circles for ever. Between two steps of progress the face-down
// cards, the stock and the waste stay as they are, so a position is fully
// described by what each of the other cards lies on: its arrangement.
//
// There can be very many arrangements, but most differ in a way that doesn't
// matter. A card lying on another face-up card can only ever move to that
// card's twin, the one of the same rank and colour (8♥ from 9♠ to 9♣), and
// it can always move back. So whenever one twin is covered and the other
// isn't, the cards on top can swap sides freely. `swapKey` gives arrangements
// that differ only by such swaps the same key, and `shuffles` makes the swap
// itself where one is needed to free a card. That leaves few arrangements to
// search, with nothing missed.

import { RANKS, SUITS } from "./game-constants.js";
import { cardId, rankOf, reachableTalonPositions, suitOf } from "./solver.js";
import type { GameState } from "./types/state.js";

// For each card, the card it lies on, or one of the values below. Cards are
// numbered as in the solver.
export type Arrangement = ReadonlyArray<number>;
const CARD_COUNT = SUITS.length * RANKS.length;
const KING = RANKS.length - 1;
// At the bottom of its pile, or on a face-down card.
const BASE = CARD_COUNT;
// On its foundation.
const UP = CARD_COUNT + 1;
// Face down, or in the stock or waste.
const ELSEWHERE = CARD_COUNT + 2;

// What stays the same until there is progress.
export type Surroundings = Readonly<{
  // The cards drawing can bring to the top of the waste.
  talon: ReadonlyArray<number>;
  // The lowest face-up cards of the piles that have face-down cards.
  onHidden: ReadonlyArray<number>;
}>;

// Where a card can be put: on a card, in an empty pile or on its foundation.
export type Target = number | "empty" | "foundation";

// `card` (with the cards on it) moving to `to`. If `swap` is set, the card
// lying on `card` has to move to `card`'s twin first.
export type Step = Readonly<{ card: number; to: Target; swap: boolean }>;

// The other card of the same rank and colour.
export const twinOf = (card: number): number =>
  (SUITS.length - 1 - suitOf(card)) * RANKS.length + rankOf(card);

// The two cards `card` can lie on in the tableau, or none for a king.
const BUILDS_ON: ReadonlyArray<ReadonlyArray<number>> = Array.from(
  { length: CARD_COUNT },
  (_, card) => {
    if (rankOf(card) === KING) return [];
    // Suits 0 and 3 are black, 1 and 2 red (SUITS order).
    const suit = suitOf(card) === 0 || suitOf(card) === SUITS.length - 1 ? 1 : 0;
    const target = suit * RANKS.length + rankOf(card) + 1;
    return [target, twinOf(target)];
  },
);

// The two cards that can lie on `card`, or none for an ace.
const BUILDS_ON_IT: ReadonlyArray<ReadonlyArray<number>> = BUILDS_ON.map((_, card) =>
  BUILDS_ON.flatMap((targets, other) => (targets.includes(card) ? [other] : [])),
);

export const surroundingsOf = (state: GameState): Surroundings => {
  const talon = [...state.waste, ...[...state.stock].reverse()].map(cardId);
  return {
    talon: reachableTalonPositions(talon.length, state.waste.length).map((at) => talon[at - 1]!),
    onHidden: state.tableau.flatMap((pile) => {
      const lowest = pile.findIndex((card) => card.faceUp);
      return lowest > 0 ? [cardId(pile[lowest]!)] : [];
    }),
  };
};

export const arrangementOf = (state: GameState): Arrangement => {
  const liesOn = Array.from({ length: CARD_COUNT }, () => ELSEWHERE);
  for (const foundation of state.foundations) {
    for (const card of foundation.cards) liesOn[cardId(card)] = UP;
  }
  for (const pile of state.tableau) {
    pile.forEach((card, index) => {
      const below = pile[index - 1];
      if (card.faceUp) liesOn[cardId(card)] = below?.faceUp ? cardId(below) : BASE;
    });
  }
  return liesOn;
};

// What can be done from one arrangement.
export class Options {
  // The card lying on each card, or -1.
  private readonly covering: number[] = Array.from({ length: CARD_COUNT }, () => -1);
  // How many cards of each suit are up.
  private readonly upCount: number[];
  // Piles with no cards at all.
  private readonly emptyPiles: number;

  public constructor(
    private readonly liesOn: Arrangement,
    private readonly around: Surroundings,
    pileCount: number,
  ) {
    let bases = 0;
    liesOn.forEach((below, card) => {
      if (below < CARD_COUNT) this.covering[below] = card;
      else if (below === BASE) bases += 1;
    });
    this.emptyPiles = pileCount - bases;
    this.upCount = SUITS.map((_, suit) => {
      let count = 0;
      while (count < RANKS.length && liesOn[suit * RANKS.length + count] === UP) count += 1;
      return count;
    });
  }

  // The steps that make progress. Playing a stock or waste card may take some
  // drawing first.
  public progress(): Step[] {
    const steps: Step[] = [];
    for (const card of this.around.talon) {
      if (this.isNextUp(card)) steps.push({ card, to: "foundation", swap: false });
      for (const to of this.tableauTargets(card)) steps.push({ card, to, swap: false });
    }
    for (const card of this.around.onHidden) {
      steps.push(...this.sendingUp(card));
      for (const to of this.tableauTargets(card)) steps.push({ card, to, swap: false });
    }
    return steps;
  }

  // The steps that lead to another arrangement. Where a card could go on
  // either twin only one is listed: what can be done next depends only on
  // which cards lie on the pair, not on which twin each is on.
  public shuffles(): Step[] {
    const steps: Step[] = [];
    this.upCount.forEach((count, suit) => {
      const next = suit * RANKS.length + count;
      if (count < RANKS.length && !this.around.onHidden.includes(next)) {
        steps.push(...this.sendingUp(next));
      }
      const last = next - 1;
      if (count > 0 && this.couldHoldACard(last)) {
        for (const to of this.tableauTargets(last).slice(0, 1)) {
          steps.push({ card: last, to, swap: false });
        }
      }
    });
    this.liesOn.forEach((below, card) => {
      // A whole pile. A king would only go from one empty pile to another.
      if (below !== BASE || rankOf(card) === KING || this.around.onHidden.includes(card)) return;
      for (const to of this.tableauTargets(card).slice(0, 1)) {
        steps.push({ card, to, swap: false });
      }
    });
    return steps;
  }

  // The arrangement after one of the shuffles.
  public after({ card, to, swap }: Step): Arrangement {
    const liesOn = [...this.liesOn];
    if (swap) liesOn[this.covering[card]!] = twinOf(card);
    liesOn[card] = to === "foundation" ? UP : to === "empty" ? BASE : to;
    return liesOn;
  }

  // The same for all arrangements that differ only by swaps between twins:
  // cards that can choose between two twins count as lying on the first.
  public swapKey(): string {
    const codes = this.liesOn.map((below) => {
      if (below >= CARD_COUNT) return below;
      const twin = twinOf(below);
      return twin < below && this.isOpen(twin) ? twin : below;
    });
    return String.fromCharCode(...codes);
  }

  // Face up in the tableau with nothing on it.
  private isOpen(card: number): boolean {
    return this.liesOn[card]! <= BASE && this.covering[card] === -1;
  }

  private isNextUp(card: number): boolean {
    return this.upCount[suitOf(card)] === rankOf(card);
  }

  // Whether pulling `card` down could be of any use. It isn't when the cards
  // that could be built on it are up, and so are the ones that could be built
  // on those (the solver's isSafeToFoundation has the same rule). An ace or a
  // two never is: an ace needs no card to lie on, as it can always go up.
  private couldHoldACard(card: number): boolean {
    const rank = rankOf(card);
    if (rank <= 1) return false;
    const upIn = (other: number): number => this.upCount[suitOf(other)]!;
    const below = BUILDS_ON_IT[card]!;
    return below.some((other) => upIn(other) < rank) || upIn(twinOf(card)) < rank - 1;
  }

  // Sending up a card from the tableau, if that can be done.
  private sendingUp(card: number): Step[] {
    if (!this.isNextUp(card) || this.liesOn[card]! > BASE) return [];
    if (this.isOpen(card)) return [{ card, to: "foundation", swap: false }];
    return this.isOpen(twinOf(card)) ? [{ card, to: "foundation", swap: true }] : [];
  }

  private tableauTargets(card: number): Target[] {
    if (rankOf(card) === KING) return this.emptyPiles > 0 ? ["empty"] : [];
    return BUILDS_ON[card]!.filter((target) => this.isOpen(target));
  }
}

// The position the deal search works on. There is one, changed and
// changed back in place, with a running hash of where every card is.
//
// The stock and waste are one row of cards, the talon: the waste from the
// bottom up, then the stock in drawing order. Drawing only moves the boundary
// between them (`drawn`, the waste's size), so it isn't a move of its own: a
// step names the talon position its card comes from.

import { CARDS, RANK, RANKS, RED, SUIT } from "./cards.ts";
import type { Layout } from "./cards.ts";

// Room for each pile in `cards`: six face-down cards and a full run fit.
export const STRIDE = 24;
const NO_PARENT = CARDS;

// Steps are packed into one number: kind, then two operands and a count.
export const UP = 0; // pile a's top card to its foundation (suit b)
export const TALON_UP = 1; // talon position a to its foundation (suit count)
export const RUN = 2; // the last `count` cards of pile a to pile b
export const RUN_UP = 3; // a RUN, then the card it uncovers goes UP
export const TALON_DOWN = 4; // talon position a to pile b
export const PULL = 5; // the top card of foundation a to pile b
export const packStep = (kind: number, a: number, b: number, count: number): number =>
  kind | (a << 3) | (b << 8) | (count << 12);
export const stepKind = (step: number): number => step & 7;
export const stepA = (step: number): number => (step >> 3) & 31;
export const stepB = (step: number): number => (step >> 8) & 15;
export const stepCount = (step: number): number => (step >> 12) & 31;
// Set on a logged step that turned a card over, so undoing can turn it back.
const TURNED = 1 << 20;

// Seeded random 32-bit numbers (mulberry32). The search's answers must not
// depend on the machine or the day, so nothing here uses Math.random.
export const randomBits = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
};

// A Zobrist hash in two 32-bit halves: the XOR of one random number per fact.
// The facts are which card each tableau card lies on, which cards are face
// down and which are in the talon; the foundations follow from those. Naming
// the card below rather than the pile makes the order of the piles irrelevant.
const bits = randomBits(63);
const numbers = (count: number): Int32Array => Int32Array.from({ length: count }, () => bits());
export const LIES_ON = [numbers(CARDS * (CARDS + 1)), numbers(CARDS * (CARDS + 1))] as const;
const FACE_DOWN = [numbers(CARDS), numbers(CARDS)] as const;
const IN_TALON = [numbers(CARDS), numbers(CARDS)] as const;

// Steps a search can be deep before the log is full.
const MAX_LOG = 400_000;

export class Board {
  readonly cards: Int8Array;
  readonly height: Int8Array;
  // How many cards of each pile are face down.
  readonly down: Int8Array;
  // How many cards of each suit are on the foundations.
  readonly found = new Int8Array(4);
  readonly talon = new Int8Array(CARDS);
  talonSize = 0;
  drawn = 0;
  // Face-down cards left in the tableau.
  hidden = 0;
  hashA = 0;
  hashB = 0;
  // Every step applied and not undone, in order. RUN_UP is logged as its two
  // parts. After a win, this is the winning line.
  readonly log: Int32Array;
  logSize = 0;
  readonly piles: number;
  // The highest rank. Only the tests' small decks change it or the pile count.
  readonly king: number;

  constructor(piles = 7, king = RANKS - 1, maxLog = MAX_LOG) {
    this.log = new Int32Array(maxLog);
    this.piles = piles;
    this.king = king;
    this.cards = new Int8Array(piles * STRIDE);
    this.height = new Int8Array(piles);
    this.down = new Int8Array(piles);
  }

  load(layout: Layout): void {
    this.hashA = 0;
    this.hashB = 0;
    this.hidden = 0;
    this.drawn = layout.drawn ?? 0;
    this.logSize = 0;
    for (let suit = 0; suit < 4; suit += 1) this.found[suit] = layout.found?.[suit] ?? 0;
    this.talonSize = layout.talon.length;
    layout.talon.forEach((card, index) => {
      this.talon[index] = card;
      this.toggle(IN_TALON, card);
    });
    layout.piles.forEach((pile, p) => {
      this.height[p] = pile.length;
      const down = layout.down?.[p] ?? Math.max(0, pile.length - 1);
      this.down[p] = down;
      this.hidden += down;
      pile.forEach((card, index) => {
        this.cards[p * STRIDE + index] = card;
        this.toggleLink(card, p, index);
        if (index < down) this.toggle(FACE_DOWN, card);
      });
    });
  }

  // With the talon empty and every card face up, the lowest cards left are
  // always on top of their piles (anything above them would be lower still),
  // so they can go up one after another.
  get isWon(): boolean {
    return this.talonSize === 0 && this.hidden === 0;
  }

  get logFull(): boolean {
    return this.logSize + 200 > this.log.length;
  }

  apply(step: number): void {
    const a = stepA(step);
    const b = stepB(step);
    switch (stepKind(step)) {
      case UP:
        this.up(a);
        break;
      case RUN:
        this.run(a, b, stepCount(step));
        break;
      case RUN_UP:
        this.run(a, b, stepCount(step));
        this.up(a);
        break;
      case TALON_UP:
        this.found[SUIT[this.takeFromTalon(a)]!]! += 1;
        this.log[this.logSize++] = step;
        break;
      case TALON_DOWN:
        this.place(this.takeFromTalon(a), b);
        this.log[this.logSize++] = step;
        break;
      case PULL:
        this.found[a]! -= 1;
        this.place(a * RANKS + this.found[a]!, b);
        this.log[this.logSize++] = step;
        break;
    }
  }

  // Undoes steps until `size` are left in the log. The hash and the waste
  // boundary aren't worked backwards: the caller saved them, and puts them back.
  undoTo(size: number): void {
    const { cards, height, found, talon } = this;
    while (this.logSize > size) {
      const step = this.log[--this.logSize]!;
      const a = stepA(step);
      const b = stepB(step);
      const count = stepCount(step);
      switch (stepKind(step)) {
        case UP:
          if (step & TURNED) this.turnBack(a);
          found[b]! -= 1;
          cards[a * STRIDE + height[a]!] = b * RANKS + found[b]!;
          height[a]! += 1;
          break;
        case RUN: {
          if (step & TURNED) this.turnBack(a);
          height[b]! -= count;
          const from = b * STRIDE + height[b]!;
          const to = a * STRIDE + height[a]!;
          for (let i = 0; i < count; i += 1) cards[to + i] = cards[from + i]!;
          height[a]! += count;
          break;
        }
        case TALON_UP:
        case TALON_DOWN: {
          let card: number;
          if (stepKind(step) === TALON_DOWN) {
            height[b]! -= 1;
            card = cards[b * STRIDE + height[b]!]!;
          } else {
            found[count]! -= 1;
            card = count * RANKS + found[count]!;
          }
          for (let i = this.talonSize; i >= a; i -= 1) talon[i] = talon[i - 1]!;
          talon[a - 1] = card;
          this.talonSize += 1;
          break;
        }
        case PULL:
          height[b]! -= 1;
          found[a]! += 1;
          break;
      }
    }
  }

  // True if no card could ever need this one in the tableau again: both cards
  // that could be built on it are up, and so is the other card that could be
  // built on those. Aces and twos never hold anything that matters. All that
  // stays true for the rest of the game unless such a card is pulled down
  // first, which by the same reasoning is never needed.
  isDoneWith(suit: number, rank: number): boolean {
    if (rank <= 1) return true;
    const { found } = this;
    const red = suit === 1 || suit === 2;
    return (
      found[red ? 0 : 1]! >= rank && found[red ? 3 : 2]! >= rank && found[3 - suit]! >= rank - 1
    );
  }

  private up(p: number): void {
    const top = this.height[p]! - 1;
    const card = this.cards[p * STRIDE + top]!;
    this.height[p] = top;
    this.toggleLink(card, p, top);
    this.found[SUIT[card]!]! += 1;
    this.log[this.logSize++] = packStep(UP, p, SUIT[card]!, 0) | this.turnOver(p);
  }

  private run(from: number, to: number, count: number): void {
    const { cards, height } = this;
    const start = height[from]! - count;
    const end = height[to]!;
    const head = cards[from * STRIDE + start]!;
    this.toggleLink(head, from, start);
    this.toggleLink(head, to, end);
    for (let i = 0; i < count; i += 1) {
      cards[to * STRIDE + end + i] = cards[from * STRIDE + start + i]!;
    }
    height[from] = start;
    height[to] = end + count;
    this.log[this.logSize++] = packStep(RUN, from, to, count) | this.turnOver(from);
  }

  private takeFromTalon(at: number): number {
    const { talon } = this;
    const card = talon[at - 1]!;
    for (let i = at; i < this.talonSize; i += 1) talon[i - 1] = talon[i]!;
    this.talonSize -= 1;
    this.drawn = at - 1;
    this.toggle(IN_TALON, card);
    return card;
  }

  private place(card: number, p: number): void {
    const height = this.height[p]!;
    this.toggleLink(card, p, height);
    this.cards[p * STRIDE + height] = card;
    this.height[p] = height + 1;
  }

  // Turns pile p's top card over if it is face down.
  private turnOver(p: number): number {
    const height = this.height[p]!;
    if (height === 0 || height !== this.down[p]) return 0;
    this.down[p] -= 1;
    this.hidden -= 1;
    this.toggle(FACE_DOWN, this.cards[p * STRIDE + height - 1]!);
    return TURNED;
  }

  private turnBack(p: number): void {
    this.down[p]! += 1;
    this.hidden += 1;
  }

  private toggle(table: readonly [Int32Array, Int32Array], index: number): void {
    this.hashA ^= table[0][index]!;
    this.hashB ^= table[1][index]!;
  }

  // The fact that `card`, at `index` in pile p, lies on what is below it.
  private toggleLink(card: number, p: number, index: number): void {
    const below = index > 0 ? this.cards[p * STRIDE + index - 1]! : NO_PARENT;
    this.toggle(LIES_ON, card * (CARDS + 1) + below);
  }
}

// True if `card` can be built on `target` in the tableau.
export const buildsOn = (card: number, target: number): boolean =>
  RANK[card]! + 1 === RANK[target]! && RED[card] !== RED[target];

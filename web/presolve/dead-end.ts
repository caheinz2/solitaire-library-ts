// Spots lost positions early. It plays an easier game than the real one, in
// which anything that helps stays available: an uncovered card stays
// uncovered, and cards never get in each other's way. If some card can't be
// uncovered even then, the real position can't be won. A "not a dead end"
// proves nothing.
//
// In the easier game a buried card comes free when the card above it can
// leave, and a card can leave if
// - every lower card of its suit has been uncovered, so it can go up, or
// - it is a king and some pile can be emptied, or
// - a card it can be built on has been uncovered (or is on a foundation, from
//   where it can be pulled).
// One rule of the real game is kept on top, because without it many lost
// deals look fine: the two cards of one rank and colour (a "pair", such as
// the red nines) can only be built on the same two cards. With just one of
// those uncovered, only one of the pair can use it, for as long as neither of
// the pair can go up. Which one is a choice, and the position is only a dead
// end if both choices are.

import type { Board } from "./board.ts";
import { STRIDE } from "./board.ts";
import { RANK, RED, SUIT } from "./cards.ts";

// The state of the easier game is a row of numbers, so a choice can copy it.
const UNCOVERED = 0; // per suit: bit set of ranks uncovered or on the foundation
const REACH = 4; // per suit: how far its foundation can get
const PARENT = 8; // per colour: two bits per rank, see below
const TALON_OPEN = 10; // bit set of talon positions uncovered
const TALON_LEFT = 11; // bit set of talon positions whose card has left
const BURIED = 12; // cards not uncovered yet
const EMPTIED = 13; // piles that are or can be emptied
const HEAD = 14; // per pile: index of the card whose leaving uncovers the next
const maxPiles = 7;
const ROW = HEAD + maxPiles;

// What PARENT says about a pair that has just one card to be built on:
const OPEN = 0; // either may take it
const TAKEN = 1;
const BARRED = 2; // BARRED is the pair's first suit, BARRED + 1 the second

const NO = 0;
const IF_TAKING_PARENT = 1;
const YES = 2;

// How many choices to follow before giving up with "not a dead end".
const MAX_CHOICES = 40;

export class DeadEndTest {
  private readonly rows = new Int32Array(ROW * (MAX_CHOICES + 2));
  private choicesLeft = 0;
  private readonly board: Board;

  constructor(board: Board) {
    if (board.piles > maxPiles) throw new Error("dead-end test: too many piles");
    this.board = board;
  }

  isDeadEnd(): boolean {
    const { cards, height, down, found, talonSize, drawn, piles, hidden } = this.board;
    const { rows } = this;
    rows.fill(0, 0, ROW);
    for (let suit = 0; suit < 4; suit += 1) {
      rows[UNCOVERED + suit] = (1 << found[suit]!) - 1;
      rows[REACH + suit] = found[suit]!;
    }
    for (let p = 0; p < piles; p += 1) {
      const top = height[p]!;
      const head = down[p]!;
      for (let index = head; index < top; index += 1) {
        const card = cards[p * STRIDE + index]!;
        rows[UNCOVERED + SUIT[card]!]! |= 1 << RANK[card]!;
        // A card built on another holds that place already.
        if (index > head) rows[PARENT + RED[card]!]! |= TAKEN << (2 * RANK[card]!);
      }
      rows[HEAD + p] = top > 0 ? head : -1;
      if (top === 0) rows[EMPTIED]! += 1;
    }
    rows[BURIED] = hidden + talonSize;
    // What drawing can bring up: every third card from here, then every third
    // from the start, and always the last.
    if (drawn > 0) this.uncoverTalon(0, drawn);
    for (let at = drawn + 3; at < talonSize; at += 3) this.uncoverTalon(0, at);
    for (let at = 3; at < talonSize; at += 3) this.uncoverTalon(0, at);
    if (talonSize > 0) this.uncoverTalon(0, talonSize);
    this.choicesLeft = MAX_CHOICES;
    return this.isStuck(0);
  }

  private isStuck(row: number): boolean {
    const { rows } = this;
    const { cards, talon, piles, king } = this.board;
    for (;;) {
      // Everything that can happen without a choice. `choice` ends up as a
      // card that could leave by taking its pair's only parent: a pile, or
      // maxPiles + a talon position.
      let choice = -1;
      for (let again = true; again;) {
        if (rows[row + BURIED] === 0) return false;
        again = false;
        choice = -1;
        for (let suit = 0; suit < 4; suit += 1) {
          const uncovered = rows[row + UNCOVERED + suit]!;
          while (uncovered & (1 << rows[row + REACH + suit]!)) {
            rows[row + REACH + suit]! += 1;
            again = true;
          }
        }
        for (let p = 0; p < piles; p += 1) {
          for (let head = rows[row + HEAD + p]!; head >= 0; head -= 1) {
            const card = cards[p * STRIDE + head]!;
            // A king at the bottom gains nothing by moving to an empty pile.
            if (head === 0 && RANK[card] === king && rows[row + REACH + SUIT[card]!]! < king) break;
            const leaves = this.canLeave(row, card);
            if (leaves === IF_TAKING_PARENT) choice = p;
            if (leaves !== YES) break;
            this.leavePile(row, p);
            again = true;
          }
        }
        for (
          let waiting = rows[row + TALON_OPEN]! & ~rows[row + TALON_LEFT]!;
          waiting !== 0;
          waiting &= waiting - 1
        ) {
          const at = 31 - Math.clz32(waiting & -waiting);
          const leaves = this.canLeave(row, talon[at - 1]!);
          if (leaves === IF_TAKING_PARENT) choice = maxPiles + at;
          if (leaves === YES) {
            this.leaveTalon(row, at);
            again = true;
          }
        }
      }
      if (choice < 0) return true;
      this.choicesLeft -= 1;
      if (this.choicesLeft <= 0) return false;

      // Either this card takes the parent (played out on a copy)...
      const card =
        choice < maxPiles
          ? cards[choice * STRIDE + rows[row + HEAD + choice]!]!
          : talon[choice - maxPiles - 1]!;
      const colour = PARENT + RED[card]!;
      const shift = 2 * RANK[card]!;
      const before = (rows[row + colour]! >> shift) & 3;
      const copy = row + ROW;
      for (let i = 0; i < ROW; i += 1) rows[copy + i] = rows[row + i]!;
      rows[copy + colour] = (rows[row + colour]! & ~(3 << shift)) | (TAKEN << shift);
      if (choice < maxPiles) this.leavePile(copy, choice);
      else this.leaveTalon(copy, choice - maxPiles);
      if (!this.isStuck(copy)) return false;
      // ...or it never does. If its mate was already barred, nobody does.
      const after = before === OPEN ? BARRED + secondOfPair(card) : TAKEN;
      rows[row + colour] = (rows[row + colour]! & ~(3 << shift)) | (after << shift);
    }
  }

  private canLeave(row: number, card: number): number {
    const { rows } = this;
    const rank = RANK[card]!;
    const suit = SUIT[card]!;
    if (rows[row + REACH + suit]! >= rank) return YES;
    if (rank === this.board.king) return rows[row + EMPTIED]! > 0 ? YES : NO;
    // The two cards of the other colour, one rank up.
    const red = RED[card]!;
    const first = (rows[row + UNCOVERED + (red ? 0 : 1)]! >> (rank + 1)) & 1;
    const second = (rows[row + UNCOVERED + (red ? 3 : 2)]! >> (rank + 1)) & 1;
    if (first + second === 2) return YES;
    if (first + second === 0) return NO;
    // One place for the pair, but its mate can clear it by going up.
    if (rows[row + REACH + 3 - suit]! >= rank) return YES;
    const parent = (rows[row + PARENT + red]! >> (2 * rank)) & 3;
    if (parent === OPEN) return IF_TAKING_PARENT;
    return parent >= BARRED && parent !== BARRED + secondOfPair(card) ? IF_TAKING_PARENT : NO;
  }

  private leavePile(row: number, p: number): void {
    const { rows } = this;
    const head = rows[row + HEAD + p]! - 1;
    rows[row + HEAD + p] = head;
    if (head < 0) {
      rows[row + EMPTIED]! += 1;
      return;
    }
    const card = this.board.cards[p * STRIDE + head]!;
    rows[row + UNCOVERED + SUIT[card]!]! |= 1 << RANK[card]!;
    rows[row + BURIED]! -= 1;
  }

  // Playing a talon card uncovers the one before it, and shifts which of the
  // later ones drawing brings up: count them all as uncovered.
  private leaveTalon(row: number, at: number): void {
    this.rows[row + TALON_LEFT]! |= 1 << at;
    if (at > 1) this.uncoverTalon(row, at - 1);
    let later = ((2 << this.board.talonSize) - (2 << at)) & ~this.rows[row + TALON_OPEN]!;
    for (; later !== 0; later &= later - 1) {
      this.uncoverTalon(row, 31 - Math.clz32(later & -later));
    }
  }

  private uncoverTalon(row: number, at: number): void {
    const { rows } = this;
    if (rows[row + TALON_OPEN]! & (1 << at)) return;
    rows[row + TALON_OPEN]! |= 1 << at;
    rows[row + BURIED]! -= 1;
    const card = this.board.talon[at - 1]!;
    rows[row + UNCOVERED + SUIT[card]!]! |= 1 << RANK[card]!;
  }
}

// 0 or 1: which of the two cards of its rank and colour this is.
const secondOfPair = (card: number): number => (SUIT[card]! > 1 ? 1 : 0);

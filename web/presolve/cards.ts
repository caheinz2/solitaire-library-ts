// Cards as small numbers, for the pre-solve's search: suit index * 13 + rank
// index, with suits in the order clubs, diamonds, hearts, spades and the ace
// as rank 0. The tables are plain typed arrays because the search reads them
// hundreds of millions of times.

import type { Card, Game, Rank, Suit } from "@caheinz2/solitaire-core";

const SUIT_NAMES: ReadonlyArray<Suit> = ["clubs", "diamonds", "hearts", "spades"];
const RANK_NAMES: ReadonlyArray<Rank> = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];

export const RANKS = 13;
export const CARDS = 52;
export const SUIT = Int8Array.from({ length: CARDS }, (_, card) => Math.floor(card / RANKS));
export const RANK = Int8Array.from({ length: CARDS }, (_, card) => card % RANKS);
// 1 for diamonds and hearts. The other suit of the same colour is 3 - suit.
export const RED = Int8Array.from({ length: CARDS }, (_, card) =>
  card >= RANKS && card < 3 * RANKS ? 1 : 0,
);

// A deal as the search takes it: the talon in the order it will be drawn, and
// the piles from bottom to top with only the last card face up.
export type Layout = Readonly<{
  talon: ReadonlyArray<number>;
  piles: ReadonlyArray<ReadonlyArray<number>>;
}>;

export const cardNumber = (card: Card): number =>
  SUIT_NAMES.indexOf(card.suit) * RANKS + RANK_NAMES.indexOf(card.rank);

// The layout of a freshly dealt game.
export const layoutOf = (game: Game): Layout => ({
  talon: [...game.stock].reverse().map(cardNumber),
  piles: game.tableau.map((pile) => pile.map(cardNumber)),
});

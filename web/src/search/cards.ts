// Cards as small numbers, for the deal search: suit index * 13 + rank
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

// A position as the search takes it: the talon (the waste from the bottom up,
// then the stock in the order it will be drawn) and the piles from bottom to
// top. The rest says how far the game has got, and is left out for a deal
// nobody has played: only each pile's last card is face up then.
export type Layout = Readonly<{
  talon: ReadonlyArray<number>;
  piles: ReadonlyArray<ReadonlyArray<number>>;
  // How many talon cards are in the waste.
  drawn?: number;
  // How many cards of each pile are face down.
  down?: ReadonlyArray<number>;
  // How many cards of each suit are on the foundations.
  found?: ReadonlyArray<number>;
}>;

export const cardNumber = (card: Card): number =>
  SUIT_NAMES.indexOf(card.suit) * RANKS + RANK_NAMES.indexOf(card.rank);

// Where a game stands now.
export const layoutOf = (
  game: Pick<Game, "stock" | "waste" | "foundations" | "tableau">,
): Layout => {
  const { waste, foundations, tableau } = game;
  return {
    talon: [...waste, ...[...game.stock].reverse()].map(cardNumber),
    piles: tableau.map((pile) => pile.map(cardNumber)),
    drawn: waste.length,
    down: tableau.map((pile) => pile.filter((card) => !card.faceUp).length),
    found: SUIT_NAMES.map(
      (suit) => foundations.find((foundation) => foundation.suit === suit)?.cards.length ?? 0,
    ),
  };
};

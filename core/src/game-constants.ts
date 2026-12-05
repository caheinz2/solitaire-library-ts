import type { Rank, Suit } from "./types/cards.js";
import type { FoundationIndex, TableauIndex } from "./types/state.js";

export const SUITS: ReadonlyArray<Suit> = ["clubs", "diamonds", "hearts", "spades"];

export const RANKS: ReadonlyArray<Rank> = [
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

export const TABLEAU_INDICES: ReadonlyArray<TableauIndex> = [0, 1, 2, 3, 4, 5, 6];

export const FOUNDATION_INDICES: ReadonlyArray<FoundationIndex> = [0, 1, 2, 3];

export const DRAW_COUNT = 3;

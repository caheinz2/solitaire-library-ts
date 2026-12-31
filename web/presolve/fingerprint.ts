// A number that stands for the rules the stored answers depend on: the shuffle,
// the deal and which moves are legal. It is worked out by playing the real
// game, not from a version someone has to remember to raise, so a change to
// any of them changes it, and the test that compares it with the shipped file
// fails until the deals are solved again.

import { Game } from "@caheinz2/solitaire-core";
import type { FoundationIndex, TableauIndex } from "@caheinz2/solitaire-core";
import { mulberry32 } from "../src/rng.ts";
import { randomBits } from "../src/search/board.ts";
import { cardNumber } from "../src/search/cards.ts";

// First deals, last deals and some between.
const SEEDS = [1, 2, 3, 47918, 99998, 99999];
const DEALS = 60;
const ATTEMPTS = 400;

export const rulesFingerprint = (): number => {
  // FNV-1a over everything seen.
  let hash = 0x811c9dc5;
  const mix = (value: number): void => {
    hash = Math.imul(hash ^ value, 0x01000193) >>> 0;
  };
  const mixBoard = (game: Game): void => {
    const piles = [
      game.stock,
      game.waste,
      ...game.foundations.map((foundation) => foundation.cards),
      ...game.tableau,
    ];
    for (const pile of piles) {
      mix(pile.length);
      for (const card of pile) mix(2 * cardNumber(card) + (card.faceUp ? 1 : 0));
    }
  };

  const seeds = [...SEEDS, ...Array.from({ length: DEALS }, (_, index) => 100 + 1601 * index)];
  for (const seed of seeds) {
    const game = Game.create({ rng: mulberry32(seed) });
    mixBoard(game);
    // Try moves at random, legal or not, and take in which ones were allowed.
    const random = randomBits(seed);
    const pick = (count: number): number => random() % count;
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const pile = pick(7) as TableauIndex;
      const other = pick(7) as TableauIndex;
      const foundation = pick(4) as FoundationIndex;
      const attempts = [
        () => game.draw(),
        () => game.moveWasteToTableau(pile),
        () => game.moveWasteToFoundation(foundation),
        () => game.moveTableauToFoundation(pile, foundation),
        () => game.moveTableauToTableau(pile, other, 1 + pick(4)),
        () => game.moveFoundationToTableau(foundation, pile),
      ];
      mix(attempts[pick(attempts.length)]!() ? 1 : 0);
    }
    mixBoard(game);
  }
  return hash;
};

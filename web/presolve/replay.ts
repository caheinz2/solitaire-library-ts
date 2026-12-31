// Plays a win the search found through the real game, so a "winnable" in the
// shipped file never rests on the search's own idea of the rules.

import type { FoundationIndex, Game, TableauIndex } from "@caheinz2/solitaire-core";
import {
  PULL,
  RUN,
  TALON_DOWN,
  TALON_UP,
  UP,
  stepA,
  stepB,
  stepCount,
  stepKind,
} from "../src/search/board.ts";
import type { Board } from "../src/search/board.ts";
import { SUIT, cardNumber } from "../src/search/cards.ts";

const TABLEAU: ReadonlyArray<TableauIndex> = [0, 1, 2, 3, 4, 5, 6];
// More draws than it takes to see any talon card.
const MAX_DRAWS = 30;

// What a replay needs of a game, so that the app's recorded games will do too.
type ReplayedGame = Pick<
  Game,
  | "draw"
  | "waste"
  | "foundations"
  | "tableau"
  | "isWon"
  | "moveWasteToTableau"
  | "moveWasteToFoundation"
  | "moveTableauToTableau"
  | "moveTableauToFoundation"
  | "moveFoundationToTableau"
>;

// `game` is where the search started, and `board` is as it left it on winning.
// Returns whether every step was legal and the game ended up won.
export const replayWins = (game: ReplayedGame, board: Board): boolean => {
  // A suit's own foundation, or the first empty one.
  const foundationFor = (suit: number): FoundationIndex => {
    const { foundations } = game;
    const top = foundations.map(({ cards }) => (cards[0] ? SUIT[cardNumber(cards[0])] : -1));
    return (top.includes(suit) ? top.indexOf(suit) : top.indexOf(-1)) as FoundationIndex;
  };
  const drawTo = (position: number): void => {
    for (let draws = 0; game.waste.length !== position && draws < MAX_DRAWS; draws += 1) {
      game.draw();
    }
  };
  const play = (step: number): boolean => {
    const a = stepA(step);
    const b = stepB(step);
    switch (stepKind(step)) {
      case UP:
        return game.moveTableauToFoundation(a as TableauIndex, foundationFor(b));
      case RUN:
        return game.moveTableauToTableau(a as TableauIndex, b as TableauIndex, stepCount(step));
      case TALON_UP:
        drawTo(a);
        return game.moveWasteToFoundation(foundationFor(stepCount(step)));
      case TALON_DOWN:
        drawTo(a);
        return game.moveWasteToTableau(b as TableauIndex);
      case PULL:
        return game.moveFoundationToTableau(foundationFor(a), b as TableauIndex);
      default:
        return false;
    }
  };
  if (!board.log.subarray(0, board.logSize).every(play)) return false;

  // The search stops once every card is face up and the talon is empty: send
  // up what is left.
  const sendOneUp = (): boolean =>
    TABLEAU.some((pile) => {
      const top = game.tableau[pile].at(-1);
      return (
        top !== undefined &&
        game.moveTableauToFoundation(pile, foundationFor(SUIT[cardNumber(top)]!))
      );
    });
  while (!game.isWon && sendOneUp());
  return game.isWon;
};

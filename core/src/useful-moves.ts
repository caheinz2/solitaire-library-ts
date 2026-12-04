// Rule queries: which moves are legal, which of them make progress, and
// whether any progress is left at all. Everything here reads the state and
// never changes it (the deck cycle is simulated on a copy).

import { FOUNDATION_INDICES, TABLEAU_INDICES } from "./game-constants.js";
import { drawCards } from "./moves/draw-cards.js";
import { moveFoundationCardToTableau } from "./moves/move-foundation-to-tableau.js";
import type { Card } from "./types/cards.js";
import type { Move } from "./types/moves.js";
import type { GameState, TableauPile } from "./types/state.js";
import {
  isKing,
  isNextHighestRank,
  isOppositeColor,
} from "./utils/card-ops.js";
import {
  areFoundationsComplete,
  canMoveCardToFoundation,
} from "./utils/foundation-ops.js";
import { copyStack, peekTopCard } from "./utils/stack-ops.js";
import {
  canMoveCardToTableau,
  canMoveTableauRunToTableau,
} from "./utils/tableau-ops.js";
import { copyState, isStockAndWasteEmpty } from "./utils/state-ops.js";

// How many cards at the top of a tableau pile are face up.
const faceUpRunLength = (pile: TableauPile): number => {
  let count = 0;
  while (pile[pile.length - 1 - count]?.faceUp) count += 1;
  return count;
};

const sameCard = (left: Card, right: Card): boolean =>
  left.suit === right.suit && left.rank === right.rank;

// True when `card` could be placed on `target` in the tableau.
const buildsOn = (card: Card, target: Card): boolean =>
  isOppositeColor(card, target) && isNextHighestRank(card, target);

const canGoToFoundation = (state: GameState, card: Card): boolean =>
  state.foundations.some((foundation) =>
    canMoveCardToFoundation(card, foundation),
  );

// Every legal move, in no particular order of preference.
export const legalMoves = (state: GameState): Move[] => {
  const moves: Move[] = [];

  if (!isStockAndWasteEmpty(state)) {
    moves.push({ kind: "draw" });
  }

  const wasteTop = peekTopCard(state.waste);
  if (wasteTop) {
    for (const tableauIndex of TABLEAU_INDICES) {
      if (canMoveCardToTableau(wasteTop, state.tableau[tableauIndex])) {
        moves.push({ kind: "wasteToTableau", tableauIndex });
      }
    }
    for (const foundationIndex of FOUNDATION_INDICES) {
      if (canMoveCardToFoundation(wasteTop, state.foundations[foundationIndex])) {
        moves.push({ kind: "wasteToFoundation", foundationIndex });
      }
    }
  }

  for (const from of TABLEAU_INDICES) {
    const pile = state.tableau[from];
    const runLength = faceUpRunLength(pile);
    for (let count = 1; count <= runLength; count += 1) {
      for (const to of TABLEAU_INDICES) {
        if (
          to !== from &&
          canMoveTableauRunToTableau(pile, state.tableau[to], count)
        ) {
          moves.push({ kind: "tableauToTableau", from, to, count });
        }
      }
    }
    const top = peekTopCard(pile);
    if (top?.faceUp) {
      for (const foundationIndex of FOUNDATION_INDICES) {
        if (canMoveCardToFoundation(top, state.foundations[foundationIndex])) {
          moves.push({ kind: "tableauToFoundation", tableauIndex: from, foundationIndex });
        }
      }
    }
  }

  for (const foundationIndex of FOUNDATION_INDICES) {
    const top = peekTopCard(state.foundations[foundationIndex].cards);
    if (!top) continue;
    for (const tableauIndex of TABLEAU_INDICES) {
      if (canMoveCardToTableau(top, state.tableau[tableauIndex])) {
        moves.push({ kind: "foundationToTableau", foundationIndex, tableauIndex });
      }
    }
  }

  return moves;
};

// The cards that can come to the top of the waste by drawing alone, starting
// with the current top card. Draw-3 deals the deck in a fixed cycle, so this
// walks one full cycle on a copy of the stock and waste.
export const reachableWasteCards = (state: GameState): Card[] => {
  const cards: Card[] = [];
  const addTop = (waste: TableauPile): void => {
    const top = peekTopCard(waste);
    if (top && !cards.some((card) => sameCard(card, top))) cards.push(top);
  };
  addTop(state.waste);

  const cycle: GameState = {
    ...state,
    stock: copyStack(state.stock),
    waste: copyStack(state.waste),
  };
  // The stock size alone pins down where we are in the cycle (drawing keeps
  // the card order, and a recycle puts it back), so stop at a repeat.
  const seenStockSizes = new Set([state.stock.length]);
  while (!isStockAndWasteEmpty(cycle)) {
    drawCards(cycle);
    if (seenStockSizes.has(cycle.stock.length)) break;
    seenStockSizes.add(cycle.stock.length);
    addTop(cycle.waste);
  }
  return cards;
};

const TIER = { foundation: 0, reveal: 1, build: 2, draw: 3 } as const;
type Tier = (typeof TIER)[keyof typeof TIER];

// Legal moves that make progress, best first: moves to a foundation, then
// tableau moves that turn a card over, then building moves, then drawing.
// Moves that only shuffle cards around are left out, and an empty list means
// the game is stuck.
//
// The list is a judgement on this position alone, with no memory of earlier
// moves: a card just pulled down from a foundation is listed going straight
// back up. Callers that act on the first move repeatedly should remember what
// they pulled down (the web app does).
export const usefulMoves = (state: GameState): Move[] =>
  rankUsefulMoves(state, true);

const rankUsefulMoves = (state: GameState, allowPulls: boolean): Move[] => {
  if (areFoundationsComplete(state.foundations)) return [];

  const reachable = reachableWasteCards(state);
  const wasteTop = peekTopCard(state.waste);

  // An emptied column is only worth having if a king can move into it.
  const kingWaiting =
    reachable.some(isKing) ||
    state.tableau.some((pile) =>
      pile.some((card, index) => index > 0 && card.faceUp && isKing(card)),
    );

  // A card pulled down from a foundation is only worth it if something can
  // then be built on it: a waste card the deck cycle brings up, or a move
  // onto it that is useful in its own right once it is there. One pull deep
  // only: lines that need two pulls in a row aren't found.
  const pullHelps = (move: Move & { kind: "foundationToTableau" }): boolean => {
    const card = peekTopCard(state.foundations[move.foundationIndex].cards);
    if (!card) return false;
    if (reachable.some((waiting) => buildsOn(waiting, card))) return true;
    const pulled = moveFoundationCardToTableau(
      copyState(state),
      move.foundationIndex,
      move.tableauIndex,
    );
    return rankUsefulMoves(pulled, false).some(
      (next) =>
        (next.kind === "wasteToTableau" && next.tableauIndex === move.tableauIndex) ||
        (next.kind === "tableauToTableau" && next.to === move.tableauIndex),
    );
  };

  const ranked: { move: Move; tier: Tier }[] = [];
  // Several empty columns or foundations are all the same move; list one.
  const emptyTargetsSeen = new Set<string>();
  const firstEmpty = (key: string): boolean => {
    if (emptyTargetsSeen.has(key)) return false;
    emptyTargetsSeen.add(key);
    return true;
  };

  for (const move of legalMoves(state)) {
    switch (move.kind) {
      case "draw":
        break;
      case "wasteToFoundation":
        if (
          state.foundations[move.foundationIndex].cards.length > 0 ||
          firstEmpty("waste>foundation")
        ) {
          ranked.push({ move, tier: TIER.foundation });
        }
        break;
      case "tableauToFoundation":
        if (
          state.foundations[move.foundationIndex].cards.length > 0 ||
          firstEmpty(`${move.tableauIndex}>foundation`)
        ) {
          ranked.push({ move, tier: TIER.foundation });
        }
        break;
      case "wasteToTableau":
        if (
          state.tableau[move.tableauIndex].length > 0 ||
          firstEmpty("waste>tableau")
        ) {
          ranked.push({ move, tier: TIER.build });
        }
        break;
      case "tableauToTableau": {
        const pile = state.tableau[move.from];
        const targetEmpty = state.tableau[move.to].length === 0;
        if (targetEmpty && !firstEmpty(`${move.from}:${move.count}>tableau`)) {
          break;
        }
        const below = pile[pile.length - move.count - 1];
        if (below && !below.faceUp) {
          ranked.push({ move, tier: TIER.reveal });
        } else if (!below) {
          // A whole pile: moving it to another empty column changes nothing.
          if (!targetEmpty && kingWaiting) {
            ranked.push({ move, tier: TIER.build });
          }
        } else if (canGoToFoundation(state, below)) {
          // Part of a face-up run. Anything that could build on the card it
          // uncovers could build on the target pile instead, so the move only
          // helps if the uncovered card can go up to a foundation.
          ranked.push({ move, tier: TIER.build });
        }
        break;
      }
      case "foundationToTableau": {
        const targetEmpty = state.tableau[move.tableauIndex].length === 0;
        if (
          allowPulls &&
          (!targetEmpty || firstEmpty(`f${move.foundationIndex}>tableau`)) &&
          pullHelps(move)
        ) {
          ranked.push({ move, tier: TIER.build });
        }
        break;
      }
    }
  }

  // Drawing helps if the cycle brings up a different card that can be played.
  const drawHelps = reachable.some(
    (card) =>
      !(wasteTop && sameCard(card, wasteTop)) &&
      (canGoToFoundation(state, card) ||
        state.tableau.some((pile) => canMoveCardToTableau(card, pile))),
  );
  if (drawHelps) ranked.push({ move: { kind: "draw" }, tier: TIER.draw });

  // Array.prototype.sort is stable, so each tier keeps its board order.
  return ranked.sort((a, b) => a.tier - b.tier).map(({ move }) => move);
};

// Stuck: no move makes progress, even after cycling through the whole deck.
// A won game is not stuck. Like usefulMoves, this looks one foundation pull
// ahead, so a rare position that needs several pulls in a row to get going
// counts as stuck.
export const isStuck = (state: GameState): boolean =>
  !areFoundationsComplete(state.foundations) && usefulMoves(state).length === 0;

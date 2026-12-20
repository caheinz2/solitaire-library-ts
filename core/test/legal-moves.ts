import type { GameState, Move } from "../src/index.js";
import { FOUNDATION_INDICES, TABLEAU_INDICES } from "../src/game-constants.js";
import type { TableauPile } from "../src/types/state.js";
import { canMoveCardToFoundation } from "../src/utils/foundation-ops.js";
import { peekTopCard } from "../src/utils/stack-ops.js";
import { canMoveCardToTableau, canMoveTableauRunToTableau } from "../src/utils/tableau-ops.js";
import { isStockAndWasteEmpty } from "../src/utils/state-ops.js";

// How many cards at the top of a tableau pile are face up.
const faceUpRunLength = (pile: TableauPile): number => {
  let count = 0;
  while (pile[pile.length - 1 - count]?.faceUp) count += 1;
  return count;
};

// Every legal move, in no particular order. The brute-force searches in the
// tests use it to check the real ones.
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
        if (to !== from && canMoveTableauRunToTableau(pile, state.tableau[to], count)) {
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

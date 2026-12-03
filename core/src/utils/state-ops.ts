import type { Foundations, GameState, Tableau } from "../types/state.js";
import { copyFoundation } from "./foundation-ops.js";
import { copyStack } from "./stack-ops.js";

export const isStockAndWasteEmpty = (state: GameState): boolean =>
  state.stock.length === 0 && state.waste.length === 0;

export const isStockEmpty = (state: GameState): boolean =>
  state.stock.length === 0;

// After a card leaves the waste, the fan shrinks but never hides the
// waste entirely.
export const shrinkWasteFan = (state: GameState): void => {
  state.wasteFan = Math.min(
    state.waste.length,
    Math.max(1, state.wasteFan - 1),
  );
};

export const copyFoundations = (foundations: Foundations): Foundations => {
  const [first, second, third, fourth] = foundations;

  return [
    copyFoundation(first),
    copyFoundation(second),
    copyFoundation(third),
    copyFoundation(fourth),
  ];
};

export const copyTableau = (tableau: Tableau): Tableau => {
  const [first, second, third, fourth, fifth, sixth, seventh] = tableau;

  return [
    copyStack(first),
    copyStack(second),
    copyStack(third),
    copyStack(fourth),
    copyStack(fifth),
    copyStack(sixth),
    copyStack(seventh),
  ];
};

export const copyState = (state: GameState): GameState => ({
  stock: copyStack(state.stock),
  waste: copyStack(state.waste),
  wasteFan: state.wasteFan,
  foundations: copyFoundations(state.foundations),
  tableau: copyTableau(state.tableau),
});

// States are small (52 cards), so a serialized comparison is cheap and exact.
export const areStatesEqual = (left: GameState, right: GameState): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

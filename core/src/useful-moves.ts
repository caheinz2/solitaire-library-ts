// Which moves make progress, and whether any progress is left at all.
//
// Progress is turning a face-down card over or playing a card from the stock
// or waste; every other move is a shuffle (see arrangement.ts). A search
// through the arrangements that shuffling can reach answers exactly whether
// any progress is left. It stops at progress and never looks at what a
// face-down card is, so unlike the solver's, its answers give nothing away.

import { arrangementOf, Options, surroundingsOf, twinOf } from "./arrangement.js";
import type { Arrangement, Step } from "./arrangement.js";
import { cardId } from "./solver.js";
import type { Card } from "./types/cards.js";
import type { Move } from "./types/moves.js";
import type { FoundationIndex, GameState, TableauIndex } from "./types/state.js";
import { areFoundationsComplete } from "./utils/foundation-ops.js";
import { peekTopCard } from "./utils/stack-ops.js";
import { isStockAndWasteEmpty } from "./utils/state-ops.js";

// With every card face up and the stock and waste empty there is nothing left
// to uncover, and the cards can always go up one after another.
const isCertainWin = (state: GameState): boolean =>
  isStockAndWasteEmpty(state) && state.tableau.every((pile) => pile.every((card) => card.faceUp));

const optionsIn = (state: GameState): ((arrangement: Arrangement) => Options) => {
  const around = surroundingsOf(state);
  return (arrangement) => new Options(arrangement, around, state.tableau.length);
};

// Whether any chain of shuffles, however long, leads to progress.
const canProgress = (start: Options, optionsOf: (arrangement: Arrangement) => Options): boolean => {
  // Most positions offer progress at once.
  if (start.progress().length > 0) return true;
  const seen = new Set([start.swapKey()]);
  // Breadth first: progress is hardly ever more than a few shuffles away. The
  // list grows while the loop runs through it.
  const reached = [start];
  for (const options of reached) {
    for (const step of options.shuffles()) {
      const next = optionsOf(options.after(step));
      const key = next.swapKey();
      if (seen.has(key)) continue;
      if (next.progress().length > 0) return true;
      seen.add(key);
      reached.push(next);
    }
  }
  return false;
};

// Stuck: no chain of moves, however long, turns a card over, plays a card
// from the stock or waste, or wins.
export const isStuck = (state: GameState): boolean => {
  if (isCertainWin(state)) return false;
  const optionsOf = optionsIn(state);
  return !canProgress(optionsOf(arrangementOf(state)), optionsOf);
};

// The steps possible at `start` that begin a shortest way to the nearest
// progress; if some can be made at once, those that make it. Empty when there
// is none to be had.
//
// Steps that need a swap first are left out if any other will do, so each step
// brings the nearest progress closer: either it is fewer steps away, or it no
// longer takes a swap to get going. That is what keeps anyone who follows them
// from going round in circles. Ways to progress further off are left out for
// the same reason: the way to one can be the way back from another.
const stepsTowardProgress = (
  start: Options,
  optionsOf: (arrangement: Arrangement) => Options,
): Step[] => {
  const withoutNeedlessSwaps = (steps: ReadonlyArray<Step>): Step[] => {
    const direct = steps.filter((step) => !step.swap);
    return direct.length > 0 ? direct : [...steps];
  };
  const atOnce = start.progress();
  if (atOnce.length > 0) return withoutNeedlessSwaps(atOnce);

  // Breadth first, a whole layer at a time, so that every shortest way counts.
  // `firsts` are the steps from `start` that begin one to an arrangement.
  type Node = { options: Options; firsts: Set<Step> };
  const seen = new Set([start.swapKey()]);
  let layer = new Map<string, Node>();
  const reach = (arrangement: Arrangement, firsts: Iterable<Step>, into: typeof layer): void => {
    const options = optionsOf(arrangement);
    const key = options.swapKey();
    if (seen.has(key)) return;
    const node = into.get(key) ?? { options, firsts: new Set() };
    for (const first of firsts) node.firsts.add(first);
    into.set(key, node);
  };
  for (const step of start.shuffles()) reach(start.after(step), [step], layer);
  while (layer.size > 0) {
    const nodes = [...layer.values()];
    const there = nodes.filter(({ options }) => options.progress().length > 0);
    if (there.length > 0) {
      return withoutNeedlessSwaps([...new Set(there.flatMap(({ firsts }) => [...firsts]))]);
    }
    for (const key of layer.keys()) seen.add(key);
    layer = new Map();
    for (const { options, firsts } of nodes) {
      for (const step of options.shuffles()) reach(options.after(step), firsts, layer);
    }
  }
  return [];
};

// The first move of a step: a draw if its card isn't on top of the waste yet,
// or the swap it needs.
const firstMove = (state: GameState, { card, to, swap }: Step): Move => {
  const indexIn = (pile: ReadonlyArray<Card>, wanted: number): number =>
    pile.findIndex((other) => other.faceUp && cardId(other) === wanted);
  const pileOf = (wanted: number): TableauIndex =>
    state.tableau.findIndex((pile) => indexIn(pile, wanted) >= 0) as TableauIndex;
  const pileAt = (target: number | "empty"): TableauIndex =>
    target === "empty"
      ? (state.tableau.findIndex((pile) => pile.length === 0) as TableauIndex)
      : pileOf(target);
  const foundationFor = ({ suit }: Card): FoundationIndex => {
    const own = state.foundations.findIndex((foundation) => foundation.suit === suit);
    const empty = state.foundations.findIndex((foundation) => foundation.cards.length === 0);
    return (own >= 0 ? own : empty) as FoundationIndex;
  };

  const from = pileOf(card);
  if (from >= 0) {
    const pile = state.tableau[from];
    const index = indexIn(pile, card);
    if (swap) {
      return {
        kind: "tableauToTableau",
        from,
        to: pileOf(twinOf(card)),
        count: pile.length - index - 1,
      };
    }
    return to === "foundation"
      ? {
          kind: "tableauToFoundation",
          tableauIndex: from,
          foundationIndex: foundationFor(pile[index]!),
        }
      : { kind: "tableauToTableau", from, to: pileAt(to), count: pile.length - index };
  }

  const home = state.foundations.findIndex((foundation) => indexIn(foundation.cards, card) >= 0);
  if (home >= 0 && to !== "foundation") {
    return {
      kind: "foundationToTableau",
      foundationIndex: home as FoundationIndex,
      tableauIndex: pileAt(to),
    };
  }

  const wasteTop = peekTopCard(state.waste);
  if (!wasteTop || cardId(wasteTop) !== card) return { kind: "draw" };
  return to === "foundation"
    ? { kind: "wasteToFoundation", foundationIndex: foundationFor(wasteTop) }
    : { kind: "wasteToTableau", tableauIndex: pileAt(to) };
};

// Best first.
const tierOf = (move: Move, state: GameState): number => {
  switch (move.kind) {
    case "wasteToFoundation":
    case "tableauToFoundation":
      return 0;
    case "tableauToTableau": {
      const pile = state.tableau[move.from];
      return pile[pile.length - move.count - 1]?.faceUp === false ? 1 : 2;
    }
    case "wasteToTableau":
    case "foundationToTableau":
      return 2;
    case "draw":
      return 3;
  }
};

// Moves worth making, best first: moves to a foundation, then tableau moves
// that turn a card over, then building moves, then drawing. Empty when the
// game is won, and otherwise exactly when it is stuck.
//
// These are the moves toward the nearest progress, plus sending up any card
// that leaves progress possible. The list judges this position alone, with no
// memory of earlier moves: a card just pulled down from a foundation is listed
// going straight back up. Callers that act on the first move repeatedly should
// remember what they pulled down (the web app does).
export const usefulMoves = (state: GameState): Move[] => {
  if (areFoundationsComplete(state.foundations)) return [];
  const optionsOf = optionsIn(state);
  const start = optionsOf(arrangementOf(state));
  // A certain win has no progress left to look for, only cards to send up.
  const certainWin = isCertainWin(state);
  const steps = certainWin ? [] : stepsTowardProgress(start, optionsOf);
  if (steps.length === 0 && !certainWin) return [];
  for (const step of start.shuffles()) {
    if (step.to !== "foundation" || step.swap) continue;
    // A card that had a pile to itself may have nowhere to come back to, so
    // sending it up can be what ends the game.
    if (certainWin || canProgress(optionsOf(start.after(step)), optionsOf)) steps.push(step);
  }

  // Different steps can begin with the same move (drawing, above all), and
  // the same step can be in the set twice.
  const moves = new Map<string, Move>();
  for (const step of steps) {
    const move = firstMove(state, step);
    moves.set(JSON.stringify(move), move);
  }
  // Array.prototype.sort is stable, so each tier keeps its order.
  return [...moves.values()].sort((a, b) => tierOf(a, state) - tierOf(b, state));
};

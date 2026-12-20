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

// How many arrangements to look through for more useful moves once there is at
// least one. Without any, the search goes on until it finds one or has seen
// everything, so an empty list always means the game is stuck.
const ENOUGH_ARRANGEMENTS = 200;

// The steps possible at `start` that begin a shortest way to some progress,
// including those that make it at once. Each brings that progress closer, so a
// shuffle that only leads back around is never among them. Progress that is
// far off may be left out when there is something nearer.
//
// Steps that turn over the same card, or play the same stock or waste card,
// make the same progress, so progress is told apart by the card that moves.
const stepsTowardProgress = (
  start: Options,
  optionsOf: (arrangement: Arrangement) => Options,
): Set<Step> => {
  type Node = { options: Options; firsts: Set<Step> };
  const useful = new Set(start.progress());
  const made = new Set([...useful].map((step) => step.card));
  const seen = new Set([start.swapKey()]);

  // Breadth first, a whole layer at a time, so that every shortest way to an
  // arrangement or to some progress counts.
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
  while (layer.size > 0 && (useful.size === 0 || seen.size < ENOUGH_ARRANGEMENTS)) {
    for (const key of layer.keys()) seen.add(key);
    const madeHere = new Set<number>();
    const nextLayer: typeof layer = new Map<string, Node>();
    for (const { options, firsts } of layer.values()) {
      for (const { card } of options.progress()) {
        if (made.has(card)) continue;
        madeHere.add(card);
        for (const first of firsts) useful.add(first);
      }
      for (const step of options.shuffles()) reach(options.after(step), firsts, nextLayer);
    }
    for (const card of madeHere) made.add(card);
    layer = nextLayer;
  }
  return useful;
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
// Sending a card up is listed as long as there is still progress to be made
// afterwards. Any other shuffle has to begin a shortest way to some progress. The list judges
// this position alone, with no memory of earlier moves: a card just pulled
// down from a foundation is listed going straight back up. Callers that act on
// the first move repeatedly should remember what they pulled down (the web app
// does).
export const usefulMoves = (state: GameState): Move[] => {
  if (areFoundationsComplete(state.foundations)) return [];
  const optionsOf = optionsIn(state);
  const start = optionsOf(arrangementOf(state));
  const steps = stepsTowardProgress(start, optionsOf);
  const certainWin = isCertainWin(state);
  if (steps.size === 0 && !certainWin) return [];
  for (const step of start.shuffles()) {
    if (step.to !== "foundation" || step.swap) continue;
    // A card that had a pile to itself may have nowhere to come back to, so
    // sending it up can be what ends the game.
    if (certainWin || canProgress(optionsOf(start.after(step)), optionsOf)) steps.add(step);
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

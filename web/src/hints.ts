import type { Card, Game, Move } from "@caheinz2/solitaire-core";
import { cardId } from "./layout";
import type { BoardView } from "./layout";
import { isSafeToAutoPlay } from "./moves";

// What a hint points at: the cards to pick up and where they go.
export type HintTarget =
  | Readonly<{ kind: "waste" }>
  | Readonly<{ kind: "foundation"; foundationIndex: number }>
  | Readonly<{ kind: "tableau"; tableauIndex: number }>;

export type HintHighlight = Readonly<{
  // Ids of the cards that move. Empty for a draw that recycles the waste:
  // the empty stock slot is what to tap then.
  sourceIds: ReadonlyArray<string>;
  fromStock: boolean;
  target: HintTarget;
}>;

// The card a foundation move sends up, or undefined for any other move.
const cardGoingUp = (move: Move, board: BoardView): Card | undefined => {
  if (move.kind === "wasteToFoundation") return board.waste.at(-1);
  if (move.kind === "tableauToFoundation") return board.tableau[move.tableauIndex].at(-1);
  return undefined;
};

// The core's useful moves, minus sending a held-back card straight back to
// the foundation it was just pulled from (auto-play leaves those alone on
// purpose). If that leaves nothing, the full list stands.
// The core ranks every foundation move first. A card auto-play left down is
// unsafe (see isSafeToAutoPlay), so sending it up can throw away a base the
// player still needs: those moves come after every other move that makes
// progress, though still ahead of drawing.
export const hintMoves = (
  moves: ReadonlyArray<Move>,
  board: BoardView,
  heldBack: ReadonlySet<string>,
): ReadonlyArray<Move> => {
  const kept = moves.filter((move) => {
    if (move.kind !== "tableauToFoundation") return true;
    const top = board.tableau[move.tableauIndex].at(-1);
    return !top || !heldBack.has(cardId(top));
  });
  const list = kept.length > 0 ? kept : moves;
  const isUnsafeUp = (move: Move): boolean => {
    const card = cardGoingUp(move, board);
    return !!card && !isSafeToAutoPlay(card, board.foundations);
  };
  return [
    ...list.filter((move) => move.kind !== "draw" && !isUnsafeUp(move)),
    ...list.filter(isUnsafeUp),
    ...list.filter((move) => move.kind === "draw"),
  ];
};

export const hintHighlight = (move: Move, board: BoardView): HintHighlight => {
  const ids = (cards: BoardView["waste"]): string[] => cards.map(cardId);
  switch (move.kind) {
    case "draw":
      return {
        sourceIds: ids(board.stock.slice(-1)),
        fromStock: true,
        target: { kind: "waste" },
      };
    case "wasteToTableau":
    case "wasteToFoundation":
      return {
        sourceIds: ids(board.waste.slice(-1)),
        fromStock: false,
        target:
          move.kind === "wasteToTableau"
            ? { kind: "tableau", tableauIndex: move.tableauIndex }
            : { kind: "foundation", foundationIndex: move.foundationIndex },
      };
    case "tableauToTableau":
      return {
        sourceIds: ids(board.tableau[move.from].slice(-move.count)),
        fromStock: false,
        target: { kind: "tableau", tableauIndex: move.to },
      };
    case "tableauToFoundation":
      return {
        sourceIds: ids(board.tableau[move.tableauIndex].slice(-1)),
        fromStock: false,
        target: { kind: "foundation", foundationIndex: move.foundationIndex },
      };
    case "foundationToTableau":
      return {
        sourceIds: ids(board.foundations[move.foundationIndex].cards.slice(-1)),
        fromStock: false,
        target: { kind: "tableau", tableauIndex: move.tableauIndex },
      };
  }
};

// Each press shows the next hint, wrapping around; null starts the cycle.
export const nextHintIndex = (current: number | null, count: number): number =>
  current === null || count === 0 ? 0 : (current + 1) % count;

// Applies a core move through the matching Game method.
export const playMove = (
  game: Pick<
    Game,
    | "draw"
    | "moveWasteToTableau"
    | "moveWasteToFoundation"
    | "moveTableauToTableau"
    | "moveTableauToFoundation"
    | "moveFoundationToTableau"
  >,
  move: Move,
): boolean => {
  switch (move.kind) {
    case "draw":
      return game.draw();
    case "wasteToTableau":
      return game.moveWasteToTableau(move.tableauIndex);
    case "wasteToFoundation":
      return game.moveWasteToFoundation(move.foundationIndex);
    case "tableauToTableau":
      return game.moveTableauToTableau(move.from, move.to, move.count);
    case "tableauToFoundation":
      return game.moveTableauToFoundation(move.tableauIndex, move.foundationIndex);
    case "foundationToTableau":
      return game.moveFoundationToTableau(move.foundationIndex, move.tableauIndex);
  }
};

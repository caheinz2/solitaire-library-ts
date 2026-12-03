import type { FoundationIndex } from "@caheinz2/solitaire-core";
import type {
  AppState,
  BoardCursor,
  BoardView,
  Command,
  GameCommands,
  Selection,
} from "./types/index.js";

const FOUNDATION_INDICES: ReadonlyArray<FoundationIndex> = [0, 1, 2, 3];

const topCardExists = <T>(cards: ReadonlyArray<T>): boolean => cards.length > 0;

const getSelection = (
  cursor: BoardCursor,
  board: BoardView,
): Selection | null => {
  if (cursor.kind === "waste") {
    return topCardExists(board.waste) ? { kind: "waste" } : null;
  }

  if (cursor.kind === "foundation") {
    const foundation = board.foundations[cursor.foundationIndex];

    return foundation && topCardExists(foundation.cards)
      ? { kind: "foundation", foundationIndex: cursor.foundationIndex }
      : null;
  }

  if (cursor.kind === "tableau" && cursor.cardIndex !== null) {
    const pile = board.tableau[cursor.tableauIndex];
    const card = pile?.[cursor.cardIndex];

    if (!pile || !card?.faceUp) {
      return null;
    }

    return {
      kind: "tableau",
      tableauIndex: cursor.tableauIndex,
      count: pile.length - cursor.cardIndex,
    };
  }

  return null;
};

const describeResult = (moved: boolean, success: string): string =>
  moved ? success : "Can't move there.";

const moveSelectionToTarget = (
  selection: Selection,
  cursor: BoardCursor,
  game: GameCommands,
): string => {
  if (cursor.kind === "tableau") {
    if (selection.kind === "waste") {
      return describeResult(
        game.moveWasteToTableau(cursor.tableauIndex),
        "Moved waste to tableau.",
      );
    }

    if (selection.kind === "foundation") {
      return describeResult(
        game.moveFoundationToTableau(
          selection.foundationIndex,
          cursor.tableauIndex,
        ),
        "Moved foundation to tableau.",
      );
    }

    if (selection.tableauIndex === cursor.tableauIndex) {
      return "Selection cleared.";
    }

    return describeResult(
      game.moveTableauToTableau(
        selection.tableauIndex,
        cursor.tableauIndex,
        selection.count,
      ),
      "Moved tableau cards.",
    );
  }

  if (cursor.kind === "foundation") {
    if (selection.kind === "waste") {
      return describeResult(
        game.moveWasteToFoundation(cursor.foundationIndex),
        "Moved waste to foundation.",
      );
    }

    if (selection.kind === "tableau") {
      if (selection.count !== 1) {
        return "Only one card at a time can go to a foundation.";
      }

      return describeResult(
        game.moveTableauToFoundation(
          selection.tableauIndex,
          cursor.foundationIndex,
        ),
        "Moved tableau to foundation.",
      );
    }
  }

  return "Select a valid target.";
};

// Sends a single card to whichever foundation accepts it.
const sendToFoundation = (
  source: Selection | null,
  game: GameCommands,
): string => {
  if (!source || source.kind === "foundation") {
    return "Nothing to send to a foundation.";
  }

  if (source.kind === "tableau" && source.count !== 1) {
    return "Only one card at a time can go to a foundation.";
  }

  const moved = FOUNDATION_INDICES.some((foundationIndex) =>
    source.kind === "waste"
      ? game.moveWasteToFoundation(foundationIndex)
      : game.moveTableauToFoundation(source.tableauIndex, foundationIndex),
  );

  return moved ? "Moved to foundation." : "No foundation accepts that card.";
};

// The card under the cursor, with tableau cursors pinned to the top card.
const topCardSelection = (
  cursor: BoardCursor,
  board: BoardView,
): Selection | null => {
  if (cursor.kind === "tableau") {
    const pile = board.tableau[cursor.tableauIndex];

    return pile && pile.length > 0
      ? getSelection({ ...cursor, cardIndex: pile.length - 1 }, board)
      : null;
  }

  return getSelection(cursor, board);
};

const handleEnter = (
  state: AppState,
  board: BoardView,
  game: GameCommands,
): AppState => {
  if (state.cursor.kind === "stock" && !state.selection) {
    return handleDraw(state, game);
  }

  if (!state.selection) {
    const selection = getSelection(state.cursor, board);

    return selection
      ? { ...state, selection, status: `Selected ${selection.kind}.` }
      : { ...state, status: "Nothing selectable here." };
  }

  const status = moveSelectionToTarget(state.selection, state.cursor, game);

  return { ...state, selection: null, status };
};

const handleDraw = (state: AppState, game: GameCommands): AppState => ({
  ...state,
  selection: null,
  status: game.draw() ? "Drew from stock." : "Stock and waste are empty.",
});

const handleUndo = (state: AppState, game: GameCommands): AppState => ({
  ...state,
  selection: null,
  status: game.undo() ? "Undid last move." : "Nothing to undo.",
});

const handleFoundation = (
  state: AppState,
  board: BoardView,
  game: GameCommands,
): AppState => ({
  ...state,
  selection: null,
  status: sendToFoundation(
    state.selection ?? topCardSelection(state.cursor, board),
    game,
  ),
});

export const handleCommand = (
  command: Command,
  state: AppState,
  board: BoardView,
  game: GameCommands,
): AppState => {
  switch (command) {
    case "escape":
      return { ...state, selection: null, status: "Selection cleared." };
    case "draw":
      return handleDraw(state, game);
    case "undo":
      return handleUndo(state, game);
    case "foundation":
      return handleFoundation(state, board, game);
    case "enter":
      return handleEnter(state, board, game);
  }
};

import { jest } from "@jest/globals";
import { handleCommand } from "../src/commands.js";
import type {
  AppState,
  BoardView,
  GameCommands,
} from "../src/types/index.js";

const board: BoardView = {
  stockCount: 24,
  waste: [{ rank: "A", suit: "clubs", faceUp: true }],
  foundations: [
    { suit: "hearts", cards: [{ rank: "A", suit: "hearts", faceUp: true }] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
  ],
  tableau: [
    [{ rank: "K", suit: "spades", faceUp: true }],
    [
      { rank: "4", suit: "spades", faceUp: false },
      { rank: "5", suit: "hearts", faceUp: true },
      { rank: "6", suit: "clubs", faceUp: true },
    ],
    [],
    [],
    [],
    [],
    [],
  ],
};

const createGame = (): jest.Mocked<GameCommands> => ({
  draw: jest.fn(() => true),
  undo: jest.fn(() => true),
  moveWasteToTableau: jest.fn(() => true),
  moveWasteToFoundation: jest.fn(() => true),
  moveTableauToTableau: jest.fn(() => true),
  moveTableauToFoundation: jest.fn(() => true),
  moveFoundationToTableau: jest.fn(() => true),
});

describe("handleCommand", () => {
  it("draws when pressing enter on stock", () => {
    const game = createGame();
    const state: AppState = {
      cursor: { kind: "stock" },
      selection: null,
      status: "",
    };

    const nextState = handleCommand("enter", state, board, game);

    expect(game.draw).toHaveBeenCalledTimes(1);
    expect(nextState.selection).toBeNull();
    expect(nextState.status).toBe("Drew from stock.");
  });

  it("moves waste to tableau after selecting waste and targeting tableau", () => {
    const game = createGame();
    const selected = handleCommand(
      "enter",
      { cursor: { kind: "waste" }, selection: null, status: "" },
      board,
      game,
    );

    const nextState = handleCommand(
      "enter",
      {
        ...selected,
        cursor: { kind: "tableau", tableauIndex: 0, cardIndex: 0 },
      },
      board,
      game,
    );

    expect(game.moveWasteToTableau).toHaveBeenCalledWith(0);
    expect(nextState.selection).toBeNull();
  });

  it("moves tableau runs using the selected card as the run start", () => {
    const game = createGame();
    const selected = handleCommand(
      "enter",
      {
        cursor: { kind: "tableau", tableauIndex: 1, cardIndex: 1 },
        selection: null,
        status: "",
      },
      board,
      game,
    );

    handleCommand(
      "enter",
      {
        ...selected,
        cursor: { kind: "tableau", tableauIndex: 0, cardIndex: 0 },
      },
      board,
      game,
    );

    expect(game.moveTableauToTableau).toHaveBeenCalledWith(1, 0, 2);
  });

  it("moves single tableau cards to foundations", () => {
    const game = createGame();
    const selected = handleCommand(
      "enter",
      {
        cursor: { kind: "tableau", tableauIndex: 1, cardIndex: 2 },
        selection: null,
        status: "",
      },
      board,
      game,
    );

    handleCommand(
      "enter",
      {
        ...selected,
        cursor: { kind: "foundation", foundationIndex: 0 },
      },
      board,
      game,
    );

    expect(game.moveTableauToFoundation).toHaveBeenCalledWith(1, 0);
  });

  it("clears selection with escape", () => {
    const game = createGame();
    const state: AppState = {
      cursor: { kind: "waste" },
      selection: { kind: "waste" },
      status: "Selected waste.",
    };

    const nextState = handleCommand("escape", state, board, game);

    expect(nextState.selection).toBeNull();
    expect(nextState.status).toBe("Selection cleared.");
  });

  it("reports illegal moves", () => {
    const game = createGame();
    game.moveWasteToTableau.mockReturnValue(false);

    const nextState = handleCommand(
      "enter",
      {
        cursor: { kind: "tableau", tableauIndex: 1, cardIndex: 2 },
        selection: { kind: "waste" },
        status: "",
      },
      board,
      game,
    );

    expect(nextState.status).toBe("Can't move there.");
    expect(nextState.selection).toBeNull();
  });

  it("undoes and clears the selection", () => {
    const game = createGame();

    const nextState = handleCommand(
      "undo",
      { cursor: { kind: "stock" }, selection: { kind: "waste" }, status: "" },
      board,
      game,
    );

    expect(game.undo).toHaveBeenCalledTimes(1);
    expect(nextState.selection).toBeNull();
    expect(nextState.status).toBe("Undid last move.");
  });

  it("sends the waste card to the first foundation that accepts it", () => {
    const game = createGame();
    game.moveWasteToFoundation
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    const nextState = handleCommand(
      "foundation",
      { cursor: { kind: "waste" }, selection: null, status: "" },
      board,
      game,
    );

    expect(game.moveWasteToFoundation).toHaveBeenNthCalledWith(1, 0);
    expect(game.moveWasteToFoundation).toHaveBeenNthCalledWith(2, 1);
    expect(nextState.status).toBe("Moved to foundation.");
  });

  it("sends the top card of the tableau pile under the cursor", () => {
    const game = createGame();

    handleCommand(
      "foundation",
      {
        cursor: { kind: "tableau", tableauIndex: 1, cardIndex: 1 },
        selection: null,
        status: "",
      },
      board,
      game,
    );

    expect(game.moveTableauToFoundation).toHaveBeenCalledWith(1, 0);
  });

  it("refuses to send a multi-card selection to a foundation", () => {
    const game = createGame();

    const nextState = handleCommand(
      "foundation",
      {
        cursor: { kind: "stock" },
        selection: { kind: "tableau", tableauIndex: 1, count: 2 },
        status: "",
      },
      board,
      game,
    );

    expect(game.moveTableauToFoundation).not.toHaveBeenCalled();
    expect(nextState.status).toBe(
      "Only one card at a time can go to a foundation.",
    );
  });
});

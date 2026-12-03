import { jest } from "@jest/globals";
import { SolitaireCliApp } from "../src/app.js";
import type {
  GameCommands,
  PlayableGame,
  RenderSink,
} from "../src/types/index.js";

const createGame = (): jest.Mocked<GameCommands> & PlayableGame => ({
  draw: jest.fn(() => true),
  undo: jest.fn(() => true),
  moveWasteToTableau: jest.fn(() => true),
  moveWasteToFoundation: jest.fn(() => true),
  moveTableauToTableau: jest.fn(() => true),
  moveTableauToFoundation: jest.fn(() => true),
  moveFoundationToTableau: jest.fn(() => true),
  isWon: false,
  canUndo: false,
  wasteFan: 0,
  stock: [{ rank: "A", suit: "clubs", faceUp: false }],
  waste: [],
  foundations: [
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
  ],
  tableau: [[], [], [], [], [], [], []],
});

const createSink = (): jest.Mocked<RenderSink> => ({
  render: jest.fn(),
  exit: jest.fn(),
});

describe("SolitaireCliApp", () => {
  it("renders the initial board", () => {
    const sink = createSink();

    new SolitaireCliApp(createGame(), sink).start();

    expect(sink.render).toHaveBeenCalledWith(expect.stringContaining("Stock:"));
  });

  it("handles arrow keys and enter without a real TTY", () => {
    const game = createGame();
    const sink = createSink();
    const app = new SolitaireCliApp(game, sink);

    app.handleKey("right");
    app.handleKey("left");
    app.handleKey("return");

    expect(game.draw).toHaveBeenCalledTimes(1);
    expect(sink.render).toHaveBeenCalled();
  });

  it("exits on q", () => {
    const sink = createSink();
    const app = new SolitaireCliApp(createGame(), sink);

    app.handleKey("q");

    expect(sink.exit).toHaveBeenCalledTimes(1);
  });

  it("undoes on u", () => {
    const game = createGame();
    const sink = createSink();
    const app = new SolitaireCliApp(game, sink);

    app.handleKey("u");

    expect(game.undo).toHaveBeenCalledTimes(1);
    expect(sink.render).toHaveBeenLastCalledWith(
      expect.stringContaining("Undid last move."),
    );
  });

  it("draws on space", () => {
    const game = createGame();
    const app = new SolitaireCliApp(game, createSink());

    app.handleKey("space");

    expect(game.draw).toHaveBeenCalledTimes(1);
  });

  it("deals a new game on n when a factory is provided", () => {
    const first = createGame();
    const second = createGame();
    const app = new SolitaireCliApp(first, createSink(), {
      newGame: () => second,
    });

    app.handleKey("n");
    app.handleKey("space");

    expect(first.draw).not.toHaveBeenCalled();
    expect(second.draw).toHaveBeenCalledTimes(1);
  });
});

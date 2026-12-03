import { renderBoard } from "../src/render-board.js";
import type { BoardView } from "../src/types/index.js";

describe("renderBoard", () => {
  it("renders stock, top waste, foundation tops, and tableau columns", () => {
    const board: BoardView = {
      stockCount: 24,
      waste: [{ rank: "7", suit: "hearts", faceUp: true }],
      foundations: [
        { suit: "clubs", cards: [{ rank: "A", suit: "clubs", faceUp: true }] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
      ],
      tableau: [
        [{ rank: "K", suit: "hearts", faceUp: true }],
        [
          { rank: "4", suit: "spades", faceUp: false },
          { rank: "6", suit: "clubs", faceUp: true },
        ],
        [{ rank: "5", suit: "diamonds", faceUp: true }],
        [],
        [],
        [],
        [],
      ],
    };

    const output = renderBoard(board);

    expect(output).toContain("Stock: [##] 24");
    expect(output).toContain("Waste: 7H (1)");
    expect(output).toContain("Foundations: AC [ ] [ ] [ ]");
    expect(output).toContain("T1");
    expect(output).toContain("T7");
    expect(output).toContain("KH");
    expect(output).toContain("##        5D");
    expect(output).toContain("          6C");
  });

  it("renders empty stock and waste placeholders", () => {
    const board: BoardView = {
      stockCount: 0,
      waste: [],
      foundations: [
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
      ],
      tableau: [[], [], [], [], [], [], []],
    };

    const output = renderBoard(board);

    expect(output).toContain("Stock: [ ] 0");
    expect(output).toContain("Waste: [ ] (0)");
  });

  it("marks the cursor and selected source", () => {
    const board: BoardView = {
      stockCount: 24,
      waste: [{ rank: "7", suit: "hearts", faceUp: true }],
      foundations: [
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
      ],
      tableau: [
        [{ rank: "K", suit: "hearts", faceUp: true }],
        [],
        [],
        [],
        [],
        [],
        [],
      ],
    };

    const output = renderBoard(board, {
      cursor: { kind: "tableau", tableauIndex: 0, cardIndex: 0 },
      selection: { kind: "waste" },
    });

    expect(output).toContain("Waste: {7H} (1)");
    expect(output).toContain(">KH<");
  });

  it("fans the latest draw with the top card marked", () => {
    const board: BoardView = {
      stockCount: 0,
      waste: [
        { rank: "2", suit: "clubs", faceUp: true },
        { rank: "3", suit: "clubs", faceUp: true },
        { rank: "4", suit: "clubs", faceUp: true },
        { rank: "5", suit: "clubs", faceUp: true },
      ],
      foundations: [
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
      ],
      tableau: [[], [], [], [], [], [], []],
    };

    expect(renderBoard(board, { cursor: { kind: "waste" } })).toContain(
      "Waste: 3C 4C >5C< (4)",
    );
  });

  it("shows a placeholder for an empty tableau pile under the cursor", () => {
    const board: BoardView = {
      stockCount: 0,
      waste: [],
      foundations: [
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
      ],
      tableau: [[], [], [], [], [], [], []],
    };

    const output = renderBoard(board, {
      cursor: { kind: "tableau", tableauIndex: 2, cardIndex: null },
    });

    expect(output).toContain("[ ]       [ ]       >[ ]<");
  });

  it("colors red suits and keeps columns aligned when color is on", () => {
    const board: BoardView = {
      stockCount: 0,
      waste: [],
      foundations: [
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
      ],
      tableau: [
        [{ rank: "7", suit: "hearts", faceUp: true }],
        [{ rank: "8", suit: "spades", faceUp: true }],
        [],
        [],
        [],
        [],
        [],
      ],
    };

    const output = renderBoard(board, { color: true });

    expect(output).toContain("\x1b[31m7H\x1b[0m        8S");
  });

  it("fans only what is left of the latest draw", () => {
    const board: BoardView = {
      stockCount: 0,
      waste: [
        { rank: "2", suit: "clubs", faceUp: true },
        { rank: "3", suit: "clubs", faceUp: true },
        { rank: "4", suit: "clubs", faceUp: true },
      ],
      wasteFan: 1,
      foundations: [
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
        { suit: null, cards: [] },
      ],
      tableau: [[], [], [], [], [], [], []],
    };

    expect(renderBoard(board)).toContain("Waste: 4C (3)");
  });
});

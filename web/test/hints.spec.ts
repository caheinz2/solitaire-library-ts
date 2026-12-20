import { Game } from "@caheinz2/solitaire-core";
import type { Card, Move } from "@caheinz2/solitaire-core";
import { hintHighlight, hintMoves, nextHintIndex, playMove } from "../src/hints";
import { cardId } from "../src/layout";
import type { BoardView } from "../src/layout";
import { autoFoundationStep } from "../src/moves";
import { mulberry32 } from "../src/rng";

const card = (rank: Card["rank"], suit: Card["suit"], faceUp = true): Card => ({
  rank,
  suit,
  faceUp,
});

const board: BoardView = {
  stock: [card("2", "clubs", false), card("3", "clubs", false)],
  waste: [card("Q", "hearts"), card("4", "spades")],
  foundations: [
    { suit: "hearts", cards: [card("A", "hearts"), card("2", "hearts")] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
  ],
  tableau: [
    [card("9", "clubs", false), card("8", "hearts"), card("7", "spades")],
    [card("3", "hearts")],
    [],
    [],
    [],
    [],
    [],
  ],
};

describe("hintMoves", () => {
  const upFromTableau: Move = { kind: "tableauToFoundation", tableauIndex: 1, foundationIndex: 0 };
  const draw: Move = { kind: "draw" };

  it("drops sending a held-back card straight back to the foundation", () => {
    expect(hintMoves([upFromTableau, draw], board, new Set(["3-hearts"]))).toEqual([draw]);
  });

  it("keeps foundation moves for other cards", () => {
    expect(hintMoves([upFromTableau, draw], board, new Set(["7-spades"]))).toEqual([
      upFromTableau,
      draw,
    ]);
  });

  it("keeps the full list rather than offering nothing", () => {
    expect(hintMoves([upFromTableau], board, new Set(["3-hearts"]))).toEqual([upFromTableau]);
  });

  // Issue #55: 3♥ is not safe to send up while both black 2s are out, so a
  // hint offers anything else that makes progress first, but still beats
  // drawing.
  it("puts sending an unsafe card up after other progress, ahead of drawing", () => {
    const build: Move = { kind: "tableauToTableau", from: 0, to: 2, count: 2 };
    expect(hintMoves([upFromTableau, build, draw], board, new Set())).toEqual([
      build,
      upFromTableau,
      draw,
    ]);
  });

  it("keeps a safe card's foundation move first", () => {
    const safeBoard: BoardView = {
      ...board,
      foundations: [
        board.foundations[0],
        { suit: "clubs", cards: [card("A", "clubs"), card("2", "clubs")] },
        { suit: "spades", cards: [card("A", "spades"), card("2", "spades")] },
        { suit: null, cards: [] },
      ],
    };
    const build: Move = { kind: "tableauToTableau", from: 0, to: 2, count: 2 };
    expect(hintMoves([upFromTableau, build, draw], safeBoard, new Set())).toEqual([
      upFromTableau,
      build,
      draw,
    ]);
  });
});

describe("hintHighlight", () => {
  it("points a tableau run at its target pile", () => {
    expect(hintHighlight({ kind: "tableauToTableau", from: 0, to: 2, count: 2 }, board)).toEqual({
      sourceIds: ["8-hearts", "7-spades"],
      fromStock: false,
      target: { kind: "tableau", tableauIndex: 2 },
    });
  });

  it("points the top waste card at a foundation", () => {
    expect(hintHighlight({ kind: "wasteToFoundation", foundationIndex: 1 }, board)).toEqual({
      sourceIds: ["4-spades"],
      fromStock: false,
      target: { kind: "foundation", foundationIndex: 1 },
    });
  });

  it("lights the top of the deck for a draw", () => {
    expect(hintHighlight({ kind: "draw" }, board)).toEqual({
      sourceIds: ["3-clubs"],
      fromStock: true,
      target: { kind: "waste" },
    });
  });

  it("lights the empty stock slot when the draw recycles the waste", () => {
    expect(hintHighlight({ kind: "draw" }, { ...board, stock: [] }).sourceIds).toEqual([]);
  });

  it("points a foundation card down at a tableau pile", () => {
    expect(
      hintHighlight({ kind: "foundationToTableau", foundationIndex: 0, tableauIndex: 1 }, board)
        .sourceIds,
    ).toEqual(["2-hearts"]);
  });
});

describe("nextHintIndex", () => {
  it("starts at the first hint and wraps around", () => {
    expect(nextHintIndex(null, 3)).toBe(0);
    expect(nextHintIndex(0, 3)).toBe(1);
    expect(nextHintIndex(2, 3)).toBe(0);
  });
});

describe("playMove", () => {
  it("plays each useful move through the game", () => {
    const game = Game.create({ rng: () => 0.42 });
    for (let step = 0; step < 40; step += 1) {
      const [move] = game.usefulMoves();
      if (!move) break;
      expect(playMove(game, move)).toBe(true);
    }
  });
});

// Issue #74: hints used to send the same cards back and forth for ever.
describe("following the first hint", () => {
  const boardOf = ({ stock, waste, foundations, tableau }: Game): BoardView => ({
    stock,
    waste,
    foundations,
    tableau,
  });

  // Plays first hints until there are none, sending safe cards up after each
  // one like the app does (or not, as after an undo). False if a position
  // comes back.
  const getsSomewhere = (game: Game, autoPlay: boolean): boolean => {
    const heldBack = new Set<string>();
    const seen = new Set<string>();
    for (;;) {
      const view = boardOf(game);
      const [move] = hintMoves(game.usefulMoves(), view, heldBack);
      if (!move) return true;
      const key = JSON.stringify([view, [...heldBack].sort()]);
      if (seen.has(key)) return false;
      seen.add(key);
      const pulled =
        move.kind === "foundationToTableau"
          ? view.foundations[move.foundationIndex].cards.at(-1)
          : undefined;
      expect(playMove(game, move)).toBe(true);
      if (pulled) heldBack.add(cardId(pulled));
      for (let going = true; going;) {
        const tops = new Set(game.tableau.flatMap((pile) => pile.slice(-1).map(cardId)));
        for (const id of heldBack) if (!tops.has(id)) heldBack.delete(id);
        going = autoPlay && autoFoundationStep(game, boardOf(game), (c) => heldBack.has(cardId(c)));
      }
    }
  };

  it.each([true, false])("never goes round in circles (auto-play: %s)", (autoPlay) => {
    const loops: number[] = [];
    for (let seed = 1; seed <= 150; seed += 1) {
      const random = mulberry32(seed * 31 + 7);
      const game = Game.create({ rng: mulberry32(seed) });
      // Start from wherever some careless play leads.
      for (let left = Math.floor(random() * 120); left > 0; left -= 1) {
        const moves = game.usefulMoves();
        const move = moves[Math.floor(random() * moves.length)];
        if (!move) break;
        playMove(game, move);
      }
      if (!getsSomewhere(game, autoPlay)) loops.push(seed);
    }
    expect(loops).toEqual([]);
  });
});

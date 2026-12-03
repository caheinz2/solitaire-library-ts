import { Game } from "@caheinz2/solitaire-core";
import type { Card } from "@caheinz2/solitaire-core";
import type { BoardView } from "../src/layout";
import {
  applyMove,
  autoFinishStep,
  canAutoFinish,
  smartTargets,
  sourceForLocation,
  tryTargets,
} from "../src/moves";
import type { GameActions } from "../src/moves";

const card = (rank: Card["rank"], suit: Card["suit"], faceUp = true): Card => ({ rank, suit, faceUp });

const emptyBoard: BoardView = {
  stock: [],
  waste: [],
  wasteFan: 0,
  foundations: [
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
  ],
  tableau: [[], [], [], [], [], [], []],
};

const recordingGame = (accept: (name: string, args: unknown[]) => boolean) => {
  const calls: string[] = [];
  const handler =
    (name: string) =>
    (...args: unknown[]): boolean => {
      calls.push(`${name}(${args.join(",")})`);
      return accept(name, args);
    };
  const game: GameActions = {
    moveWasteToTableau: handler("moveWasteToTableau"),
    moveWasteToFoundation: handler("moveWasteToFoundation"),
    moveTableauToTableau: handler("moveTableauToTableau"),
    moveTableauToFoundation: handler("moveTableauToFoundation"),
    moveFoundationToTableau: handler("moveFoundationToTableau"),
  };
  return { game, calls };
};

describe("sourceForLocation", () => {
  const board: BoardView = {
    ...emptyBoard,
    waste: [card("2", "clubs"), card("3", "clubs")],
    tableau: [[card("9", "clubs", false), card("8", "hearts"), card("7", "spades")], [], [], [], [], [], []],
  };

  it("only lets the top waste card be picked up", () => {
    expect(sourceForLocation({ kind: "waste", index: 0 }, board)).toBeNull();
    expect(sourceForLocation({ kind: "waste", index: 1 }, board)).toEqual({ kind: "waste" });
  });

  it("picks up a face-up tableau run from the grabbed card", () => {
    expect(sourceForLocation({ kind: "tableau", tableauIndex: 0, index: 1 }, board)).toEqual({
      kind: "tableau",
      tableauIndex: 0,
      count: 2,
    });
    expect(sourceForLocation({ kind: "tableau", tableauIndex: 0, index: 0 }, board)).toBeNull();
  });

  it("never picks up stock cards", () => {
    expect(sourceForLocation({ kind: "stock", index: 0 }, board)).toBeNull();
  });
});

describe("applyMove", () => {
  it("refuses to send a multi-card run to a foundation", () => {
    const { game, calls } = recordingGame(() => true);

    expect(
      applyMove(game, { kind: "tableau", tableauIndex: 0, count: 2 }, { kind: "foundation", foundationIndex: 0 }),
    ).toBe(false);
    expect(calls).toEqual([]);
  });

  it("routes a tableau run to the matching core move", () => {
    const { game, calls } = recordingGame(() => true);

    applyMove(game, { kind: "tableau", tableauIndex: 1, count: 3 }, { kind: "tableau", tableauIndex: 4 });
    expect(calls).toEqual(["moveTableauToTableau(1,4,3)"]);
  });
});

describe("smartTargets", () => {
  it("tries foundations first and empty piles last", () => {
    const board: BoardView = {
      ...emptyBoard,
      tableau: [[card("8", "hearts")], [], [card("9", "clubs")], [], [], [], [card("K", "spades")]],
    };
    const targets = smartTargets({ kind: "waste" }, board);

    expect(targets.slice(0, 4).every((target) => target.kind === "foundation")).toBe(true);
    expect(targets.slice(4, 7)).toEqual([
      { kind: "tableau", tableauIndex: 0 },
      { kind: "tableau", tableauIndex: 2 },
      { kind: "tableau", tableauIndex: 6 },
    ]);
  });

  it("does not shuffle a whole pile into an empty pile", () => {
    const board: BoardView = {
      ...emptyBoard,
      tableau: [[card("K", "spades"), card("Q", "hearts")], [], [], [], [], [], []],
    };
    const targets = smartTargets({ kind: "tableau", tableauIndex: 0, count: 2 }, board);

    expect(targets.some((target) => target.kind === "tableau")).toBe(false);
  });
});

describe("tryTargets with a real game", () => {
  it("applies the first legal target and reports it", () => {
    const game = Game.create({ rng: () => 0.5 });
    game.draw();
    const board: BoardView = { stock: game.stock, waste: game.waste, wasteFan: game.wasteFan, foundations: game.foundations, tableau: game.tableau };
    const result = tryTargets(game, { kind: "waste" }, smartTargets({ kind: "waste" }, board));

    // Either it found a legal home, or nothing changed.
    expect(result === null ? game.waste.length === 3 : game.waste.length === 2).toBe(true);
  });
});

describe("auto finish", () => {
  const board: BoardView = {
    ...emptyBoard,
    tableau: [[card("2", "hearts")], [card("A", "hearts")], [], [], [], [], []],
  };

  it("is available only when stock and waste are empty and all cards are face up", () => {
    expect(canAutoFinish(board)).toBe(true);
    expect(canAutoFinish({ ...board, waste: [card("3", "clubs")] })).toBe(false);
    expect(
      canAutoFinish({ ...board, tableau: [[card("2", "hearts", false)], [], [], [], [], [], []] }),
    ).toBe(false);
  });

  it("makes one foundation move per step", () => {
    const { game, calls } = recordingGame(
      (name, args) => name === "moveTableauToFoundation" && args[0] === 1 && args[1] === 0,
    );

    expect(autoFinishStep(game, board)).toBe(true);
    expect(calls.at(-1)).toBe("moveTableauToFoundation(1,0)");
  });
});

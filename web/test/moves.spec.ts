import { Game } from "@caheinz2/solitaire-core";
import type { Card } from "@caheinz2/solitaire-core";
import type { BoardView } from "../src/layout";
import {
  applyMove,
  autoFoundationStep,
  smartTargets,
  sourceForLocation,
  tryTargets,
} from "../src/moves";
import type { GameActions } from "../src/moves";

const card = (rank: Card["rank"], suit: Card["suit"], faceUp = true): Card => ({
  rank,
  suit,
  faceUp,
});

const emptyBoard: BoardView = {
  stock: [],
  waste: [],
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
    tableau: [
      [card("9", "clubs", false), card("8", "hearts"), card("7", "spades")],
      [],
      [],
      [],
      [],
      [],
      [],
    ],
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
      applyMove(
        game,
        { kind: "tableau", tableauIndex: 0, count: 2 },
        { kind: "foundation", foundationIndex: 0 },
      ),
    ).toBe(false);
    expect(calls).toEqual([]);
  });

  it("routes a tableau run to the matching core move", () => {
    const { game, calls } = recordingGame(() => true);

    applyMove(
      game,
      { kind: "tableau", tableauIndex: 1, count: 3 },
      { kind: "tableau", tableauIndex: 4 },
    );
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
    const board: BoardView = {
      stock: game.stock,
      waste: game.waste,
      foundations: game.foundations,
      tableau: game.tableau,
    };
    const result = tryTargets(game, { kind: "waste" }, smartTargets({ kind: "waste" }, board));

    // Either it found a legal home, or nothing changed.
    expect(result === null ? game.waste.length === 3 : game.waste.length === 2).toBe(true);
  });
});

describe("autoFoundationStep", () => {
  const acceptAll = () => recordingGame(() => true);

  it("sends the lowest-rank playable card first", () => {
    const board: BoardView = {
      ...emptyBoard,
      waste: [card("2", "spades")],
      tableau: [[card("3", "hearts")], [card("A", "hearts")], [], [], [], [], []],
    };
    const { game, calls } = acceptAll();

    expect(autoFoundationStep(game, board)).toBe(true);
    expect(calls).toEqual(["moveTableauToFoundation(1,0)"]);
  });

  it("prefers the waste on equal ranks and stops at the first move", () => {
    const board: BoardView = {
      ...emptyBoard,
      waste: [card("A", "spades")],
      tableau: [[card("A", "hearts")], [], [], [], [], [], []],
    };
    const { game, calls } = acceptAll();

    expect(autoFoundationStep(game, board)).toBe(true);
    expect(calls).toEqual(["moveWasteToFoundation(0)"]);
  });

  it("tries every foundation, then the next candidate, and skips face-down tops", () => {
    const board: BoardView = {
      ...emptyBoard,
      tableau: [
        [card("A", "clubs", false)],
        [card("5", "hearts")],
        [card("6", "clubs")],
        [],
        [],
        [],
        [],
      ],
    };
    const { game, calls } = recordingGame((_name, args) => args[0] === 2 && args[1] === 3);

    expect(autoFoundationStep(game, board)).toBe(true);
    expect(calls).toEqual([
      "moveTableauToFoundation(1,0)",
      "moveTableauToFoundation(1,1)",
      "moveTableauToFoundation(1,2)",
      "moveTableauToFoundation(1,3)",
      "moveTableauToFoundation(2,0)",
      "moveTableauToFoundation(2,1)",
      "moveTableauToFoundation(2,2)",
      "moveTableauToFoundation(2,3)",
    ]);
  });

  it("passes over cards the caller holds back", () => {
    const board: BoardView = {
      ...emptyBoard,
      tableau: [[card("2", "hearts")], [card("4", "clubs")], [], [], [], [], []],
    };
    const { game, calls } = acceptAll();

    expect(autoFoundationStep(game, board, (c) => c.rank === "2")).toBe(true);
    expect(calls).toEqual(["moveTableauToFoundation(1,0)"]);
    expect(autoFoundationStep(recordingGame(() => true).game, board, () => true)).toBe(false);
  });

  it("reports false when nothing can go up", () => {
    const board: BoardView = {
      ...emptyBoard,
      waste: [card("9", "spades")],
      tableau: [[card("K", "hearts")], [], [], [], [], [], []],
    };
    const { game } = recordingGame(() => false);

    expect(autoFoundationStep(game, board)).toBe(false);
  });

  it("moves real aces from a fresh deal until none are left", () => {
    const game = Game.create({ rng: () => 0.5 });
    const read = (): BoardView => ({
      stock: game.stock,
      waste: game.waste,
      foundations: game.foundations,
      tableau: game.tableau,
    });
    const visibleAces = read().tableau.filter((pile) => pile.at(-1)?.rank === "A").length;
    let moves = 0;
    while (autoFoundationStep(game, read())) moves += 1;

    const onFoundations = read().foundations.reduce((sum, f) => sum + f.cards.length, 0);
    expect(visibleAces).toBeGreaterThan(0);
    expect(onFoundations).toBe(moves);
    expect(moves).toBeGreaterThanOrEqual(visibleAces);
    // Nothing left that could still go up.
    expect(autoFoundationStep(game, read())).toBe(false);
  });
});

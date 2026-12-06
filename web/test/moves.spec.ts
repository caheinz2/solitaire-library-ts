import { Game } from "@caheinz2/solitaire-core";
import type {
  Card,
  Foundation,
  Foundations,
  Move,
  Suit,
  TableauIndex,
} from "@caheinz2/solitaire-core";
import type { BoardView } from "../src/layout";
import {
  applyMove,
  autoFoundationStep,
  isSafeToAutoPlay,
  smartTargets,
  sourceForLocation,
  tryTargets,
} from "../src/moves";
import type { GameActions } from "../src/moves";
import { playMove } from "../src/hints";
import { RecordingGame } from "../src/recording-game";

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

  // Issue #55: tapping a card auto-play left down shouldn't throw away a base
  // the player still needs.
  describe("with a card that isn't safe to send up", () => {
    const hearts = {
      suit: "hearts" as const,
      cards: [card("A", "hearts"), card("2", "hearts")],
    };
    const foundations: BoardView["foundations"] = [
      hearts,
      { suit: null, cards: [] },
      { suit: null, cards: [] },
      { suit: null, cards: [] },
    ];
    const isFoundation = (target: { kind: string }): boolean => target.kind === "foundation";

    it("tries the tableau before the foundation for the waste card", () => {
      const board: BoardView = {
        ...emptyBoard,
        foundations,
        waste: [card("3", "hearts")],
        tableau: [[], [card("4", "clubs")], [], [], [], [], []],
      };
      const targets = smartTargets({ kind: "waste" }, board);

      expect(targets[0]).toEqual({ kind: "tableau", tableauIndex: 1 });
      expect(targets.slice(-4).every(isFoundation)).toBe(true);
    });

    it("keeps the foundation first once the card is safe", () => {
      const board: BoardView = {
        ...emptyBoard,
        foundations: foundationsUpTo({ hearts: "2", clubs: "2", spades: "2" }),
        waste: [card("3", "hearts")],
        tableau: [[], [card("4", "clubs")], [], [], [], [], []],
      };

      expect(smartTargets({ kind: "waste" }, board).slice(0, 4).every(isFoundation)).toBe(true);
    });

    // A king whose queen is up can still be the only base for an
    // opposite-colour queen that is out, so it takes an empty pile first.
    // A second tap sends it up (a king at its pile's base goes up first).
    it("puts an unsafe king in an empty pile before the foundation", () => {
      const board: BoardView = {
        ...emptyBoard,
        foundations: foundationsUpTo({ spades: "Q" }),
        waste: [card("K", "spades")],
        tableau: [[card("5", "hearts")], [], [], [], [], [], []],
      };
      const targets = smartTargets({ kind: "waste" }, board);

      expect(targets.slice(0, 7).every((target) => target.kind === "tableau")).toBe(true);
      expect(targets.slice(-4).every(isFoundation)).toBe(true);
    });

    it("tries the tableau first when moving the card turns one over", () => {
      const board: BoardView = {
        ...emptyBoard,
        foundations,
        tableau: [
          [card("9", "clubs", false), card("3", "hearts")],
          [card("4", "spades")],
          [],
          [],
          [],
          [],
          [],
        ],
      };
      const targets = smartTargets({ kind: "tableau", tableauIndex: 0, count: 1 }, board);

      expect(targets[0]).toEqual({ kind: "tableau", tableauIndex: 1 });
    });

    it("sends a card already resting on a build up first", () => {
      const board: BoardView = {
        ...emptyBoard,
        foundations,
        tableau: [
          [card("4", "spades"), card("3", "hearts")],
          [card("4", "clubs")],
          [],
          [],
          [],
          [],
          [],
        ],
      };
      const targets = smartTargets({ kind: "tableau", tableauIndex: 0, count: 1 }, board);

      expect(targets.slice(0, 4).every(isFoundation)).toBe(true);
    });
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
        [card("2", "hearts")],
        [card("2", "clubs")],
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
      tableau: [[card("2", "hearts")], [card("A", "clubs")], [], [], [], [], []],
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

// Foundations holding each listed suit from the ace up to the given rank.
const foundationsUpTo = (tops: Partial<Record<Suit, Card["rank"]>>): Foundations => {
  const ranks: ReadonlyArray<Card["rank"]> = [
    "A",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
    "J",
    "Q",
    "K",
  ];
  const piles = (Object.entries(tops) as [Suit, Card["rank"]][]).map(([suit, top]): Foundation => ({
    suit,
    cards: ranks.slice(0, ranks.indexOf(top) + 1).map((rank) => card(rank, suit)),
  }));
  const empty = (): Foundation => ({ suit: null, cards: [] });
  const [a = empty(), b = empty(), c = empty(), d = empty()] = piles;
  return [a, b, c, d];
};

describe("isSafeToAutoPlay", () => {
  it("always lets aces and twos go", () => {
    const none = foundationsUpTo({});
    expect(isSafeToAutoPlay(card("A", "spades"), none)).toBe(true);
    expect(isSafeToAutoPlay(card("2", "hearts"), foundationsUpTo({ hearts: "A" }))).toBe(true);
  });

  it("holds a card back until both opposite-colour cards one rank lower are up", () => {
    const threeHearts = card("3", "hearts");
    expect(isSafeToAutoPlay(threeHearts, foundationsUpTo({ hearts: "2" }))).toBe(false);
    expect(isSafeToAutoPlay(threeHearts, foundationsUpTo({ hearts: "2", clubs: "2" }))).toBe(false);
    expect(
      isSafeToAutoPlay(threeHearts, foundationsUpTo({ hearts: "2", clubs: "2", spades: "A" })),
    ).toBe(false);
    expect(
      isSafeToAutoPlay(threeHearts, foundationsUpTo({ hearts: "2", clubs: "3", spades: "2" })),
    ).toBe(true);
  });

  it("ignores same-colour foundations", () => {
    const fiveSpades = card("5", "spades");
    expect(
      isSafeToAutoPlay(fiveSpades, foundationsUpTo({ spades: "4", clubs: "9", diamonds: "3" })),
    ).toBe(false);
    expect(
      isSafeToAutoPlay(fiveSpades, foundationsUpTo({ spades: "4", diamonds: "4", hearts: "4" })),
    ).toBe(true);
  });
});

describe("autoFoundationStep and the safe rule", () => {
  it("leaves an unsafe card for the player and sends it once it is safe", () => {
    const board: BoardView = {
      ...emptyBoard,
      waste: [card("3", "hearts")],
      foundations: foundationsUpTo({ hearts: "2" }),
      tableau: [[card("2", "spades")], [], [], [], [], [], []],
    };
    const { game, calls } = recordingGame(() => true);
    // 2♠ is safe and goes; 3♥ waits while a black 2 is still out.
    expect(autoFoundationStep(game, board)).toBe(true);
    expect(calls).toEqual(["moveTableauToFoundation(0,0)"]);

    const stillOut: BoardView = { ...board, tableau: emptyBoard.tableau };
    expect(autoFoundationStep(recordingGame(() => true).game, stillOut)).toBe(false);

    const bothUp: BoardView = {
      ...stillOut,
      foundations: foundationsUpTo({ hearts: "2", clubs: "2", spades: "2" }),
    };
    const after = recordingGame(() => true);
    expect(autoFoundationStep(after.game, bothUp)).toBe(true);
    expect(after.calls).toEqual(["moveWasteToFoundation(0)"]);
  });

  it("keeps 3♥ in play on deal 2509, where 2♠ needs it to open a column", () => {
    // Issue #55: with every playable card going up, the last draw below sent
    // 3♥ to its foundation. 2♠ then had nowhere to go (A♠ and 3♦ are both
    // buried under it), and the deal could only be won by pulling 3♥ back.
    const t = (from: TableauIndex, to: TableauIndex, count = 1): Move => ({
      kind: "tableauToTableau",
      from,
      to,
      count,
    });
    const w = (to: TableauIndex): Move => ({ kind: "wasteToTableau", tableauIndex: to });
    const draws = (n: number): Move[] => Array.from({ length: n }, () => ({ kind: "draw" }));
    const moves: Move[] = [
      t(6, 4),
      t(0, 3),
      t(2, 0),
      t(2, 0),
      ...draws(3),
      w(0),
      ...draws(9),
      w(6),
      w(4),
      ...draws(2),
      w(2),
      w(6),
      ...draws(4),
      w(6),
      w(4),
      w(6),
      w(4),
      t(1, 4),
      t(6, 1, 5),
      t(6, 0),
      ...draws(4),
      w(1),
      ...draws(3),
      w(0),
      ...draws(1),
    ];
    const game = RecordingGame.deal(2509);
    const autoPlay = (): void => {
      while (autoFoundationStep(game, game)) {
        // keep going until nothing safe is left
      }
    };
    autoPlay();
    for (const move of moves) {
      expect(playMove(game, move)).toBe(true);
      autoPlay();
    }

    expect(game.waste.at(-1)).toMatchObject({ rank: "3", suit: "hearts" });
    const column = game.tableau[5];
    expect(column.at(-1)).toMatchObject({ rank: "2", suit: "spades" });
    // The useful move the old auto-play took away: 3♥ onto 4♣, then 2♠ on
    // it. A tap on 3♥ makes it too, rather than sending 3♥ up by hand.
    expect(game.tableau[4].at(-1)).toMatchObject({ rank: "4", suit: "clubs" });
    expect(tryTargets(game, { kind: "waste" }, smartTargets({ kind: "waste" }, game))).toEqual({
      kind: "tableau",
      tableauIndex: 4,
    });
    expect(game.moveTableauToTableau(5, 4, 1)).toBe(true);
    expect(game.tableau[5].at(-1)?.faceUp).toBe(true);
  });
});

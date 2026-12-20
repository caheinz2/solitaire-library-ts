import { Game } from "../src/index.js";
import type { Card, GameState, Move } from "../src/index.js";
import { legalMoves } from "./legal-moves.js";
import { getStateSnapshot } from "./test-selectors.js";
import {
  createCard,
  createFoundation,
  createFoundations,
  createGameWithState,
  createSequenceRng,
  createTableau,
} from "./test-setup.js";

const play = (game: Game, move: Move): boolean => {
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

// The web app's seeded RNG.
const mulberry32 = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const down = (rank: Card["rank"], suit: Card["suit"]): Card => createCard(rank, suit, false);

const stateOf = (game: Game): GameState => (game as unknown as { gameState: GameState }).gameState;

const RANKS: ReadonlyArray<Card["rank"]> = [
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
const run = (suit: Card["suit"], through: Card["rank"]): Card[] =>
  RANKS.slice(0, RANKS.indexOf(through) + 1).map((rank) => createCard(rank, suit));

describe("legalMoves", () => {
  it("lists draws, waste, tableau runs of every length and foundation moves", () => {
    const game = createGameWithState({
      stock: [down("2", "clubs")],
      waste: [createCard("A", "hearts")],
      foundations: createFoundations({ 0: createFoundation("spades", run("spades", "5")) }),
      tableau: createTableau({
        0: [down("K", "clubs"), createCard("8", "hearts"), createCard("7", "clubs")],
        1: [createCard("9", "spades")],
        2: [createCard("8", "diamonds")],
        3: [createCard("6", "hearts")],
      }),
    });
    const state = stateOf(game);

    expect(legalMoves(state)).toEqual(
      expect.arrayContaining<Move>([
        { kind: "draw" },
        { kind: "wasteToFoundation", foundationIndex: 1 },
        { kind: "tableauToTableau", from: 0, to: 1, count: 2 },
        { kind: "tableauToTableau", from: 0, to: 2, count: 1 },
        { kind: "tableauToTableau", from: 3, to: 0, count: 1 },
        { kind: "foundationToTableau", foundationIndex: 0, tableauIndex: 3 },
      ]),
    );
    // The face-down king can't be picked up with the run above it.
    expect(legalMoves(state)).not.toContainEqual(
      expect.objectContaining({ kind: "tableauToTableau", from: 0, count: 3 }),
    );
  });

  it("lists only moves the game accepts, across many deals", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const rng = createSequenceRng([seed / 21, ((seed * 7) % 21) / 21, 0.37]);
      const game = Game.create({ rng });
      for (let step = 0; step < 60; step += 1) {
        const state = stateOf(game);
        const moves = legalMoves(state);
        const move = moves[step % Math.max(1, moves.length)];
        if (!move) break;
        expect(play(game, move)).toBe(true);
      }
    }
  });
});

describe("Game.usefulMoves", () => {
  it("orders foundation moves, then reveals, then building moves, then drawing", () => {
    const game = createGameWithState({
      stock: [down("5", "spades"), down("3", "clubs"), down("Q", "hearts")],
      waste: [createCard("10", "hearts")],
      tableau: createTableau({
        0: [down("2", "spades"), createCard("6", "hearts")],
        1: [createCard("7", "spades")],
        2: [createCard("J", "clubs")],
        3: [createCard("A", "diamonds")],
      }),
    });

    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "tableauToFoundation", tableauIndex: 3, foundationIndex: 0 },
      { kind: "tableauToTableau", from: 0, to: 1, count: 1 },
      { kind: "wasteToTableau", tableauIndex: 2 },
      { kind: "draw" },
    ]);
  });

  it("skips moving a whole pile to an empty column", () => {
    const game = createGameWithState({
      tableau: createTableau({
        0: [createCard("K", "spades"), createCard("Q", "hearts")],
      }),
    });

    expect(game.usefulMoves()).toEqual([]);
  });

  it("lists a king that turns a card over once, not once per empty column", () => {
    const game = createGameWithState({
      tableau: createTableau({ 0: [down("3", "clubs"), createCard("K", "spades")] }),
    });

    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "tableauToTableau", from: 0, to: 1, count: 1 },
    ]);
  });

  it("skips moving part of a run unless the uncovered card can go to a foundation", () => {
    const tableau = createTableau({
      0: [down("2", "clubs"), createCard("9", "hearts"), createCard("8", "spades")],
      1: [createCard("9", "diamonds")],
    });

    expect(createGameWithState({ tableau }).usefulMoves()).toEqual([]);

    const game = createGameWithState({
      foundations: createFoundations({ 0: createFoundation("hearts", run("hearts", "8")) }),
      tableau,
    });
    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "tableauToTableau", from: 0, to: 1, count: 1 },
    ]);
  });

  it("empties a column only when a king can use the space", () => {
    const tableau = createTableau({
      0: [createCard("8", "spades")],
      1: [createCard("9", "diamonds")],
    });
    expect(createGameWithState({ tableau }).usefulMoves()).toEqual([]);

    const game = createGameWithState({
      tableau: createTableau({
        ...tableau,
        2: [down("2", "clubs"), createCard("K", "hearts")],
        3: [createCard("K", "clubs")],
        4: [createCard("K", "diamonds")],
        5: [createCard("K", "spades")],
        6: [createCard("J", "spades")],
      }),
    });
    expect(game.usefulMoves()).toContainEqual<Move>({
      kind: "tableauToTableau",
      from: 0,
      to: 1,
      count: 1,
    });
  });

  it("pulls a card down from a foundation only when something can build on it", () => {
    const foundations = createFoundations({ 0: createFoundation("hearts", run("hearts", "5")) });
    const tableau = createTableau({ 0: [createCard("6", "spades")] });
    expect(createGameWithState({ foundations, tableau }).usefulMoves()).toEqual([]);

    const withWasteCard = createGameWithState({
      foundations,
      tableau,
      waste: [createCard("4", "clubs")],
    });
    expect(withWasteCard.usefulMoves()).toEqual<Move[]>([
      { kind: "foundationToTableau", foundationIndex: 0, tableauIndex: 0 },
    ]);
  });

  it("pulls a card down when that frees a card in the middle of a run for its foundation", () => {
    // 5H onto 6S, then 4C onto 5H, uncovers 5D for the diamonds.
    const game = createGameWithState({
      foundations: createFoundations({
        0: createFoundation("hearts", run("hearts", "5")),
        1: createFoundation("diamonds", run("diamonds", "4")),
      }),
      tableau: createTableau({
        0: [down("Q", "hearts"), createCard("6", "spades")],
        1: [
          down("Q", "clubs"),
          createCard("6", "clubs"),
          createCard("5", "diamonds"),
          createCard("4", "clubs"),
        ],
        // Goes up after 5D, which turns a card over.
        2: [down("2", "spades"), createCard("6", "diamonds")],
      }),
    });

    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "foundationToTableau", foundationIndex: 0, tableauIndex: 0 },
    ]);
    expect(game.isStuck).toBe(false);
  });

  it("draws only when the deck cycle brings up a playable card", () => {
    const tableau = createTableau({ 0: [createCard("9", "spades")] });
    const dead = createGameWithState({
      stock: [down("3", "clubs"), down("4", "clubs"), down("5", "clubs")],
      tableau,
    });
    expect(dead.usefulMoves()).toEqual([]);

    // The 8 of hearts is the last card dealt off the stock in a full cycle.
    const live = createGameWithState({
      stock: [down("8", "hearts"), down("3", "clubs"), down("4", "clubs"), down("5", "clubs")],
      tableau,
    });
    expect(live.usefulMoves()).toEqual<Move[]>([{ kind: "draw" }]);
  });

  it("does not change the game or share state with it", () => {
    const game = Game.create({ rng: createSequenceRng([0.3, 0.8, 0.1]) });
    game.draw();
    const before = getStateSnapshot(game);

    const moves = game.usefulMoves();
    void game.isStuck;
    moves.length = 0;

    expect(getStateSnapshot(game)).toEqual(before);
    expect(game.usefulMoves().length).toBeGreaterThan(0);
  });

  it("lists only moves the game accepts while playing out many deals", () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const game = Game.create({ rng: createSequenceRng([seed / 26, 0.61, 0.17, 0.89]) });
      for (let step = 0; step < 300 && !game.isWon; step += 1) {
        const [best] = game.usefulMoves();
        if (!best) {
          expect(game.isStuck).toBe(true);
          break;
        }
        expect(play(game, best)).toBe(true);
      }
    }
  });
});

// "10H 5C" as cards.
const SUIT_LETTERS = { C: "clubs", D: "diamonds", H: "hearts", S: "spades" } as const;
const cards = (names: string, faceUp = true): Card[] =>
  names.split(" ").map((name) => {
    const suit = SUIT_LETTERS[name.slice(-1) as keyof typeof SUIT_LETTERS];
    return createCard(name.slice(0, -1) as Card["rank"], suit, faceUp);
  });

// Deal #77477 as the owner left it (issue #74): 2H to 3S and 3C up, then both
// back again, for ever. Only the last three waste cards showed on screen.
const issue74 = (overrides: Partial<GameState> = {}): Game =>
  createGameWithState({
    waste: cards("10H 10D 8C 9S 6C 7D KH 8S 5D 4S QS JD 9H KD 10C"),
    foundations: createFoundations({
      0: createFoundation("clubs", run("clubs", "2")),
      1: createFoundation("spades", run("spades", "2")),
      2: createFoundation("diamonds", run("diamonds", "A")),
    }),
    tableau: createTableau({
      0: cards("KS"),
      1: cards("KC QD"),
      2: [...cards("7S", false), ...cards("5C 4D 3C 2H")],
      3: [...cards("AH 7C JC", false), ...cards("3H")],
      4: [...cards("6D 5H 8D 7H", false), ...cards("5S 4H 3S")],
      5: [...cards("2D JS 8H 6H", false), ...cards("10S")],
      6: [...cards("QH 6S JH 9C QC 9D", false), ...cards("4C 3D")],
    }),
    ...overrides,
  });

// How many cards are face down or in the stock and waste: progress lowers it.
const hiddenAndTalon = (state: GameState): number =>
  state.stock.length +
  state.waste.length +
  state.tableau.flat().filter((card) => !card.faceUp).length;

// The definition of stuck taken literally: tries every legal move, whatever it
// is, until one turns a card over or takes one from the stock or waste. Returns
// null if there are too many positions to try.
const bruteForceStuck = (start: GameState, limit: number): boolean | null => {
  const before = hiddenAndTalon(start);
  if (before === 0) return false;
  const seen = new Set([JSON.stringify(start)]);
  const open = [start];
  for (let state = open.pop(); state; state = open.pop()) {
    for (const move of legalMoves(state)) {
      const game = createGameWithState(state);
      play(game, move);
      const next = stateOf(game);
      if (hiddenAndTalon(next) < before) return false;
      const key = JSON.stringify(next);
      if (seen.has(key)) continue;
      if (seen.size >= limit) return null;
      seen.add(key);
      open.push(next);
    }
  }
  return true;
};

describe("Game.isStuck", () => {
  it("is true when no move makes progress, even after cycling the deck", () => {
    const game = createGameWithState({
      stock: [down("3", "clubs"), down("4", "clubs")],
      waste: [createCard("5", "clubs")],
      tableau: createTableau({
        0: [down("A", "spades"), createCard("9", "spades")],
        1: [createCard("K", "hearts"), createCard("Q", "spades")],
      }),
    });

    expect(game.usefulMoves()).toEqual([]);
    expect(game.isStuck).toBe(true);
  });

  it("is false when a card deeper in the deck can be played", () => {
    const game = createGameWithState({
      stock: [down("8", "hearts"), down("3", "clubs"), down("4", "clubs")],
      waste: [createCard("5", "clubs")],
      tableau: createTableau({ 0: [down("A", "spades"), createCard("9", "spades")] }),
    });

    expect(game.isStuck).toBe(false);
  });

  it("is false for a won game", () => {
    const game = createGameWithState({
      foundations: createFoundations({
        0: createFoundation("clubs", run("clubs", "K")),
        1: createFoundation("diamonds", run("diamonds", "K")),
        2: createFoundation("hearts", run("hearts", "K")),
        3: createFoundation("spades", run("spades", "K")),
      }),
    });

    expect(game.isWon).toBe(true);
    expect(game.isStuck).toBe(false);
    expect(game.usefulMoves()).toEqual([]);
  });

  it("is true when moves only go back and forth (issue #74)", () => {
    const game = issue74();
    const dealt = stateOf(Game.create({ rng: mulberry32(77477) }));
    expect(stateOf(game).tableau.map((pile) => pile.filter((card) => !card.faceUp))).toEqual(
      [0, 0, 1, 3, 4, 4, 6].map((count, index) => dealt.tableau[index]!.slice(0, count)),
    );
    expect(game.isStuck).toBe(true);
    expect(game.usefulMoves()).toEqual([]);

    // And all the way round the loop.
    const loop: Move[] = [
      { kind: "tableauToTableau", from: 2, to: 4, count: 1 },
      { kind: "tableauToFoundation", tableauIndex: 2, foundationIndex: 0 },
      { kind: "foundationToTableau", foundationIndex: 0, tableauIndex: 2 },
    ];
    for (const move of loop) {
      expect(play(game, move)).toBe(true);
      expect(game.isStuck).toBe(true);
      expect(game.usefulMoves()).toEqual([]);
    }
  });

  it("is false in the same position once the loop leads somewhere", () => {
    // The three of clubs is now right on the face-down card, so sending it up
    // turns that over.
    const { tableau } = stateOf(issue74());
    const game = issue74({
      tableau: createTableau({
        ...tableau,
        2: tableau[2].filter((card) => card.rank !== "5" && card.rank !== "4"),
      }),
    });
    expect(game.isStuck).toBe(false);
    expect(game.usefulMoves()).toContainEqual<Move>({
      kind: "tableauToTableau",
      from: 2,
      to: 4,
      count: 1,
    });
  });

  it("offers only the way out when a loop is possible too", () => {
    // The nine of hearts on top of the waste goes on the ten of spades.
    const game = issue74({ waste: [createCard("10", "clubs"), createCard("9", "hearts")] });
    expect(game.isStuck).toBe(false);
    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "tableauToFoundation", tableauIndex: 4, foundationIndex: 1 },
      { kind: "wasteToTableau", tableauIndex: 5 },
    ]);
  });

  it("does not offer a swap when a card can be turned over without it", () => {
    // Moving 4D to 5S would free 5C to go up, but then 5S is the one covered:
    // following that hint went round in circles.
    const game = createGameWithState({
      foundations: createFoundations({
        0: createFoundation("clubs", run("clubs", "4")),
        1: createFoundation("spades", run("spades", "4")),
      }),
      tableau: createTableau({
        0: [down("9", "hearts"), ...cards("5C 4D")],
        1: [down("9", "diamonds"), ...cards("5S")],
        2: cards("KC"),
      }),
    });
    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "tableauToFoundation", tableauIndex: 1, foundationIndex: 1 },
    ]);
  });

  it("looks no further than the cards that can go up once the win is certain", () => {
    // With every card face up, looking for progress would take in a huge
    // number of arrangements and find none.
    const game = createGameWithState({
      foundations: createFoundations({
        0: createFoundation("clubs", run("clubs", "4")),
        1: createFoundation("diamonds", run("diamonds", "2")),
        2: createFoundation("hearts", run("hearts", "2")),
        3: createFoundation("spades", run("spades", "3")),
      }),
      tableau: createTableau({
        0: cards("KD QS JH"),
        1: cards("KC QH JC 10H 9C 8D 7C 6D 5C 4H"),
        2: cards("KH QC JD 10S 9H 8C 7H 6S 5H 4S 3D"),
        3: cards("10C 9D 8S 7D 6C 5D"),
        4: cards("8H 7S 6H 5S 4D"),
        5: cards("KS QD JS 10D 9S"),
        6: cards("3H"),
      }),
    });
    const started = performance.now();
    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "tableauToFoundation", tableauIndex: 2, foundationIndex: 1 },
      { kind: "tableauToFoundation", tableauIndex: 6, foundationIndex: 2 },
    ]);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it("does not offer sending up a card the game still depends on", () => {
    // 4♣ has a pile to itself: once up it can't come back, and 3♥ would have
    // nowhere left to go.
    const game = createGameWithState({
      foundations: createFoundations({ 0: createFoundation("clubs", run("clubs", "3")) }),
      tableau: createTableau({
        0: [createCard("4", "clubs")],
        1: [down("9", "spades"), createCard("3", "hearts")],
      }),
    });
    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "tableauToTableau", from: 1, to: 0, count: 1 },
    ]);
  });

  it("is false when it takes two foundation pulls in a row to get going", () => {
    // 5♥ onto 6♠, then 4♠ onto 5♥, then the 3♦ from the waste.
    const game = createGameWithState({
      waste: [createCard("3", "diamonds")],
      foundations: createFoundations({
        0: createFoundation("hearts", run("hearts", "5")),
        1: createFoundation("spades", run("spades", "4")),
      }),
      tableau: createTableau({ 0: [down("Q", "hearts"), createCard("6", "spades")] }),
    });
    expect(game.isStuck).toBe(false);
    expect(game.usefulMoves()).toEqual<Move[]>([
      { kind: "foundationToTableau", foundationIndex: 0, tableauIndex: 0 },
    ]);
  });

  it("agrees with trying every move, and hints always lead to progress", () => {
    let compared = 0;
    let stuck = 0;
    let shuffled = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const random = mulberry32(seed);
      const game = Game.create({ rng: random });
      for (let step = 0; step < 150 && !game.isWon; step += 1) {
        const state = stateOf(game);
        const useful = game.usefulMoves();
        expect(useful.length === 0).toBe(game.isStuck);
        const expected = bruteForceStuck(state, 300);
        if (expected !== null) {
          expect(game.isStuck).toBe(expected);
          compared += 1;
        }
        if (game.isStuck) {
          stuck += 1;
          break;
        }
        let onlyShuffles = useful.every((move) => move.kind !== "draw");
        for (const move of useful) {
          const after = createGameWithState(state);
          expect(play(after, move)).toBe(true);
          // Progress can be a mistake, but a shuffle must not end the game.
          const progressed = hiddenAndTalon(stateOf(after)) < hiddenAndTalon(state);
          if (progressed) onlyShuffles = false;
          else expect(after.isStuck).toBe(false);
        }
        if (onlyShuffles) shuffled += 1;
        // Mostly sensible play, with some aimless moves to reach odd positions.
        const moves = random() < 0.8 ? useful : legalMoves(state);
        play(game, moves[Math.floor(random() * moves.length)]!);
      }
    }
    // Few positions are too big for the brute force.
    expect(compared).toBeGreaterThan(500);
    expect(stuck).toBeGreaterThan(5);
    expect(shuffled).toBeGreaterThan(0);
  });
});

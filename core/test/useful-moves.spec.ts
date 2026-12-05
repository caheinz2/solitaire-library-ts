import { Game } from "../src/index.js";
import type { Card, GameState, Move } from "../src/index.js";
import { legalMoves, reachableWasteCards } from "../src/useful-moves.js";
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
      0: [createCard("9", "hearts"), createCard("8", "spades")],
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

describe("reachableWasteCards", () => {
  it("collects every card that comes to the top of the waste in one draw-3 cycle", () => {
    // Stock top is the end of the array; draws take 3 at a time.
    const game = createGameWithState({
      stock: [1, 2, 3, 4, 5, 6, 7].map((n) => down(RANKS[n] ?? "A", "clubs")),
      waste: [createCard("K", "hearts")],
    });
    const state = stateOf(game);

    // K on the waste; draws show 6, 3 and 2; after the recycle, 7 and 4.
    expect(reachableWasteCards(state).map((card) => card.rank)).toEqual([
      "K",
      "6",
      "3",
      "2",
      "7",
      "4",
    ]);
  });
});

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
});

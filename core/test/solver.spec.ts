import { Game } from "../src/index.js";
import type { Card, Foundation, GameState, Move, Rank, Suit } from "../src/index.js";
import { drawCards } from "../src/moves/draw-cards.js";
import { moveFoundationCardToTableau } from "../src/moves/move-foundation-to-tableau.js";
import { moveTableauCardToFoundation } from "../src/moves/move-tableau-to-foundation.js";
import { moveTableauCardsToTableau } from "../src/moves/move-tableau-to-tableau.js";
import { moveWasteCardToFoundation } from "../src/moves/move-waste-to-foundation.js";
import { moveWasteCardToTableau } from "../src/moves/move-waste-to-tableau.js";
import { DealSearch } from "../src/solver.js";
import { legalMoves } from "../src/useful-moves.js";
import { getStateSnapshot } from "./test-selectors.js";
import { createCard, createFoundations, createGameWithState, createTableau } from "./test-setup.js";

// The web app's seeded RNG, so the tests can use the deal numbers players see.
const mulberry32 = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const deal = (seed: number): Game => Game.create({ rng: mulberry32(seed) });

const SUITS: ReadonlyArray<Suit> = ["clubs", "diamonds", "hearts", "spades"];
const RANKS: ReadonlyArray<Rank> = [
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

// A foundation holding `suit` from the ace up to `top`.
const foundationUpTo = (suit: Suit, top: Rank): Foundation => ({
  suit,
  cards: RANKS.slice(0, RANKS.indexOf(top) + 1).map((rank) => createCard(rank, suit)),
});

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

const search = (state: GameState, maxNodes = 200_000, pulls = true): DealSearch => {
  const solver = new DealSearch(state, maxNodes, pulls);
  while (solver.step(Number.POSITIVE_INFINITY) === null);
  return solver;
};

// Replays the solver's winning line on a fresh copy of the game.
const replayWins = (makeGame: () => Game, solver: DealSearch): boolean => {
  const line = solver.winningLine();
  const game = makeGame();
  return line !== null && line.every((move) => play(game, move)) && game.isWon;
};

describe("Game.solve", () => {
  it("proves deal #47918 unwinnable", () => {
    expect(deal(47918).solve()).toBe("unwinnable");
  });

  it("finds a win in a winnable deal, and the win replays under the game's rules", () => {
    for (const seed of [2, 7, 11]) {
      const solver = search(getStateSnapshot(deal(seed)));
      expect(solver.step(1)).toBe("winnable");
      expect(replayWins(() => deal(seed), solver)).toBe(true);
    }
  });

  it("proves an unwinnable deal that takes a real search", () => {
    expect(deal(8).solve()).toBe("unwinnable");
  });

  it("answers unknown when the budget runs out", () => {
    expect(deal(3).solve({ maxNodes: 50 })).toBe("unknown");
  });

  it("answers a won game as winnable", () => {
    const game = createGameWithState({
      foundations: createFoundations(
        Object.fromEntries(SUITS.map((suit, index) => [index, foundationUpTo(suit, "K")])),
      ),
    });
    expect(game.solve()).toBe("winnable");
  });

  it("solves from the current position without changing the game", () => {
    const game = deal(47918);
    game.draw();
    const before = getStateSnapshot(game);
    expect(game.solve()).toBe("unwinnable");
    expect(getStateSnapshot(game)).toEqual(before);
    expect(game.canUndo).toBe(true);
  });

  it("counts on pulling a card back down from a foundation when that is the only way", () => {
    // Each black queen covers the jack the other needs. The way out is to
    // pull the king of hearts down into an empty column and park a queen on it.
    const state: GameState = {
      ...getStateSnapshot(createGameWithState({})),
      foundations: createFoundations({
        0: foundationUpTo("clubs", "10"),
        1: foundationUpTo("diamonds", "K"),
        2: foundationUpTo("hearts", "K"),
        3: foundationUpTo("spades", "10"),
      }),
      tableau: createTableau({
        0: [
          createCard("J", "spades", false),
          createCard("K", "clubs", false),
          createCard("Q", "clubs"),
        ],
        1: [
          createCard("J", "clubs", false),
          createCard("K", "spades", false),
          createCard("Q", "spades"),
        ],
      }),
    };
    const solver = search(state);
    expect(solver.step(1)).toBe("winnable");
    expect(replayWins(() => createGameWithState(structuredClone(state)), solver)).toBe(true);
    expect(search(state, 200_000, false).step(1)).toBe("unwinnable");
  });
});

describe("DealSolver.step", () => {
  it("gives the same answer in slices as in one go", () => {
    const whole = deal(8).createSolver();
    expect(whole.step(Number.POSITIVE_INFINITY)).toBe("unwinnable");

    const sliced = deal(8).createSolver();
    let verdict = sliced.step(500);
    let searched = 0;
    while (verdict === null) {
      // A slice can run a few positions over: the quick pass looks at all of
      // a position's moves at once.
      expect(sliced.nodesSearched).toBeGreaterThanOrEqual(searched + 500);
      expect(sliced.nodesSearched).toBeLessThan(searched + 600);
      searched = sliced.nodesSearched;
      verdict = sliced.step(500);
    }
    expect(verdict).toBe("unwinnable");
    expect(sliced.nodesSearched).toBe(whole.nodesSearched);
    expect(sliced.step(500)).toBe("unwinnable");
  });

  it("keeps searching the position it started from after the game moves on", () => {
    const game = deal(47918);
    const solver = game.createSolver();
    game.draw();
    game.draw();
    expect(solver.step(Number.POSITIVE_INFINITY)).toBe("unwinnable");
  });
});

// A brute-force search over every legal move with real draws, on small
// endgames, to check that the solver's shortcuts (the talon, automatic
// foundation moves, interchangeable columns) never lose a win. Pulls from the
// foundations make even small endgames too big to search this way, so both
// sides leave them out here; the test above covers them.
describe("solver against brute force", () => {
  const applyMove = (state: GameState, move: Move): GameState => {
    const next = structuredClone(state);
    switch (move.kind) {
      case "draw":
        return drawCards(next);
      case "wasteToTableau":
        return moveWasteCardToTableau(next, move.tableauIndex);
      case "wasteToFoundation":
        return moveWasteCardToFoundation(next, move.foundationIndex);
      case "tableauToTableau":
        return moveTableauCardsToTableau(next, move.from, move.to, move.count);
      case "tableauToFoundation":
        return moveTableauCardToFoundation(next, move.tableauIndex, move.foundationIndex);
      case "foundationToTableau":
        return moveFoundationCardToTableau(next, move.foundationIndex, move.tableauIndex);
    }
  };

  const bruteForce = (start: GameState): "winnable" | "unwinnable" | "unknown" => {
    const seen = new Set([JSON.stringify(start)]);
    const stack = [start];
    for (let state = stack.pop(); state; state = stack.pop()) {
      if (state.foundations.every((foundation) => foundation.cards.length === 13)) {
        return "winnable";
      }
      for (const move of legalMoves(state)) {
        if (move.kind === "foundationToTableau") continue;
        const next = applyMove(state, move);
        const key = JSON.stringify(next);
        if (seen.has(key)) continue;
        if (seen.size > 20_000) return "unknown";
        seen.add(key);
        stack.push(next);
      }
    }
    return "unwinnable";
  };

  // Most cards on the foundations; the rest shuffled into the stock, the
  // waste and the tableau, with only each column's top card face up.
  const randomEndgame = (rng: () => number): GameState => {
    const pick = (n: number): number => Math.floor(rng() * n);
    const rest: Card[] = [];
    const foundations = createFoundations(
      Object.fromEntries(
        SUITS.map((suit, index) => {
          const up = 10 + pick(4);
          RANKS.slice(up).forEach((rank) => rest.push(createCard(rank, suit, false)));
          return [
            index,
            up === 0 ? { suit: null, cards: [] } : foundationUpTo(suit, RANKS[up - 1]!),
          ];
        }),
      ),
    );
    for (let i = rest.length - 1; i > 0; i -= 1) {
      const j = pick(i + 1);
      [rest[i], rest[j]] = [rest[j]!, rest[i]!];
    }
    const stock = rest.splice(0, pick(Math.min(rest.length, 9)));
    const waste = stock
      .splice(0, pick(stock.length + 1))
      .map((card) => ({ ...card, faceUp: true }));
    const tableau = createTableau({});
    for (const card of rest) tableau[pick(7)]!.push(card);
    for (const pile of tableau) {
      const top = pile[pile.length - 1];
      if (top) top.faceUp = true;
    }
    return { stock, waste, foundations, tableau };
  };

  it("agrees on random endgames, winnable and unwinnable", () => {
    const rng = mulberry32(62);
    const verdicts: string[] = [];
    while (verdicts.filter((verdict) => verdict === "unwinnable").length < 3) {
      const state = randomEndgame(rng);
      const expected = bruteForce(state);
      if (expected === "unknown") continue;
      expect(search(state, 1_000_000, false).step(1)).toBe(expected);
      verdicts.push(expected);
    }
    expect(verdicts).toContain("winnable");
  });
});

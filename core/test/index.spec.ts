import { Game } from "../src/index.js";
import {
  assertAllCardsFaceDirection,
  assertConservedUniqueDeck,
} from "./test-assertions.js";
import { getStateSnapshot } from "./test-selectors.js";
import {
  createCard,
  createFoundation,
  createFoundations,
  createGameWithState,
  createSequenceRng,
  createTableau,
} from "./test-setup.js";

describe("Game.create", () => {
  it("initializes tableau, stock, waste, and foundations with correct sizes", () => {
    const game = Game.create({ rng: () => 0.5 });
    const tableauSizes = game.tableau.map((pile) => pile.length);

    expect(tableauSizes).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(game.stock).toHaveLength(24);
    expect(game.waste).toHaveLength(0);
    expect(game.foundations).toHaveLength(4);
    game.foundations.forEach((foundation) => {
      expect(foundation.suit).toBeNull();
      expect(foundation.cards).toHaveLength(0);
    });
  });

  it("sets only the top tableau card face up for each pile", () => {
    const game = Game.create({ rng: () => 0.5 });

    game.tableau.forEach((pile) => {
      pile.forEach((card, cardIndex) => {
        expect(card.faceUp).toBe(cardIndex === pile.length - 1);
      });
    });
  });

  it("keeps all stock cards face down", () => {
    const game = Game.create({ rng: () => 0.5 });

    assertAllCardsFaceDirection(game.stock, "down");
  });

  it("conserves all 52 unique cards across all piles", () => {
    const game = Game.create({ rng: () => 0.5 });

    assertConservedUniqueDeck(game);
  });

  it("is deterministic with the same rng sequence", () => {
    const rngValues = [0.12, 0.87, 0.33, 0.74];
    const gameA = Game.create({ rng: createSequenceRng(rngValues) });
    const gameB = Game.create({ rng: createSequenceRng(rngValues) });

    expect(getStateSnapshot(gameA)).toEqual(getStateSnapshot(gameB));
  });

  it("produces different initial states for different rng sequences", () => {
    const gameA = Game.create({ rng: () => 0 });
    const gameB = Game.create({ rng: () => 0.999999999 });

    expect(getStateSnapshot(gameA)).not.toEqual(getStateSnapshot(gameB));
  });
});

describe("Game win state", () => {
  it("is not won when a new game starts", () => {
    const game = Game.create({ rng: () => 0.5 });

    expect(game.isWon).toBe(false);
  });
});

describe("Game immutability", () => {
  it("returns defensive copies from stock and tableau getters", () => {
    const game = Game.create({ rng: () => 0.5 });
    const stockView = game.stock;
    const tableauView = game.tableau;
    const firstTableauCard = tableauView[0][0];
    if (!firstTableauCard) throw new Error("Expected a dealt tableau card");
    const beforeState = getStateSnapshot(game);

    stockView.push({ suit: "clubs", rank: "A", faceUp: false });
    firstTableauCard.faceUp = false;

    const afterState = getStateSnapshot(game);
    const freshStock = game.stock;
    const freshTopTableauCard = game.tableau[0][0];

    expect(stockView).not.toBe(freshStock);
    expect(stockView).toHaveLength(25);
    expect(freshStock).toHaveLength(24);
    expect(freshTopTableauCard?.faceUp).toBe(true);
    expect(afterState).toEqual(beforeState);
  });

  it("returns defensive copies from foundation getters", () => {
    const game = Game.create({ rng: () => 0.5 });
    const foundationView = game.foundations;
    const firstFoundation = foundationView[0];
    const beforeState = getStateSnapshot(game);

    firstFoundation.suit = "hearts";
    firstFoundation.cards.push({ suit: "clubs", rank: "A", faceUp: true });

    const afterState = getStateSnapshot(game);
    const freshFoundation = game.foundations[0];

    expect(freshFoundation.suit).toBeNull();
    expect(freshFoundation.cards).toHaveLength(0);
    expect(afterState).toEqual(beforeState);
  });
});

describe("Game debug helpers", () => {
  it("returns the full game state as formatted JSON", () => {
    const game = Game.create({ rng: () => 0.5 });
    const debugOutput = game.debugString();
    const parsedState: unknown = JSON.parse(debugOutput);

    expect(parsedState).toEqual(getStateSnapshot(game));
  });
});

describe("Game.isWon", () => {
  it("becomes true when the last card reaches the foundations", () => {
    const suits = ["clubs", "diamonds", "hearts", "spades"] as const;
    const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
    const foundations = createFoundations(
      Object.fromEntries(
        suits.map((suit, index) => [
          index,
          createFoundation(
            suit,
            ranks
              .slice(0, suit === "spades" ? 12 : 13)
              .map((rank) => createCard(rank, suit)),
          ),
        ]),
      ),
    );
    const game = createGameWithState({
      foundations,
      tableau: createTableau({ 0: [createCard("K", "spades")] }),
    });

    expect(game.isWon).toBe(false);
    expect(game.moveTableauToFoundation(0, 3)).toBe(true);
    expect(game.isWon).toBe(true);
  });
});

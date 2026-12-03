import { Game } from "../../src/index.js";
import {
  assertAllCardsFaceDirection,
  assertGameStateEquals,
} from "../test-assertions.js";
import {
  createCard,
  createGameWithNoState,
  createGameWithState,
} from "../test-setup.js";
import {
  getCardKey,
  getStateSnapshot,
} from "../test-selectors.js";

describe("drawCards", () => {
  it("draws 3 cards from stock to waste and flips drawn cards face up", () => {
    const game = Game.create({ rng: () => 0.5 });

    game.draw();

    expect(game.stock).toHaveLength(21);
    expect(game.waste).toHaveLength(3);
    assertAllCardsFaceDirection(game.waste, "up");
  });

  it("moves all stock cards to waste after 8 draws", () => {
    const game = Game.create({ rng: () => 0.5 });

    for (let drawIndex = 0; drawIndex < 8; drawIndex += 1) {
      game.draw();
    }

    expect(game.stock).toHaveLength(0);
    expect(game.waste).toHaveLength(24);
  });

  it("recycles waste into stock and draws in the same call", () => {
    const game = Game.create({ rng: () => 0.5 });

    for (let drawIndex = 0; drawIndex < 8; drawIndex += 1) {
      game.draw();
    }

    const wasteBeforeRecycle = game.waste;
    const expectedWasteKeys = wasteBeforeRecycle.slice(0, 3).map(getCardKey);

    game.draw();
    const recycledWasteKeys = game.waste.map(getCardKey);

    expect(game.stock).toHaveLength(21);
    expect(game.waste).toHaveLength(3);
    expect(recycledWasteKeys).toEqual(expectedWasteKeys);
    assertAllCardsFaceDirection(game.waste, "up");
    assertAllCardsFaceDirection(game.stock, "down");
  });

  it("does not draw cards when both stock and waste are empty", () => {
    const game = createGameWithNoState();

    const beforeState = getStateSnapshot(game);

    game.draw();

    assertGameStateEquals(game, beforeState);
  });

  it("mutates current game state", () => {
    const game = Game.create({ rng: () => 0.5 });
    const beforeState = getStateSnapshot(game);

    game.draw();

    expect(getStateSnapshot(game)).not.toEqual(beforeState);
  });
});

describe("drawCards rollover", () => {
  // Waste top (the last card dealt off the deck) is the A of hearts.
  const createExhaustedGame = () =>
    createGameWithState({
      stock: [],
      waste: [
        createCard("5", "clubs"),
        createCard("6", "clubs"),
        createCard("7", "clubs"),
        createCard("8", "clubs"),
        createCard("A", "hearts"),
      ],
    });

  it("lets the last card off the deck be played before rolling over", () => {
    const game = createExhaustedGame();

    expect(game.moveWasteToFoundation(0)).toBe(true);
  });

  it("buries that card at the bottom of the new stock once rolled over", () => {
    const game = createExhaustedGame();

    game.draw();

    expect(game.waste.map(getCardKey)).toEqual([
      "clubs-5",
      "clubs-6",
      "clubs-7",
    ]);
    expect(getCardKey(game.stock[0]!)).toBe("hearts-A");
    expect(game.moveWasteToFoundation(0)).toBe(false);
  });

  it("brings that card back only after drawing through the stock", () => {
    const game = createExhaustedGame();

    game.draw();
    game.draw();

    expect(getCardKey(game.waste.at(-1)!)).toBe("hearts-A");
    expect(game.stock).toHaveLength(0);
    expect(game.moveWasteToFoundation(0)).toBe(true);
  });
});

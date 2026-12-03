import { Game } from "../src/index.js";
import {
  createCard,
  createGameWithState,
  createTableau,
} from "./test-setup.js";

describe("Game.wasteFan", () => {
  it("starts at zero with an empty waste", () => {
    expect(Game.create({ rng: () => 0.5 }).wasteFan).toBe(0);
  });

  it("shows the three cards of the latest draw", () => {
    const game = Game.create({ rng: () => 0.5 });

    game.draw();
    game.draw();

    expect(game.waste).toHaveLength(6);
    expect(game.wasteFan).toBe(3);
  });

  it("shows only as many cards as the last draw produced", () => {
    const game = createGameWithState({
      stock: [createCard("2", "clubs", false), createCard("3", "clubs", false)],
    });

    game.draw();

    expect(game.wasteFan).toBe(2);
  });

  it("shrinks as fanned cards are played, but keeps one card showing", () => {
    const game = createGameWithState({
      // Stock top is the array end, so the ace is drawn last and lands on top.
      stock: [
        createCard("A", "spades", false),
        createCard("2", "spades", false),
        createCard("Q", "hearts", false),
      ],
      waste: [createCard("9", "clubs")],
      wasteFan: 1,
      tableau: createTableau({ 0: [createCard("K", "spades")] }),
    });

    game.draw();
    expect(game.wasteFan).toBe(3);

    expect(game.moveWasteToFoundation(0)).toBe(true);
    expect(game.wasteFan).toBe(2);
    expect(game.moveWasteToFoundation(0)).toBe(true);
    expect(game.wasteFan).toBe(1);
    expect(game.moveWasteToTableau(0)).toBe(true);
    expect(game.wasteFan).toBe(1);
    expect(game.waste).toHaveLength(1);
  });

  it("is restored by undo", () => {
    const game = createGameWithState({
      stock: [createCard("A", "spades", false), createCard("2", "spades", false)],
      waste: [createCard("9", "clubs")],
      wasteFan: 1,
    });

    game.draw();
    game.moveWasteToFoundation(0);
    expect(game.wasteFan).toBe(1);

    game.undo();
    expect(game.wasteFan).toBe(2);
    game.undo();
    expect(game.wasteFan).toBe(1);
  });
});

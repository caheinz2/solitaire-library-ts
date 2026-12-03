import { Game } from "../src/index.js";
import type { FoundationIndex, TableauIndex } from "../src/index.js";
import { assertConservedUniqueDeck } from "./test-assertions.js";
import { getStateSnapshot } from "./test-selectors.js";
import {
  createCard,
  createGameWithNoState,
  createGameWithState,
  createSequenceRng,
  createTableau,
} from "./test-setup.js";

const TABLEAU: ReadonlyArray<TableauIndex> = [0, 1, 2, 3, 4, 5, 6];
const FOUNDATIONS: ReadonlyArray<FoundationIndex> = [0, 1, 2, 3];

describe("move results", () => {
  it("returns true for an applied move", () => {
    const game = Game.create({ rng: () => 0.5 });

    expect(game.draw()).toBe(true);
  });

  it("returns false and leaves state unchanged for an illegal move", () => {
    const game = createGameWithState({
      waste: [createCard("5", "hearts")],
      tableau: createTableau({ 0: [createCard("9", "spades")] }),
    });
    const beforeState = getStateSnapshot(game);

    expect(game.moveWasteToTableau(0)).toBe(false);
    expect(game.moveWasteToFoundation(0)).toBe(false);
    expect(getStateSnapshot(game)).toEqual(beforeState);
  });

  it("returns false when drawing with empty stock and waste", () => {
    expect(createGameWithNoState().draw()).toBe(false);
  });
});

describe("Game.undo", () => {
  it("returns false when there is nothing to undo", () => {
    const game = Game.create({ rng: () => 0.5 });

    expect(game.canUndo).toBe(false);
    expect(game.undo()).toBe(false);
  });

  it("reverts a draw", () => {
    const game = Game.create({ rng: () => 0.5 });
    const beforeState = getStateSnapshot(game);

    game.draw();
    expect(game.canUndo).toBe(true);
    expect(game.undo()).toBe(true);

    expect(getStateSnapshot(game)).toEqual(beforeState);
    expect(game.canUndo).toBe(false);
  });

  it("reverts a waste recycle and draw", () => {
    const game = Game.create({ rng: () => 0.5 });

    for (let drawIndex = 0; drawIndex < 8; drawIndex += 1) {
      game.draw();
    }

    const beforeRecycle = getStateSnapshot(game);
    game.draw();
    game.undo();

    expect(getStateSnapshot(game)).toEqual(beforeRecycle);
  });

  it("re-hides a tableau card that was revealed by the undone move", () => {
    const game = createGameWithState({
      tableau: createTableau({
        0: [createCard("2", "clubs", false), createCard("A", "hearts")],
      }),
    });
    const beforeState = getStateSnapshot(game);

    expect(game.moveTableauToFoundation(0, 0)).toBe(true);
    expect(game.tableau[0][0]?.faceUp).toBe(true);

    game.undo();

    expect(getStateSnapshot(game)).toEqual(beforeState);
    expect(game.tableau[0][0]?.faceUp).toBe(false);
  });

  it("does not record illegal moves in history", () => {
    const game = createGameWithState({
      waste: [createCard("5", "hearts")],
    });

    game.moveWasteToTableau(0);

    expect(game.canUndo).toBe(false);
  });

  it("undoes several moves in reverse order", () => {
    const game = Game.create({ rng: () => 0.5 });
    const snapshots = [getStateSnapshot(game)];

    for (let drawIndex = 0; drawIndex < 3; drawIndex += 1) {
      game.draw();
      snapshots.push(getStateSnapshot(game));
    }

    snapshots.pop();
    while (snapshots.length > 0) {
      game.undo();
      expect(getStateSnapshot(game)).toEqual(snapshots.pop());
    }
    expect(game.canUndo).toBe(false);
  });
});

describe("random play", () => {
  // Plays many random legal-or-illegal actions and checks invariants hold.
  it("conserves the deck and can undo back to the deal", () => {
    const rng = createSequenceRng(
      Array.from({ length: 997 }, (_, index) => ((index * 7919) % 997) / 997),
    );
    const game = Game.create({ rng });
    const dealtState = getStateSnapshot(game);
    let appliedMoves = 0;

    for (let step = 0; step < 2000; step += 1) {
      const pick = Math.floor(rng() * 6);
      const t = TABLEAU[Math.floor(rng() * 7)] ?? 0;
      const u = TABLEAU[Math.floor(rng() * 7)] ?? 0;
      const f = FOUNDATIONS[Math.floor(rng() * 4)] ?? 0;
      const moves = [
        () => game.draw(),
        () => game.moveWasteToTableau(t),
        () => game.moveWasteToFoundation(f),
        () => game.moveTableauToFoundation(t, f),
        () => game.moveTableauToTableau(t, u, 1 + Math.floor(rng() * 4)),
        () => game.moveFoundationToTableau(f, t),
      ];

      if (moves[pick]?.()) {
        appliedMoves += 1;
      }
      assertConservedUniqueDeck(game);
    }

    expect(appliedMoves).toBeGreaterThan(0);
    for (let undoIndex = 0; undoIndex < appliedMoves; undoIndex += 1) {
      expect(game.undo()).toBe(true);
    }
    expect(getStateSnapshot(game)).toEqual(dealtState);
  });
});

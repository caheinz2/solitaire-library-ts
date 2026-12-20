import { RecordingGame } from "../src/recording-game";
import { FREE_PASSES, POINTS } from "../src/scoring";

const snapshot = (game: RecordingGame) =>
  JSON.stringify({
    stock: game.stock,
    waste: game.waste,
    foundations: game.foundations,
    tableau: game.tableau,
  });

describe("RecordingGame", () => {
  it("logs only moves that were applied", () => {
    const game = RecordingGame.deal(42);

    expect(game.draw()).toBe(true);
    expect(game.moveFoundationToTableau(0, 0)).toBe(false);
    expect(game.log).toEqual([{ kind: "draw" }]);
  });

  it("drops undone moves from the log", () => {
    const game = RecordingGame.deal(42);
    game.draw();
    game.draw();

    expect(game.undo()).toBe(true);
    expect(game.log).toEqual([{ kind: "draw" }]);
    expect(RecordingGame.deal(42).undo()).toBe(false);
  });

  it("replays a log to the same board and undo history", () => {
    const game = RecordingGame.deal(7);
    for (let i = 0; i < 12; i += 1) game.draw();
    const replayed = RecordingGame.replay(7, game.log);

    expect(replayed).not.toBeNull();
    expect(snapshot(replayed!)).toBe(snapshot(game));
    while (game.undo()) {
      expect(replayed!.undo()).toBe(true);
      expect(snapshot(replayed!)).toBe(snapshot(game));
    }
    expect(replayed!.canUndo).toBe(false);
  });

  it("carries a score over to the same cards dealt again", () => {
    const carried = { points: 35, recycles: FREE_PASSES - 1 };
    const again = RecordingGame.deal(7, carried);

    expect(snapshot(again)).toBe(snapshot(RecordingGame.deal(7)));
    expect(again.log).toEqual([]);
    expect(again.canUndo).toBe(false);
    expect(again.score).toEqual(carried);

    // Scoring goes on from there: the first recycle already costs, as the
    // free passes were used up before the cards went back.
    while (again.score.recycles === carried.recycles) again.draw();
    expect(again.score).toEqual({ points: 35 + POINTS.recycle, recycles: FREE_PASSES });

    expect(RecordingGame.replay(7, again.log, carried)!.score).toEqual(again.score);
    while (again.undo());
    expect(again.score).toEqual(carried);
  });

  it("refuses a log with a move the deal doesn't allow", () => {
    expect(RecordingGame.replay(7, [{ kind: "foundationToTableau", from: 0, to: 0 }])).toBeNull();
  });
});

describe("RecordingGame replay with every kind of move", () => {
  it("rebuilds a game that used tableau, waste and foundation moves", () => {
    const game = RecordingGame.deal(1);
    // Play greedily for a while so the log holds a mix of move kinds.
    for (let step = 0; step < 300 && !game.isWon; step += 1) {
      const moved =
        ([0, 1, 2, 3] as const).some((f) => game.moveWasteToFoundation(f)) ||
        ([0, 1, 2, 3, 4, 5, 6] as const).some((t) =>
          ([0, 1, 2, 3] as const).some((f) => game.moveTableauToFoundation(t, f)),
        ) ||
        ([0, 1, 2, 3, 4, 5, 6] as const).some((t) => game.moveWasteToTableau(t));
      if (!moved) game.draw();
    }
    const kinds = new Set(game.log.map((move) => move.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(3);
    expect(snapshot(RecordingGame.replay(1, game.log)!)).toBe(snapshot(game));
  });

  it("returns null instead of throwing on a malformed move", () => {
    const bad = [{ kind: "tableauToTableau", from: 0, to: 99, count: 1 }] as never;
    expect(() => RecordingGame.replay(1, bad)).not.toThrow();
    expect(RecordingGame.replay(1, bad)).toBeNull();
  });
});

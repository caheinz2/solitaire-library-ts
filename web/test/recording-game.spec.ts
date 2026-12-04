import { RecordingGame } from "../src/recording-game";

const snapshot = (game: RecordingGame) =>
  JSON.stringify({ stock: game.stock, waste: game.waste, foundations: game.foundations, tableau: game.tableau });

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

  it("refuses a log with a move the deal doesn't allow", () => {
    expect(RecordingGame.replay(7, [{ kind: "foundationToTableau", from: 0, to: 0 }])).toBeNull();
  });
});

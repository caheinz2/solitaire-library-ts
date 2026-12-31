import { RecordingGame } from "../src/recording-game";
import { UndoGroups, takeBack } from "../src/undo-groups";
import { playUntilStuck } from "./simulated-player";

describe("UndoGroups", () => {
  it("undoes a player move together with the auto moves it set off", () => {
    const groups = new UndoGroups();
    groups.startPlayerMove();
    groups.addAutoMove();
    groups.addAutoMove();
    groups.closeAutoPlay();

    expect(groups.takeUndo()).toEqual({ coreMoves: 3, counted: true });
    expect(groups.canUndo).toBe(false);
  });

  it("undoes only the auto moves made so far when stopped mid-chain", () => {
    const groups = new UndoGroups();
    groups.startPlayerMove();
    groups.addAutoMove();
    groups.closeAutoPlay();

    expect(groups.takeUndo()?.coreMoves).toBe(2);
  });

  it("gives later auto moves to the newest player move", () => {
    const groups = new UndoGroups();
    groups.startPlayerMove();
    groups.addAutoMove();
    groups.closeAutoPlay();
    groups.startPlayerMove();
    groups.addAutoMove();

    expect(groups.takeUndo()?.coreMoves).toBe(2);
    expect(groups.takeUndo()?.coreMoves).toBe(2);
    expect(groups.takeUndo()).toBeNull();
  });

  it("never takes back the deal's own auto-play", () => {
    const groups = new UndoGroups();
    groups.startDeal();
    groups.addAutoMove();
    groups.closeAutoPlay();

    expect(groups.canUndo).toBe(false);
    expect(groups.takeUndo()).toBeNull();

    groups.startPlayerMove();
    expect(groups.takeUndo()).toEqual({ coreMoves: 1, counted: true });
    expect(groups.takeUndo()).toBeNull();
  });

  it("drops a deal group that never moved, so a player move undoes cleanly", () => {
    const groups = new UndoGroups();
    groups.startDeal();
    groups.closeAutoPlay(); // the player moved before the deal's auto-play ran
    groups.startPlayerMove();
    groups.addAutoMove(); // the aces then go up with the player's move

    expect(groups.takeUndo()).toEqual({ coreMoves: 2, counted: true });
    expect(groups.takeUndo()).toBeNull();
  });

  it("has nothing to undo when empty", () => {
    const groups = new UndoGroups();

    expect(groups.canUndo).toBe(false);
    expect(groups.takeUndo()).toBeNull();
  });
});

describe("UndoGroups serialisation", () => {
  it("restores the same stack from its JSON copy", () => {
    const groups = new UndoGroups();
    groups.startDeal();
    groups.addAutoMove();
    groups.closeAutoPlay();
    groups.startPlayerMove();
    const restored = new UndoGroups(
      JSON.parse(JSON.stringify(groups.toJSON())) as ReturnType<UndoGroups["toJSON"]>,
    );

    expect(restored.toJSON()).toEqual(groups.toJSON());
    expect(restored.takeUndo()).toEqual({ coreMoves: 1, counted: true });
    expect(restored.canUndo).toBe(false);
  });
});

describe("boundaries", () => {
  it("lists every position undo can reach, by core moves", () => {
    const groups = new UndoGroups([
      { coreMoves: 2, counted: false },
      { coreMoves: 1, counted: true },
      { coreMoves: 3, counted: true },
    ]);
    // Undo stops after the deal's own auto-play.
    expect(groups.boundaries()).toEqual([2, 3, 6]);
  });

  it("starts from the deal itself when nothing went up by itself", () => {
    expect(new UndoGroups([{ coreMoves: 2, counted: true }]).boundaries()).toEqual([0, 2]);
    expect(new UndoGroups().boundaries()).toEqual([0]);
  });
});

describe("takeBack", () => {
  // Everything a save keeps of a game, but for the clock and move count.
  const savedOf = (game: RecordingGame, groups: UndoGroups) => ({
    log: game.log,
    score: game.score,
    undoGroups: groups.toJSON(),
    board: [game.stock, game.waste, game.foundations, game.tableau],
  });

  it("going back many at once is the same as one at a time, and as a resumed save", () => {
    for (const times of [1, 7, 20]) {
      const atOnce = playUntilStuck(5)!;
      const oneByOne = playUntilStuck(5)!;
      const boundaries = atOnce.groups.boundaries();
      expect(boundaries.length).toBeGreaterThan(21);
      expect(takeBack(atOnce.game, atOnce.groups, times)).toBe(times);
      for (let press = 0; press < times; press += 1) takeBack(oneByOne.game, oneByOne.groups, 1);
      const saved = savedOf(atOnce.game, atOnce.groups);
      expect(saved).toEqual(savedOf(oneByOne.game, oneByOne.groups));
      expect(atOnce.game.log).toHaveLength(boundaries.at(-1 - times)!);
      const resumed = RecordingGame.replay(5, atOnce.game.log)!;
      expect(savedOf(resumed, new UndoGroups(saved.undoGroups))).toEqual(saved);
    }
  });

  it("stops where undo stops", () => {
    const { game, groups } = playUntilStuck(5)!;
    const [first, ...rest] = groups.boundaries();
    expect(takeBack(game, groups, 10_000)).toBe(rest.length);
    expect(game.log).toHaveLength(first!);
    expect(takeBack(game, groups, 1)).toBe(0);
  });
});

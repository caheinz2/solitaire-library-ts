import { UndoGroups } from "../src/undo-groups";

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

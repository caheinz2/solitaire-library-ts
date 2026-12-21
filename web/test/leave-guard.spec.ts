import { NEW_REPEAT_GUARD_MS, gameInProgress, repeatedNew } from "../src/leave-guard";

describe("gameInProgress", () => {
  it("is false for a fresh deal, before the first move", () => {
    expect(gameInProgress({ startedAt: null, finishedSeconds: null })).toBe(false);
  });

  it("is true once a move has started the clock", () => {
    expect(gameInProgress({ startedAt: 1200, finishedSeconds: null })).toBe(true);
  });

  it("is false once the game is won", () => {
    expect(gameInProgress({ startedAt: 1200, finishedSeconds: 95 })).toBe(false);
  });
});

describe("repeatedNew", () => {
  it("takes NEW when nothing has been dealt yet", () => {
    expect(repeatedNew(null, 0)).toBe(false);
  });

  it("ignores a NEW that comes straight after a deal", () => {
    expect(repeatedNew(1000, 1000)).toBe(true);
    expect(repeatedNew(1000, 1000 + NEW_REPEAT_GUARD_MS - 1)).toBe(true);
  });

  it("takes NEW once the guard has passed", () => {
    expect(repeatedNew(1000, 1000 + NEW_REPEAT_GUARD_MS)).toBe(false);
  });
});

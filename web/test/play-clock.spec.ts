import { clockNow, playedMs, resumedStart } from "../src/play-clock";

describe("play clock", () => {
  it("reads the current time while running and the pause time while paused", () => {
    expect(clockNow(null, 5000)).toBe(5000);
    expect(clockNow(3000, 5000)).toBe(3000);
  });

  it("has no play time before the first move", () => {
    expect(playedMs(null, null, 5000)).toBeNull();
    expect(playedMs(null, 3000, 5000)).toBeNull();
    expect(resumedStart(null, 3000, 5000)).toBeNull();
  });

  it("stops counting while paused", () => {
    expect(playedMs(1000, null, 4000)).toBe(3000);
    expect(playedMs(1000, 4000, 12000)).toBe(3000);
  });

  it("carries on from where it stopped, without the time away", () => {
    const start = resumedStart(1000, 4000, 12000);
    expect(start).toBe(9000);
    expect(playedMs(start, null, 12000)).toBe(3000);
    expect(playedMs(start, null, 13500)).toBe(4500);
  });

  it("starts from zero when the first move comes while paused", () => {
    // A move while hidden starts the clock at the pause time.
    const startedAt = clockNow(4000, 6000);
    expect(playedMs(startedAt, 4000, 6000)).toBe(0);
    expect(resumedStart(startedAt, 4000, 9000)).toBe(9000);
  });

  it("never reads negative or runs backwards", () => {
    expect(playedMs(5000, null, 4000)).toBe(0);
    expect(resumedStart(1000, 4000, 3000)).toBe(1000);
  });
});

import { elapsedSecondsAt, resumedStartedAt } from "../src/game-clock";

describe("elapsedSecondsAt", () => {
  it("reads 0 before the first move", () => {
    expect(elapsedSecondsAt({ startedAt: null, finishedSeconds: null }, 5000)).toBe(0);
  });

  it("counts whole seconds since the start", () => {
    expect(elapsedSecondsAt({ startedAt: 1000, finishedSeconds: null }, 63_999)).toBe(62);
  });

  it("stays at the winning time once won", () => {
    expect(elapsedSecondsAt({ startedAt: 1000, finishedSeconds: 62 }, 999_999)).toBe(62);
  });
});

describe("resumedStartedAt", () => {
  it("carries on from the winning time, not counting time on the win panel", () => {
    // Won at 62 s, then the win panel stays up for a minute before UNDO.
    const undoneAt = 1000 + 62_500 + 60_000;
    const clock = { startedAt: resumedStartedAt(62, undoneAt), finishedSeconds: null };
    expect(elapsedSecondsAt(clock, undoneAt)).toBe(62);
    expect(elapsedSecondsAt(clock, undoneAt + 999)).toBe(62);
    expect(elapsedSecondsAt(clock, undoneAt + 1000)).toBe(63);
  });

  it("resumes from zero for a win on the clock's first second", () => {
    const clock = { startedAt: resumedStartedAt(0, 500), finishedSeconds: null };
    expect(elapsedSecondsAt(clock, 500)).toBe(0);
  });
});

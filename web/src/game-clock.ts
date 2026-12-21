// The game clock: a start time on the performance.now() timeline, and the
// whole seconds it showed when the game was won (which stops it).
export type GameClock = Readonly<{
  startedAt: number | null;
  finishedSeconds: number | null;
}>;

// Whole seconds on the clock at `now`: frozen at the winning time once won.
export const elapsedSecondsAt = (clock: GameClock, now: number): number => {
  if (clock.finishedSeconds !== null) return clock.finishedSeconds;
  return clock.startedAt === null ? 0 : Math.floor((now - clock.startedAt) / 1000);
};

// The start time that makes a stopped clock run on from its winning time at
// `now`, for undoing a win. Keeping the old start time would count every
// second the win panel was up. Resuming from the whole seconds shown (not a
// finer figure) also works after a reload, where only those were saved.
export const resumedStartedAt = (finishedSeconds: number, now: number): number =>
  now - finishedSeconds * 1000;

// The play clock counts only while the game is on screen (issue #82). A
// session's clock is its start time on performance.now()'s timeline; while
// the game is hidden the clock reads the moment it was hidden, and on coming
// back the start moves later by the time away, so play time carries on from
// where it stopped, as it already does after the page is closed.

// The time the clock reads now: frozen at pausedAt while paused.
export const clockNow = (pausedAt: number | null, now: number): number => pausedAt ?? now;

// The clamps below are guards: performance.now() never runs backwards, but a
// stale pause or start time must still never show negative play time.

// Play time so far, or null if the clock hasn't started.
export const playedMs = (
  startedAt: number | null,
  pausedAt: number | null,
  now: number,
): number | null => (startedAt === null ? null : Math.max(0, clockNow(pausedAt, now) - startedAt));

// The start time after a pause from pausedAt to now, so the time away doesn't count.
export const resumedStart = (
  startedAt: number | null,
  pausedAt: number,
  now: number,
): number | null => (startedAt === null ? null : startedAt + Math.max(0, now - pausedAt));

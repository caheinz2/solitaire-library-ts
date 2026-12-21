// NEW, or a link to another deal, ends the current game for good: its moves
// can't be brought back (issue #86). So both ask first while the game is in
// progress, and NEW ignores a second tap that comes too soon after a deal.

// How soon after a deal another NEW counts as the same tap repeated. A double
// tap is well inside this; dealing again on purpose takes longer.
export const NEW_REPEAT_GUARD_MS = 500;

// A game is in progress from its first move until it is won. Undoing a win
// puts it back in progress. A fresh deal has nothing to lose, so NEW
// doesn't ask about it.
export const gameInProgress = (
  game: Readonly<{ startedAt: number | null; finishedSeconds: number | null }>,
): boolean => game.startedAt !== null && game.finishedSeconds === null;

// Whether a NEW at `now` is the earlier one repeated, so ignored.
export const repeatedNew = (lastDealAt: number | null, now: number): boolean =>
  lastDealAt !== null && now - lastDealAt < NEW_REPEAT_GUARD_MS;

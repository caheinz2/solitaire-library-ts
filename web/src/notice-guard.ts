// A notice that pops up over the board can land under a finger that was
// already on its way to a card. For a moment after it appears, its buttons
// ignore taps, so a tap meant for the board can't press START OVER or NEW
// (neither can be undone; issue #81).

export const NOTICE_TAP_GUARD_MS = 400;

// When the notice came on screen: kept while it stays up, cleared once it
// goes, so each appearance starts the guard afresh.
export const noticeShownSince = (
  previous: number | null,
  shown: boolean,
  now: number,
): number | null => (shown ? (previous ?? now) : null);

// Whether the notice's buttons answer taps yet.
export const noticeTapsReady = (shownSince: number | null, now: number): boolean =>
  shownSince !== null && now - shownSince >= NOTICE_TAP_GUARD_MS;

// The YOU WIN! panel waits for the last card to land: the game is won as soon
// as the final move is made, while that card (often several kings in a row)
// is still sliding up to its foundation (issue #85). Once the panel is up it
// stays, even if a resize sets cards moving again, and it goes only when the
// game stops being won (an undo or a new deal).
export const winShownSince = (
  previous: number | null,
  won: boolean,
  cardsAtRest: boolean,
  now: number,
): number | null => {
  if (!won) return null;
  if (previous !== null) return previous;
  return cardsAtRest ? now : null;
};

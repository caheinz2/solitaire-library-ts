import { gameInProgress } from "../leave-guard";
import type { SavedGame } from "./game-store";

// What to do at startup: resume the saved game, deal a new one (the URL's
// deal number, or a random one), or resume it and ask before taking a link to
// another deal (issue #86). No deal number, or the save's own number after a
// refresh, resumes. A link to a different deal replaces a save that has
// nothing to lose, and asks first about one that is in progress.
export type StartupPlan = "resume" | "deal" | "askToLeave";

export const startupPlan = (saved: SavedGame | null, linkedSeed: number | null): StartupPlan => {
  if (saved === null) return "deal";
  if (linkedSeed === null || linkedSeed === saved.seed) return "resume";
  // The saved play time is null exactly while the session's startedAt is.
  const inProgress = gameInProgress({
    startedAt: saved.elapsedMs,
    finishedSeconds: saved.finishedSeconds,
  });
  return inProgress ? "askToLeave" : "deal";
};

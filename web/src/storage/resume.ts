import type { SavedGame } from "./game-store";

// What to do at startup: resume the saved game, or deal a new one (the URL's
// deal number, or a random one). A link to a different deal wins over the
// save; no deal number, or the save's own number after a refresh, resumes.
export const shouldResume = (saved: SavedGame | null, linkedSeed: number | null): boolean =>
  saved !== null && (linkedSeed === null || linkedSeed === saved.seed);

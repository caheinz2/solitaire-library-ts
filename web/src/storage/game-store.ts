import type { CoreMove } from "../recording-game";
import type { MoveScore } from "../scoring";
import type { Stats } from "../stats";
import type { UndoGroup } from "../undo-groups";

// Everything needed to resume a game exactly where it was left.
export type SavedGame = Readonly<{
  version: 1;
  seed: number;
  log: ReadonlyArray<CoreMove>;
  // The score before the log's first move: zero unless START OVER carried one
  // over. Saves from before issue #67 don't have it.
  startScore?: MoveScore;
  moves: number;
  // Play time so far; null until the first player move starts the clock.
  elapsedMs: number | null;
  finishedSeconds: number | null;
  winRecorded: boolean;
  // Whether auto-play was mid-chain, so a refresh finishes it (and only then).
  autoPlaying: boolean;
  undoGroups: ReadonlyArray<UndoGroup>;
  heldBack: ReadonlyArray<string>;
  // The game's id in the usage log, from its logged start until its logged
  // outcome (see Session.usageId). Saves from before issue #69 don't have it.
  usageId?: string | null;
}>;

// Where games and stats are kept. The app only talks to this interface, so
// localStorage can later be swapped for (or mirrored to) a server or DB.
// Methods are async for that reason, even though localStorage is not.
//
// The game may be open in several tabs at once (issue #84), each with its own
// game but one set of stats.
export type GameStore = {
  // This tab's own game if it has saved one (it is being refreshed), else
  // the game any tab saved last.
  loadGame(): Promise<SavedGame | null>;
  saveGame(game: SavedGame): Promise<void>;
  // Drops the game loadGame returns, as one that can't be restored.
  clearGame(): Promise<void>;
  loadStats(): Promise<Stats>;
  // Applies `change` to the stats as stored now, not to a copy read earlier,
  // so another tab's changes in between aren't lost. Resolves to the result.
  updateStats(change: (stats: Stats) => Stats): Promise<Stats>;
};

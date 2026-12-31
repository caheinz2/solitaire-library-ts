// Games by a simulated player, for tests that need a real way to get stuck:
// sensible but careless play, with the app's auto-play after every move.

import { autoFoundationStep } from "../src/moves";
import { hintMoves, playMove } from "../src/hints";
import type { BoardView } from "../src/layout";
import { RecordingGame } from "../src/recording-game";
import { mulberry32 } from "../src/rng";
import { UndoGroups } from "../src/undo-groups";

export type PlayedGame = Readonly<{ game: RecordingGame; groups: UndoGroups }>;

const viewOf = ({ stock, waste, foundations, tableau }: RecordingGame): BoardView => ({
  stock,
  waste,
  foundations,
  tableau,
});

// Null if the game is won, or still going after `maxMoves`. `care` is how
// often the player makes the move HINT would show, and not just any useful one.
export const playUntilStuck = (seed: number, care = 0.6, maxMoves = 400): PlayedGame | null => {
  const game = RecordingGame.deal(seed);
  const groups = new UndoGroups();
  const random = mulberry32(seed + 1_000_000);
  const autoPlay = (): void => {
    while (autoFoundationStep(game, viewOf(game), () => false)) groups.addAutoMove();
    groups.closeAutoPlay();
  };
  groups.startDeal();
  autoPlay();
  for (let move = 0; move < maxMoves && !game.isWon; move += 1) {
    if (game.isStuck) return { game, groups };
    const moves = hintMoves(game.usefulMoves(), viewOf(game), new Set());
    const pick = random() < care ? 0 : Math.floor(random() * moves.length);
    if (!playMove(game, moves[pick]!)) throw new Error("simulated player: illegal move");
    groups.startPlayerMove();
    autoPlay();
  }
  return null;
};

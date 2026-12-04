import type { Foundations, Stock, Tableau, Waste } from "@caheinz2/solitaire-core";
import type { CoreMove } from "./recording-game";

// Classic Windows "Standard" Klondike scoring (decided in issue #17):
//   waste → tableau +5, waste/tableau → foundation +10,
//   a tableau card turned face up +5, foundation → tableau −15,
//   draw-3 recycle −20 for each pass after the third,
//   timed: −2 per 10 seconds, and a win bonus of 700,000 ÷ seconds (≥ 30 s).
// The score never goes below 0.

export const POINTS = {
  wasteToTableau: 5,
  toFoundation: 10,
  turnOver: 5,
  foundationToTableau: -15,
  recycle: -20,
} as const;

// Passes through the stock that cost nothing. Recycling starts a new pass, so
// recycles 1 and 2 (passes 2 and 3) are free and recycle 3 (pass 4) costs.
export const FREE_PASSES = 3;

const TIME_STEP_SECONDS = 10;
const TIME_STEP_POINTS = 2;
const BONUS_NUMERATOR = 700_000;
const BONUS_MIN_SECONDS = 30;

export type ScoreBoard = Readonly<{
  stock: Stock;
  waste: Waste;
  foundations: Foundations;
  tableau: Tableau;
}>;

// The running score after some moves: points so far (already clamped at 0)
// and how many times the waste has gone back to the stock.
export type MoveScore = Readonly<{ points: number; recycles: number }>;

export const START_SCORE: MoveScore = { points: 0, recycles: 0 };

const faceDownCount = (tableau: Tableau): number =>
  tableau.reduce((sum, pile) => sum + pile.filter((card) => !card.faceUp).length, 0);

// The score after `move` took the board from `before` to `after`.
export const scoreMove = (
  score: MoveScore,
  move: CoreMove,
  before: ScoreBoard,
  after: ScoreBoard,
): MoveScore => {
  let delta = 0;
  let recycles = score.recycles;
  switch (move.kind) {
    case "draw":
      // A draw from an empty stock first turns the waste back over.
      if (before.stock.length === 0) {
        recycles += 1;
        if (recycles >= FREE_PASSES) delta += POINTS.recycle;
      }
      break;
    case "wasteToTableau":
      delta += POINTS.wasteToTableau;
      break;
    case "wasteToFoundation":
    case "tableauToFoundation":
      delta += POINTS.toFoundation;
      break;
    case "foundationToTableau":
      delta += POINTS.foundationToTableau;
      break;
    case "tableauToTableau":
      break;
  }
  // Face-down cards never move, so any that disappeared were turned over.
  delta += POINTS.turnOver * (faceDownCount(before.tableau) - faceDownCount(after.tableau));
  return { points: Math.max(0, score.points + delta), recycles };
};

export const timePenalty = (seconds: number): number =>
  TIME_STEP_POINTS * Math.floor(seconds / TIME_STEP_SECONDS);

export const winBonus = (seconds: number): number =>
  seconds < BONUS_MIN_SECONDS ? 0 : Math.floor(BONUS_NUMERATOR / seconds);

// The score shown while playing: the move score less the whole time penalty
// so far, floored at 0. Windows takes the penalty off the running score as
// it goes (so it soaks into a 0 floor); doing that here would mean saving a
// timestamp with every move. The difference: once the penalty outgrows the
// move score, new points stay hidden until they catch up with it.
export const displayScore = (points: number, seconds: number): number =>
  Math.max(0, points - timePenalty(seconds));

// The final score of a won game.
export const finalScore = (points: number, seconds: number): number =>
  displayScore(points, seconds) + winBonus(seconds);

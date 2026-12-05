import type { Card, Foundations, Tableau } from "@caheinz2/solitaire-core";
import { RecordingGame } from "../src/recording-game";
import type { CoreMove } from "../src/recording-game";
import {
  START_SCORE,
  displayScore,
  finalScore,
  scoreMove,
  timePenalty,
  winBonus,
} from "../src/scoring";
import type { MoveScore, ScoreBoard } from "../src/scoring";

const card = (faceUp: boolean): Card => ({ suit: "hearts", rank: "5", faceUp });
const emptyFoundations = (): Foundations => [
  { suit: null, cards: [] },
  { suit: null, cards: [] },
  { suit: null, cards: [] },
  { suit: null, cards: [] },
];
// A board whose tableau has `faceDown` face-down cards in pile 0.
const board = (faceDown: number, stock = 1): ScoreBoard => ({
  stock: Array.from({ length: stock }, () => card(false)),
  waste: [card(true)],
  foundations: emptyFoundations(),
  tableau: [Array.from({ length: faceDown }, () => card(false)), [], [], [], [], [], []] as Tableau,
});

const score = (points: number, recycles = 0): MoveScore => ({ points, recycles });
const points = (move: CoreMove, before = board(0), after = board(0), from = score(100)): number =>
  scoreMove(from, move, before, after).points - from.points;

describe("scoreMove", () => {
  it("scores each kind of move", () => {
    expect(points({ kind: "wasteToTableau", to: 0 })).toBe(5);
    expect(points({ kind: "wasteToFoundation", to: 0 })).toBe(10);
    expect(points({ kind: "tableauToFoundation", from: 0, to: 0 })).toBe(10);
    expect(points({ kind: "foundationToTableau", from: 0, to: 0 })).toBe(-15);
    expect(points({ kind: "tableauToTableau", from: 0, to: 1, count: 1 })).toBe(0);
    expect(points({ kind: "draw" })).toBe(0);
  });

  it("adds 5 for a tableau card turned face up", () => {
    expect(points({ kind: "tableauToTableau", from: 0, to: 1, count: 1 }, board(3), board(2))).toBe(
      5,
    );
    expect(points({ kind: "tableauToFoundation", from: 0, to: 0 }, board(3), board(2))).toBe(15);
  });

  it("charges 20 per recycle from the fourth pass on", () => {
    const recycle = (from: MoveScore) =>
      scoreMove(from, { kind: "draw" }, board(0, 0), board(0, 21));
    expect(recycle(score(100, 0))).toEqual(score(100, 1));
    expect(recycle(score(100, 1))).toEqual(score(100, 2));
    expect(recycle(score(100, 2))).toEqual(score(80, 3));
    expect(recycle(score(80, 3))).toEqual(score(60, 4));
    // An ordinary draw is not a recycle.
    expect(scoreMove(score(100, 2), { kind: "draw" }, board(0, 3), board(0, 0))).toEqual(
      score(100, 2),
    );
  });

  it("never goes below zero", () => {
    expect(
      scoreMove(score(10), { kind: "foundationToTableau", from: 0, to: 0 }, board(0), board(0)),
    ).toEqual(score(0));
  });
});

describe("time penalty and win bonus", () => {
  it("takes 2 points per full 10 seconds, never below zero", () => {
    expect(timePenalty(9)).toBe(0);
    expect(timePenalty(10)).toBe(2);
    expect(timePenalty(125)).toBe(24);
    expect(displayScore(100, 125)).toBe(76);
    expect(displayScore(10, 600)).toBe(0);
  });

  it("gives 700,000 / seconds for a win of 30 seconds or more", () => {
    expect(winBonus(0)).toBe(0);
    expect(winBonus(29)).toBe(0);
    expect(winBonus(30)).toBe(23333);
    expect(winBonus(300)).toBe(2333);
    expect(finalScore(500, 300)).toBe(500 - 60 + 2333);
  });
});

describe("RecordingGame score", () => {
  // Plays greedily: foundations first, then waste to tableau, else draw.
  const play = (game: RecordingGame, steps: number): void => {
    for (let step = 0; step < steps && !game.isWon; step += 1) {
      const moved =
        ([0, 1, 2, 3] as const).some((f) => game.moveWasteToFoundation(f)) ||
        ([0, 1, 2, 3, 4, 5, 6] as const).some((t) =>
          ([0, 1, 2, 3] as const).some((f) => game.moveTableauToFoundation(t, f)),
        ) ||
        ([0, 1, 2, 3, 4, 5, 6] as const).some((t) => game.moveWasteToTableau(t));
      if (!moved) game.draw();
    }
  };

  it("starts at zero and scores applied moves only", () => {
    const game = RecordingGame.deal(1);
    expect(game.score).toEqual(START_SCORE);
    game.moveFoundationToTableau(0, 0);
    expect(game.score).toEqual(START_SCORE);
    // Seed 1 opens with tableau-to-foundation moves that turn cards over.
    play(game, 1);
    expect(game.score).toEqual({ points: 15, recycles: 0 });
  });

  it("restores the exact previous score on undo", () => {
    const game = RecordingGame.deal(1);
    const history: MoveScore[] = [game.score];
    for (let i = 0; i < 150; i += 1) {
      const length = game.log.length;
      play(game, 1);
      // Keep history in step with the log, even if a step applied nothing.
      if (game.log.length > length) history.push(game.score);
    }
    history.pop();
    while (game.undo()) expect(game.score).toEqual(history.pop());
    expect(game.score).toEqual(START_SCORE);
  });

  it("rebuilds the score when a save is replayed", () => {
    const game = RecordingGame.deal(1);
    play(game, 250);
    expect(game.score.recycles).toBeGreaterThan(0);
    expect(RecordingGame.replay(1, game.log)!.score).toEqual(game.score);
  });
});

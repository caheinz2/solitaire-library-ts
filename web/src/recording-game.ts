import { Game } from "@caheinz2/solitaire-core";
import type {
  FoundationIndex,
  Foundations,
  Move,
  Stock,
  Tableau,
  TableauIndex,
  Waste,
} from "@caheinz2/solitaire-core";
import { mulberry32 } from "./rng";
import { START_SCORE, scoreMove } from "./scoring";
import type { MoveScore, ScoreBoard } from "./scoring";

// One applied core move. A saved game is its seed plus this log, so the log
// stays small and replaying it rebuilds the board and the undo history.
export type CoreMove =
  | Readonly<{ kind: "draw" }>
  | Readonly<{ kind: "wasteToTableau"; to: TableauIndex }>
  | Readonly<{ kind: "wasteToFoundation"; to: FoundationIndex }>
  | Readonly<{ kind: "tableauToTableau"; from: TableauIndex; to: TableauIndex; count: number }>
  | Readonly<{ kind: "tableauToFoundation"; from: TableauIndex; to: FoundationIndex }>
  | Readonly<{ kind: "foundationToTableau"; from: FoundationIndex; to: TableauIndex }>;

// The core game for deal number `seed`, as first dealt.
export const dealGame = (seed: number): Game => Game.create({ rng: mulberry32(seed) });

// A core Game that remembers the moves applied to it (undone moves are
// dropped), with the same move methods so the rest of the app is unchanged.
// It also keeps the score after each move, so undo restores the exact score
// before the move and replaying a save rebuilds it.
export class RecordingGame {
  private readonly moveLog: CoreMove[] = [];
  private readonly scores: MoveScore[] = [];

  private constructor(
    private readonly game: Game,
    // The score before the first move: START OVER deals the cards again
    // without resetting it (issue #67).
    readonly startScore: MoveScore,
  ) {}

  static deal(seed: number, startScore: MoveScore = START_SCORE): RecordingGame {
    return new RecordingGame(dealGame(seed), startScore);
  }

  // Re-deals `seed` and replays `log`. Returns null if any move is rejected
  // (for example a save from an older version with different rules).
  static replay(
    seed: number,
    log: ReadonlyArray<CoreMove>,
    startScore: MoveScore = START_SCORE,
  ): RecordingGame | null {
    const game = RecordingGame.deal(seed, startScore);
    try {
      return log.every((move) => game.apply(move)) ? game : null;
    } catch {
      // Core can throw on malformed moves (e.g. a pile index out of range).
      return null;
    }
  }

  get log(): ReadonlyArray<CoreMove> {
    return this.moveLog;
  }

  // Points from moves so far (before the time penalty or win bonus).
  get score(): MoveScore {
    return this.scores.at(-1) ?? this.startScore;
  }

  get stock(): Stock {
    return this.game.stock;
  }

  get waste(): Waste {
    return this.game.waste;
  }

  get foundations(): Foundations {
    return this.game.foundations;
  }

  get tableau(): Tableau {
    return this.game.tableau;
  }

  get isWon(): boolean {
    return this.game.isWon;
  }

  get canUndo(): boolean {
    return this.game.canUndo;
  }

  get isStuck(): boolean {
    return this.game.isStuck;
  }

  usefulMoves(): Move[] {
    return this.game.usefulMoves();
  }

  undo(): boolean {
    if (!this.game.undo()) return false;
    this.moveLog.pop();
    this.scores.pop();
    return true;
  }

  draw(): boolean {
    return this.apply({ kind: "draw" });
  }

  moveWasteToTableau(to: TableauIndex): boolean {
    return this.apply({ kind: "wasteToTableau", to });
  }

  moveWasteToFoundation(to: FoundationIndex): boolean {
    return this.apply({ kind: "wasteToFoundation", to });
  }

  moveTableauToTableau(from: TableauIndex, to: TableauIndex, count: number): boolean {
    return this.apply({ kind: "tableauToTableau", from, to, count });
  }

  moveTableauToFoundation(from: TableauIndex, to: FoundationIndex): boolean {
    return this.apply({ kind: "tableauToFoundation", from, to });
  }

  moveFoundationToTableau(from: FoundationIndex, to: TableauIndex): boolean {
    return this.apply({ kind: "foundationToTableau", from, to });
  }

  private apply(move: CoreMove): boolean {
    const before = this.snapshot();
    const applied = this.run(move);
    if (applied) {
      this.moveLog.push(move);
      this.scores.push(scoreMove(this.score, move, before, this.snapshot()));
    }
    return applied;
  }

  private snapshot(): ScoreBoard {
    return {
      stock: this.game.stock,
      waste: this.game.waste,
      foundations: this.game.foundations,
      tableau: this.game.tableau,
    };
  }

  private run(move: CoreMove): boolean {
    switch (move.kind) {
      case "draw":
        return this.game.draw();
      case "wasteToTableau":
        return this.game.moveWasteToTableau(move.to);
      case "wasteToFoundation":
        return this.game.moveWasteToFoundation(move.to);
      case "tableauToTableau":
        return this.game.moveTableauToTableau(move.from, move.to, move.count);
      case "tableauToFoundation":
        return this.game.moveTableauToFoundation(move.from, move.to);
      case "foundationToTableau":
        return this.game.moveFoundationToTableau(move.from, move.to);
    }
  }
}

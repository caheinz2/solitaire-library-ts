import type {
  FoundationIndex,
  Foundations,
  GameState,
  Stock,
  TableauIndex,
  Tableau,
  Waste,
} from "./types/state.js";
import type { Move } from "./types/moves.js";
import type { DealSolver, SolveOptions, SolveVerdict } from "./types/solver.js";
import { createOrderedDeck, shuffleDeck } from "./deck.js";
import { dealInitialState } from "./moves/deal-initial-state.js";
import { drawCards } from "./moves/draw-cards.js";
import { moveFoundationCardToTableau } from "./moves/move-foundation-to-tableau.js";
import { moveTableauCardToFoundation } from "./moves/move-tableau-to-foundation.js";
import { moveTableauCardsToTableau } from "./moves/move-tableau-to-tableau.js";
import { moveWasteCardToFoundation } from "./moves/move-waste-to-foundation.js";
import { moveWasteCardToTableau } from "./moves/move-waste-to-tableau.js";
import { DEFAULT_MAX_NODES, DealSearch } from "./solver.js";
import { isStuck, usefulMoves } from "./useful-moves.js";
import { areFoundationsComplete } from "./utils/foundation-ops.js";
import { copyStack } from "./utils/stack-ops.js";
import { areStatesEqual, copyFoundations, copyState, copyTableau } from "./utils/state-ops.js";

export type CreateGameOptions = Readonly<{
  rng?: () => number;
}>;

export class Game {
  private gameState: GameState;
  private readonly history: GameState[] = [];

  private constructor(state: GameState) {
    this.gameState = state;
  }

  public static create(options: CreateGameOptions = {}): Game {
    const rng = options.rng ?? Math.random;
    const orderedDeck = createOrderedDeck();
    const shuffledDeck = shuffleDeck(orderedDeck, rng);
    const initialState = dealInitialState(shuffledDeck);

    return new Game(initialState);
  }

  public get stock(): Stock {
    return copyStack(this.gameState.stock);
  }

  public get waste(): Waste {
    return copyStack(this.gameState.waste);
  }

  public get foundations(): Foundations {
    return copyFoundations(this.gameState.foundations);
  }

  public get tableau(): Tableau {
    return copyTableau(this.gameState.tableau);
  }

  public get isWon(): boolean {
    return areFoundationsComplete(this.gameState.foundations);
  }

  // True when no chain of moves, however long, can turn a card over, play a
  // card from the stock or waste, or win. A won game is not stuck.
  public get isStuck(): boolean {
    return isStuck(this.gameState);
  }

  // Moves toward the nearest progress, best first: moves to a foundation, then
  // tableau moves that turn a card over, then building moves, and drawing
  // last. Any other card that can go up is listed too, unless that would end
  // the game. Moves that only shuffle cards around are left out, and the list
  // is empty when the game is stuck. Reads the game without changing it, and
  // judges this position alone: a card just pulled down from a foundation is
  // listed going straight back up.
  public usefulMoves(): Move[] {
    return usefulMoves(this.gameState);
  }

  // A search for a way to win from this position, run in slices with step().
  // It knows where the face-down cards are, so "winnable" means some sequence
  // of moves wins, not that a player could have found it without peeking.
  // The search works on a copy: later moves don't affect it.
  public createSolver(options: SolveOptions = {}): DealSolver {
    return new DealSearch(this.gameState, options.maxNodes ?? DEFAULT_MAX_NODES);
  }

  // Runs a whole search from this position at once. See createSolver.
  public solve(options: SolveOptions = {}): SolveVerdict {
    // An unlimited slice always ends with a verdict.
    return this.createSolver(options).step(Number.POSITIVE_INFINITY) ?? "unknown";
  }

  // True when there is at least one applied move that undo() can revert.
  public get canUndo(): boolean {
    return this.history.length > 0;
  }

  // Reverts the most recent successful move. Returns false if there is none.
  public undo(): boolean {
    const previousState = this.history.pop();

    if (!previousState) {
      return false;
    }

    this.gameState = previousState;
    return true;
  }

  public debugString(): string {
    return JSON.stringify(
      {
        stock: this.stock,
        waste: this.waste,
        foundations: this.foundations,
        tableau: this.tableau,
      },
      null,
      2,
    );
  }

  // Draws 3 cards from stock to waste, recycling the waste when stock is empty.
  // Every move method returns true if the move was applied, false if it was
  // illegal (in which case state is unchanged).
  public draw(): boolean {
    return this.applyMove((state) => drawCards(state));
  }

  // Moves the top waste card to a tableau pile.
  public moveWasteToTableau(tableauIndex: TableauIndex): boolean {
    return this.applyMove((state) => moveWasteCardToTableau(state, tableauIndex));
  }

  // Moves the top waste card to a foundation pile.
  public moveWasteToFoundation(foundationIndex: FoundationIndex): boolean {
    return this.applyMove((state) => moveWasteCardToFoundation(state, foundationIndex));
  }

  // Moves the top foundation card to a tableau pile.
  public moveFoundationToTableau(
    foundationIndex: FoundationIndex,
    tableauIndex: TableauIndex,
  ): boolean {
    return this.applyMove((state) =>
      moveFoundationCardToTableau(state, foundationIndex, tableauIndex),
    );
  }

  // Moves the top `count` face-up cards from one tableau pile to another.
  public moveTableauToTableau(from: TableauIndex, to: TableauIndex, count = 1): boolean {
    return this.applyMove((state) => moveTableauCardsToTableau(state, from, to, count));
  }

  // Moves the top card from a tableau pile to a foundation pile.
  public moveTableauToFoundation(
    tableauIndex: TableauIndex,
    foundationIndex: FoundationIndex,
  ): boolean {
    return this.applyMove((state) =>
      moveTableauCardToFoundation(state, tableauIndex, foundationIndex),
    );
  }

  // Runs a move against a copy of the state. Invalid moves leave the state
  // untouched and record no history, so every history entry is undoable.
  private applyMove(move: (state: GameState) => GameState): boolean {
    const previousState = copyState(this.gameState);
    const nextState = move(copyState(this.gameState));

    if (areStatesEqual(previousState, nextState)) {
      return false;
    }

    this.history.push(previousState);
    this.gameState = nextState;
    return true;
  }
}

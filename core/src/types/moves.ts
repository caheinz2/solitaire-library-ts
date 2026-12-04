import type { FoundationIndex, GameState, TableauIndex } from "./state.js";

export type MoveHandler<TArgs extends ReadonlyArray<unknown> = []> = (
  state: GameState,
  ...args: TArgs
) => GameState;

// One player action, mirroring the Game move methods. Used by rule queries
// such as Game.usefulMoves() to describe moves without applying them.
export type Move =
  | Readonly<{ kind: "draw" }>
  | Readonly<{ kind: "wasteToTableau"; tableauIndex: TableauIndex }>
  | Readonly<{ kind: "wasteToFoundation"; foundationIndex: FoundationIndex }>
  | Readonly<{
      kind: "tableauToTableau";
      from: TableauIndex;
      to: TableauIndex;
      count: number;
    }>
  | Readonly<{
      kind: "tableauToFoundation";
      tableauIndex: TableauIndex;
      foundationIndex: FoundationIndex;
    }>
  | Readonly<{
      kind: "foundationToTableau";
      foundationIndex: FoundationIndex;
      tableauIndex: TableauIndex;
    }>;

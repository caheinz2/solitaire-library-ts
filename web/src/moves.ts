import type {
  Card,
  FoundationIndex,
  Game,
  TableauIndex,
} from "@caheinz2/solitaire-core";
import type { BoardView, CardLocation } from "./layout";

export type GameActions = Pick<
  Game,
  | "moveWasteToTableau"
  | "moveWasteToFoundation"
  | "moveTableauToTableau"
  | "moveTableauToFoundation"
  | "moveFoundationToTableau"
>;

export type MoveSource =
  | Readonly<{ kind: "waste" }>
  | Readonly<{ kind: "foundation"; foundationIndex: FoundationIndex }>
  | Readonly<{ kind: "tableau"; tableauIndex: TableauIndex; count: number }>;

export type MoveTarget =
  | Readonly<{ kind: "foundation"; foundationIndex: FoundationIndex }>
  | Readonly<{ kind: "tableau"; tableauIndex: TableauIndex }>;

const FOUNDATION_INDICES: ReadonlyArray<FoundationIndex> = [0, 1, 2, 3];
const TABLEAU_INDICES: ReadonlyArray<TableauIndex> = [0, 1, 2, 3, 4, 5, 6];

// Which cards, if any, the player picks up by grabbing a card.
export const sourceForLocation = (
  location: CardLocation,
  board: BoardView,
): MoveSource | null => {
  switch (location.kind) {
    case "waste":
      return location.index === board.waste.length - 1
        ? { kind: "waste" }
        : null;
    case "foundation":
      return location.index ===
        board.foundations[location.foundationIndex].cards.length - 1
        ? { kind: "foundation", foundationIndex: location.foundationIndex }
        : null;
    case "tableau": {
      const pile = board.tableau[location.tableauIndex];
      return pile[location.index]?.faceUp
        ? {
            kind: "tableau",
            tableauIndex: location.tableauIndex,
            count: pile.length - location.index,
          }
        : null;
    }
    case "stock":
      return null;
  }
};

export const applyMove = (
  game: GameActions,
  source: MoveSource,
  target: MoveTarget,
): boolean => {
  if (target.kind === "foundation") {
    if (source.kind === "waste") {
      return game.moveWasteToFoundation(target.foundationIndex);
    }
    if (source.kind === "tableau" && source.count === 1) {
      return game.moveTableauToFoundation(
        source.tableauIndex,
        target.foundationIndex,
      );
    }
    return false;
  }

  if (source.kind === "waste") {
    return game.moveWasteToTableau(target.tableauIndex);
  }
  if (source.kind === "foundation") {
    return game.moveFoundationToTableau(
      source.foundationIndex,
      target.tableauIndex,
    );
  }
  if (source.tableauIndex === target.tableauIndex) {
    return false;
  }
  return game.moveTableauToTableau(
    source.tableauIndex,
    target.tableauIndex,
    source.count,
  );
};

// Tap-to-play: foundations first, then tableau piles, preferring piles
// that already hold cards so kings aren't shuffled between empty spots.
export const smartTargets = (
  source: MoveSource,
  board: BoardView,
): ReadonlyArray<MoveTarget> => {
  const foundationTargets: MoveTarget[] =
    source.kind === "foundation"
      ? []
      : FOUNDATION_INDICES.map((foundationIndex) => ({
          kind: "foundation",
          foundationIndex,
        }));
  const sourcePile = source.kind === "tableau" ? source.tableauIndex : -1;
  const tableauTargets = TABLEAU_INDICES.filter(
    (tableauIndex) => tableauIndex !== sourcePile,
  )
    .sort(
      (a, b) =>
        Number(board.tableau[a].length === 0) -
        Number(board.tableau[b].length === 0),
    )
    .map((tableauIndex): MoveTarget => ({ kind: "tableau", tableauIndex }));

  // A king that already sits at the base of its pile has nowhere better to go.
  if (
    source.kind === "tableau" &&
    board.tableau[source.tableauIndex].length === source.count
  ) {
    return [
      ...foundationTargets,
      ...tableauTargets.filter(
        (target) =>
          target.kind === "tableau" &&
          board.tableau[target.tableauIndex].length > 0,
      ),
    ];
  }

  return [...foundationTargets, ...tableauTargets];
};

export const tryTargets = (
  game: GameActions,
  source: MoveSource,
  targets: ReadonlyArray<MoveTarget>,
): MoveTarget | null =>
  targets.find((target) => applyMove(game, source, target)) ?? null;

const RANK_ORDER: ReadonlyArray<Card["rank"]> = [
  "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K",
];

// Auto-play: send one card that can go to a foundation there, lowest rank
// first (waste before tableau on ties), passing over cards `skip` rejects.
// Returns false when nothing can go.
// Repeating it until false sends every playable card up, which also finishes
// the game once everything is face up.
export const autoFoundationStep = (
  game: GameActions,
  board: BoardView,
  skip: (card: Card) => boolean = () => false,
): boolean => {
  const candidates: { rank: number; play: () => boolean }[] = [];
  const wasteTop = board.waste.at(-1);
  if (wasteTop && !skip(wasteTop)) {
    candidates.push({
      rank: RANK_ORDER.indexOf(wasteTop.rank),
      play: () =>
        FOUNDATION_INDICES.some((foundationIndex) =>
          game.moveWasteToFoundation(foundationIndex),
        ),
    });
  }
  for (const tableauIndex of TABLEAU_INDICES) {
    const top = board.tableau[tableauIndex].at(-1);
    if (!top?.faceUp || skip(top)) continue;
    candidates.push({
      rank: RANK_ORDER.indexOf(top.rank),
      play: () =>
        FOUNDATION_INDICES.some((foundationIndex) =>
          game.moveTableauToFoundation(tableauIndex, foundationIndex),
        ),
    });
  }
  // Stable sort keeps waste ahead of tableau for equal ranks.
  candidates.sort((a, b) => a.rank - b.rank);
  return candidates.some((candidate) => candidate.play());
};

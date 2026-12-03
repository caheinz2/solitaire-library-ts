import type { Card, Suit, Waste } from "@caheinz2/solitaire-core";
import type { BoardView, RenderOptions } from "./types/index.js";

const columnWidth = 10;

const suitLabels: Record<Suit, string> = {
  clubs: "C",
  diamonds: "D",
  hearts: "H",
  spades: "S",
};

const RED = "\x1b[31m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";
const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

const visibleLength = (value: string): number =>
  value.replace(ANSI_PATTERN, "").length;

const padVisible = (value: string, width: number): string =>
  value + " ".repeat(Math.max(0, width - visibleLength(value)));

const isRedSuit = (suit: Suit): boolean =>
  suit === "hearts" || suit === "diamonds";

const topCard = <T>(cards: ReadonlyArray<T>): T | undefined =>
  cards[cards.length - 1];

const renderCard = (card: Card | undefined, color = false): string => {
  if (!card) {
    return "[ ]";
  }

  if (!card.faceUp) {
    return color ? `${DIM}##${RESET}` : "##";
  }

  const label = `${card.rank}${suitLabels[card.suit]}`;

  return color && isRedSuit(card.suit) ? `${RED}${label}${RESET}` : label;
};

const markCursor = (value: string, active: boolean): string =>
  active ? `>${value}<` : value;

const markSelection = (value: string, active: boolean): string =>
  active ? `{${value}}` : value;

const renderStock = (
  stockCount: number,
  options: RenderOptions,
): string => {
  const stock = stockCount > 0 ? "[##]" : "[ ]";

  return `Stock: ${markCursor(stock, options.cursor?.kind === "stock")} ${stockCount}`;
};

// Shows what is left of the latest draw (the draw-3 fan); only the top one
// is playable, so the cursor and selection markers wrap just that card.
const renderWaste = (
  waste: Waste,
  wasteFan: number,
  options: RenderOptions,
): string => {
  const color = options.color ?? false;
  const fanSize = Math.min(3, Math.max(1, wasteFan));
  const fannedCards = waste
    .slice(Math.max(0, waste.length - fanSize), -1)
    .map((card) => renderCard(card, color));
  const wasteCard = markCursor(
    markSelection(
      renderCard(topCard(waste), color),
      options.selection?.kind === "waste",
    ),
    options.cursor?.kind === "waste",
  );

  return `Waste: ${[...fannedCards, wasteCard].join(" ")} (${waste.length})`;
};

const renderFoundations = (
  foundations: BoardView["foundations"],
  options: RenderOptions,
): string =>
  `Foundations: ${foundations
    .map((foundation, foundationIndex) =>
      markCursor(
        markSelection(
          renderCard(topCard(foundation.cards), options.color ?? false),
          options.selection?.kind === "foundation" &&
            options.selection.foundationIndex === foundationIndex,
        ),
        options.cursor?.kind === "foundation" &&
          options.cursor.foundationIndex === foundationIndex,
      ),
    )
    .join(" ")}`;

const renderTableauCell = (
  board: BoardView,
  tableauIndex: number,
  cardIndex: number,
  options: RenderOptions,
): string => {
  const pile = board.tableau[tableauIndex];
  const card = pile?.[cardIndex];
  const isCursorPile =
    options.cursor?.kind === "tableau" &&
    options.cursor.tableauIndex === tableauIndex;

  if (pile && pile.length === 0 && cardIndex === 0) {
    return markCursor("[ ]", isCursorPile);
  }

  if (!pile || !card) {
    return "";
  }

  const selectionStart =
    options.selection?.kind === "tableau" &&
    options.selection.tableauIndex === tableauIndex
      ? pile.length - options.selection.count
      : null;

  return markCursor(
    markSelection(
      renderCard(card, options.color ?? false),
      selectionStart === cardIndex,
    ),
    isCursorPile && options.cursor?.kind === "tableau" &&
      options.cursor.cardIndex === cardIndex,
  );
};

const renderTableauRows = (
  board: BoardView,
  options: RenderOptions,
): string[] => {
  const { tableau } = board;
  const rowCount = Math.max(1, ...tableau.map((pile) => pile.length));
  const rows: string[] = [
    ["T1", "T2", "T3", "T4", "T5", "T6", "T7"]
      .map((label) => label.padEnd(columnWidth, " "))
      .join("")
      .trimEnd(),
  ];

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    rows.push(
      tableau
        .map((_pile, tableauIndex) =>
          renderTableauCell(board, tableauIndex, rowIndex, options),
        )
        .map((cell) => padVisible(cell, columnWidth))
        .join("")
        .trimEnd(),
    );
  }

  return rows;
};

export const renderBoard = (
  board: BoardView,
  options: RenderOptions = {},
): string =>
  [
    `${renderStock(board.stockCount, options)}   ${renderWaste(
      board.waste,
      board.wasteFan ?? 3,
      options,
    )}   ${renderFoundations(
      board.foundations,
      options,
    )}`,
    "",
    ...renderTableauRows(board, options),
  ].join("\n");

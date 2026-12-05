import type {
  Card,
  FoundationIndex,
  Foundations,
  Stock,
  Tableau,
  TableauIndex,
  Waste,
} from "@caheinz2/solitaire-core";

export const CARD_W = 25;
export const CARD_H = 35;
// Tight gaps and margins: on a portrait phone the board's width sets the
// scale, so every spare pixel here makes the cards smaller (issue #39). At
// this width a 390pt-wide iPhone gets an exact 2x scale.
const GAP = 2;
const MARGIN = 3;
export const HUD_H = 11;
const BASE_TOP_Y = HUD_H + 4;
const ROW_GAP = 7;
export const BAR_H = 16;
// The tableau stops this far above the bottom bar.
const BAR_CLEARANCE = 3;

export const SCREEN_W = MARGIN * 2 + CARD_W * 7 + GAP * 6;
// Minimum logical height; taller screens (phones) get a taller board.
export const SCREEN_H = 252;
export const MAX_SCREEN_H = 480;
// The render buffer has this many pixels per board pixel, so text can be
// drawn in half pixels (pixel-font.ts) while the board art stays chunky.
export const BUFFER_SCALE = 2;
const FACE_UP_OFFSET = 11;
// Taller boards spread face-up runs further apart, so the columns use the
// height and each card is a bigger tap target.
const MAX_FACE_UP_OFFSET = 16;
// One more pixel of face-up spacing per this many pixels of extra height.
const FACE_UP_GROWTH_PER = 25;
const FACE_DOWN_OFFSET = 4;
const MIN_FACE_UP_OFFSET = 10;
const MIN_FACE_DOWN_OFFSET = 2;
// The longest column Klondike can build: six face-down cards under a full
// King-to-Ace run.
const LONGEST_FACE_DOWN = 6;
const LONGEST_FACE_UP = 13;
// Share of a tall board's extra height that goes above the cards instead of
// below them. Without it a phone shows the cards in the top third with empty
// backdrop below, far from the thumb (issue #39); with it the fresh deal
// sits mid-screen and columns grow down towards the buttons.
const CARD_DROP_SHARE = 0.6;
// Just wider than a corner index (rank + suit), so the fan of three stays
// clear of the first foundation at the tight column spacing.
export const WASTE_FAN = 14;

const FOUNDATION_INDICES: ReadonlyArray<FoundationIndex> = [0, 1, 2, 3];
const TABLEAU_INDICES: ReadonlyArray<TableauIndex> = [0, 1, 2, 3, 4, 5, 6];

export type BoardView = Readonly<{
  stock: Stock;
  waste: Waste;
  foundations: Foundations;
  tableau: Tableau;
}>;

export type Rect = Readonly<{ x: number; y: number; w: number; h: number }>;

export type CardLocation =
  | Readonly<{ kind: "stock"; index: number }>
  | Readonly<{ kind: "waste"; index: number }>
  | Readonly<{
      kind: "foundation";
      foundationIndex: FoundationIndex;
      index: number;
    }>
  | Readonly<{ kind: "tableau"; tableauIndex: TableauIndex; index: number }>;

export type CardPlacement = Readonly<{
  id: string;
  card: Card;
  x: number;
  y: number;
  location: CardLocation;
}>;

export type Layout = Readonly<{
  cards: ReadonlyArray<CardPlacement>;
  stock: Rect;
  waste: Rect;
  foundations: ReadonlyArray<Rect>;
  tableau: ReadonlyArray<Rect>;
}>;

export const cardId = (card: Card): string => `${card.rank}-${card.suit}`;

const columnX = (column: number): number => MARGIN + column * (CARD_W + GAP);

const cardRect = (x: number, y: number): Rect => ({
  x,
  y,
  w: CARD_W,
  h: CARD_H,
});

// How far a tall board moves the cards down from the top bar. Capped so the
// longest possible column still fits at the base face-up spacing. Long runs
// can lose some of a tall board's extra spacing to the drop; reach comes
// first (issue #39).
export const cardDrop = (screenH: number): number => {
  const preferred = Math.floor(Math.max(0, screenH - SCREEN_H) * CARD_DROP_SHARE);
  const longest =
    LONGEST_FACE_DOWN * FACE_DOWN_OFFSET + (LONGEST_FACE_UP - 1) * FACE_UP_OFFSET + CARD_H;
  const roomBelow = screenH - BAR_H - BAR_CLEARANCE - (BASE_TOP_Y + CARD_H + ROW_GAP) - longest;
  return Math.max(0, Math.min(preferred, roomBelow));
};

const rowsY = (screenH: number): { top: number; tableau: number } => {
  const top = BASE_TOP_Y + cardDrop(screenH);
  return { top, tableau: top + CARD_H + ROW_GAP };
};

const preferredFaceUpOffset = (screenH: number): number =>
  Math.min(
    MAX_FACE_UP_OFFSET,
    FACE_UP_OFFSET + Math.max(0, Math.floor((screenH - SCREEN_H) / FACE_UP_GROWTH_PER)),
  );

// Shrinks vertical offsets for very tall piles so they stay on screen.
const pileOffsets = (
  pile: ReadonlyArray<Card>,
  screenH: number,
  tableauY: number,
): { down: number; up: number } => {
  const preferredUp = preferredFaceUpOffset(screenH);
  const downCount = pile.filter((card) => !card.faceUp).length;
  const upCount = Math.max(0, pile.length - downCount - 1);
  const available = screenH - BAR_H - BAR_CLEARANCE - tableauY - CARD_H;
  const needed = downCount * FACE_DOWN_OFFSET + upCount * preferredUp;

  if (needed <= available || needed === 0) {
    return { down: FACE_DOWN_OFFSET, up: preferredUp };
  }

  const down = Math.max(
    MIN_FACE_DOWN_OFFSET,
    Math.min(FACE_DOWN_OFFSET, Math.floor((available * 0.25) / Math.max(1, downCount))),
  );
  const up = Math.max(
    MIN_FACE_UP_OFFSET,
    Math.floor((available - downCount * down) / Math.max(1, upCount)),
  );

  return { down, up: Math.min(preferredUp, up) };
};

export const computeLayout = (board: BoardView, screenH: number = SCREEN_H): Layout => {
  const cards: CardPlacement[] = [];
  const { top: topY, tableau: tableauY } = rowsY(screenH);
  const stockX = columnX(0);
  const wasteX = columnX(1);

  board.stock.forEach((card, index) => {
    const lift = Math.floor(index / 8);
    cards.push({
      id: cardId(card),
      card,
      x: stockX - lift,
      y: topY - lift,
      location: { kind: "stock", index },
    });
  });

  // The fan always shows the last three waste cards.
  const fanStart = Math.max(0, board.waste.length - 3);
  board.waste.forEach((card, index) => {
    cards.push({
      id: cardId(card),
      card,
      x: wasteX + Math.max(0, index - fanStart) * WASTE_FAN,
      y: topY,
      location: { kind: "waste", index },
    });
  });

  const foundations = FOUNDATION_INDICES.map((foundationIndex) => {
    const x = columnX(3 + foundationIndex);
    board.foundations[foundationIndex].cards.forEach((card, index) => {
      cards.push({
        id: cardId(card),
        card,
        x,
        y: topY,
        location: { kind: "foundation", foundationIndex, index },
      });
    });
    return cardRect(x, topY);
  });

  const tableau = TABLEAU_INDICES.map((tableauIndex) => {
    const x = columnX(tableauIndex);
    const pile = board.tableau[tableauIndex];
    const offsets = pileOffsets(pile, screenH, tableauY);
    let y = tableauY;

    pile.forEach((card, index) => {
      cards.push({
        id: cardId(card),
        card,
        x,
        y,
        location: { kind: "tableau", tableauIndex, index },
      });
      y += card.faceUp ? offsets.up : offsets.down;
    });

    const lastCardBottom =
      pile.length > 0
        ? y - (pile.at(-1)?.faceUp ? offsets.up : offsets.down) + CARD_H
        : tableauY + CARD_H;
    return {
      x,
      y: tableauY,
      w: CARD_W,
      h: Math.max(CARD_H, lastCardBottom - tableauY),
    };
  });

  return {
    cards,
    stock: cardRect(stockX, topY),
    waste: { x: wasteX, y: topY, w: CARD_W + WASTE_FAN * 2, h: CARD_H },
    foundations,
    tableau,
  };
};

export const pointInRect = (rect: Rect, x: number, y: number): boolean =>
  x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;

export const overlapArea = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

// Topmost card under a point, following draw order.
export const hitTestCard = (layout: Layout, x: number, y: number): CardPlacement | undefined => {
  for (let index = layout.cards.length - 1; index >= 0; index -= 1) {
    const placement = layout.cards[index];
    if (placement && pointInRect(cardRect(placement.x, placement.y), x, y)) {
      return placement;
    }
  }
  return undefined;
};

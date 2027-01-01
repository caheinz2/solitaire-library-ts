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
const ROW_GAP = 7;
export const BAR_H = 16;
// The tableau stops this far above the bottom bar.
export const BAR_CLEARANCE = 3;

export const SCREEN_W = MARGIN * 2 + CARD_W * 7 + GAP * 6;
// Minimum logical height; taller screens (phones) get a taller board.
export const SCREEN_H = 252;
export const MAX_SCREEN_H = 480;
// The render buffer has this many pixels per board pixel, so text can be
// drawn in half pixels (pixel-font.ts) while the board art stays chunky.
export const BUFFER_SCALE = 2;
// One more pixel of face-up spacing per this many pixels of extra height.
const FACE_UP_GROWTH_PER = 25;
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

/** What the board is drawn as (issue #57): its logical size, whether the
    piles are arranged for a screen on its side, and whether the scene asked
    for the easy-to-read style (bigger corners and text). Every position on
    the board is worked out from this. */
export type BoardShape = Readonly<{
  w: number;
  h: number;
  landscape: boolean;
  readable: boolean;
}>;

/** The board as it has always been: 193 wide, taller on taller screens. */
export const portraitShape = (h: number = SCREEN_H, readable = false): BoardShape => ({
  w: SCREEN_W,
  h,
  landscape: false,
  readable,
});

// How far apart cards in a column and the waste fan sit. The readable style
// shows a corner index twice the size, so it needs more of each card to show.
type Spacing = Readonly<{
  faceUp: number;
  maxFaceUp: number;
  faceDown: number;
  minFaceDown: number;
  // How much of a face-up card a column must show for its whole corner
  // index (sprites.ts draws it). A column squeezed tighter draws its covered
  // cards with the compact corner instead.
  indexBottom: number;
  fan: number;
}>;

export const NORMAL_SPACING: Spacing = {
  faceUp: 11,
  maxFaceUp: 16,
  faceDown: 4,
  minFaceDown: 2,
  // The 7-row rank from row 2.
  indexBottom: 9,
  fan: WASTE_FAN,
};
// The big index is 14 rows tall from row 2, so 16 shows it whole.
export const READABLE_SPACING: Spacing = {
  faceUp: 18,
  maxFaceUp: 18,
  faceDown: 3,
  minFaceDown: 2,
  // Its rank is drawn at double size, so a step one row short of the whole
  // index (16) still shows every glyph row, the last one a pixel thinner.
  indexBottom: 15,
  fan: 13,
};

const spacingOf = (shape: BoardShape): Spacing =>
  shape.readable ? READABLE_SPACING : NORMAL_SPACING;

// A long column on a short board (a phone on its side, or the readable
// style's big corners anywhere) can't show every card's whole corner index:
// the longest needs 11 steps of 15 rows in the readable style, more than a
// landscape board's height (issue #60). Its covered face-up cards are then
// drawn with a compact corner, the small rank right under the top edge with
// its suit beside it, which a step this deep shows in full. That keeps every
// card the same size, readable and with a strip to grab.
export const COMPACT_INDEX_BOTTOM = 8;
// Face-down cards give up their spacing before the run does; this far only
// when the run would otherwise lose its compact corners.
const TIGHTEST_FACE_DOWN = 1;

/** The waste fan's step for a board shape. */
export const wasteFan = (shape: BoardShape): number => spacingOf(shape).fan;

// The top bar and the bottom bar of a portrait board; the readable style's
// carry text twice the size, the top bar in two rows.
export const READABLE_HUD_H = 27;
export const READABLE_BAR_H = 23;
export const hudHeight = (shape: BoardShape): number =>
  shape.landscape ? 0 : shape.readable ? READABLE_HUD_H : HUD_H;
export const barHeight = (shape: BoardShape): number =>
  shape.landscape ? 0 : shape.readable ? READABLE_BAR_H : BAR_H;

// ---------------------------------------------------------------------------
// Landscape (issue #57): the tableau takes the full height in the middle,
// the foundations (with the score and clock under them) stand in a column on
// the left and the stock and waste (with the buttons under them) on the
// right, so a phone on its side shows cards at least as big as upright.

export const LANDSCAPE_MARGIN = 3;
const LANDSCAPE_GAP = 5;
const TABLEAU_W = CARD_W * 7 + GAP * 6;
// The left column holds the foundations two by two; the right one the stock
// above the waste fan. The readable style's columns are wider, for its
// bigger text, and there the stock sits beside the waste.
const sideWidths = (readable: boolean): { left: number; right: number } =>
  readable ? { left: 80, right: 80 } : { left: CARD_W * 2 + GAP, right: CARD_W + WASTE_FAN * 2 };

/** The narrowest and shortest a landscape board can be: the right column's
    stock, waste and stacked buttons set the height. */
export const landscapeMinW = (readable: boolean): number => {
  const { left, right } = sideWidths(readable);
  return LANDSCAPE_MARGIN * 2 + left + right + LANDSCAPE_GAP * 2 + TABLEAU_W;
};
export const LANDSCAPE_MIN_H = 146;
const LANDSCAPE_GROWTH_FROM = 160;
/** Past these, a bigger screen gets a bigger scale or a margin round the board. */
export const landscapeMaxW = (readable: boolean): number => landscapeMinW(readable) + 80;
export const LANDSCAPE_MAX_H = 220;

export type LandscapeColumns = Readonly<{
  left: Rect;
  right: Rect;
  tableauX: number;
}>;

// The side columns keep to the board's edges, nearer the thumbs, and the
// tableau sits in the middle of what is left.
export const landscapeColumns = (shape: BoardShape): LandscapeColumns => {
  const { left, right } = sideWidths(shape.readable);
  const spare = Math.max(0, shape.w - landscapeMinW(shape.readable));
  const h = shape.h - LANDSCAPE_MARGIN * 2;
  return {
    left: { x: LANDSCAPE_MARGIN, y: LANDSCAPE_MARGIN, w: left, h },
    right: { x: shape.w - LANDSCAPE_MARGIN - right, y: LANDSCAPE_MARGIN, w: right, h },
    tableauX: LANDSCAPE_MARGIN + left + LANDSCAPE_GAP + Math.floor(spare / 2),
  };
};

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
  /** Covered in a squeezed column, by the next card or by what is open over
      the board, so drawn with the compact corner. */
  compact: boolean;
}>;

export type Layout = Readonly<{
  cards: ReadonlyArray<CardPlacement>;
  stock: Rect;
  waste: Rect;
  foundations: ReadonlyArray<Rect>;
  tableau: ReadonlyArray<Rect>;
}>;

export const cardId = (card: Card): string => `${card.rank}-${card.suit}`;

const cardRect = (x: number, y: number): Rect => ({
  x,
  y,
  w: CARD_W,
  h: CARD_H,
});

const BASE_GAP_BELOW_HUD = 4;

// Where a portrait board's top row and tableau start, before any drop.
const portraitTopY = (shape: BoardShape): number => hudHeight(shape) + BASE_GAP_BELOW_HUD;

// How far a tall board moves the cards down from the top bar. Capped so the
// longest possible column still fits at the base face-up spacing. Long runs
// can lose some of a tall board's extra spacing to the drop; reach comes
// first (issue #39). A landscape board has no top row to drop.
export const cardDrop = (shape: BoardShape): number => {
  if (shape.landscape) return 0;
  const spacing = spacingOf(shape);
  const preferred = Math.floor(Math.max(0, shape.h - SCREEN_H) * CARD_DROP_SHARE);
  const longest =
    LONGEST_FACE_DOWN * spacing.faceDown + (LONGEST_FACE_UP - 1) * spacing.faceUp + CARD_H;
  const roomBelow =
    shape.h - barHeight(shape) - BAR_CLEARANCE - (portraitTopY(shape) + CARD_H + ROW_GAP) - longest;
  return Math.max(0, Math.min(preferred, roomBelow));
};

// Taller boards spread face-up runs further apart, so the columns use the
// height and each card is a bigger tap target. A landscape board grows from
// its own shortest height.
const preferredFaceUpOffset = (shape: BoardShape): number => {
  const spacing = spacingOf(shape);
  // A landscape board starts growing past 160, about a phone's height on
  // its side, so phones keep the base spacing and only taller boards spread.
  const base = shape.landscape ? LANDSCAPE_GROWTH_FROM : SCREEN_H;
  return Math.min(
    spacing.maxFaceUp,
    spacing.faceUp + Math.max(0, Math.floor((shape.h - base) / FACE_UP_GROWTH_PER)),
  );
};

type PileOffsets = Readonly<{
  down: number;
  up: number;
  // The covered face-up cards show only their compact corner.
  compact: boolean;
}>;

// Shrinks vertical offsets for very tall piles so they stay on screen:
// face-down cards first, then the face-up run, which keeps each card's whole
// corner index as long as it can and its compact corner after that.
const pileOffsets = (
  pile: ReadonlyArray<Card>,
  shape: BoardShape,
  tableauY: number,
  bottom: number,
): PileOffsets => {
  const spacing = spacingOf(shape);
  const preferredUp = preferredFaceUpOffset(shape);
  const downCount = pile.filter((card) => !card.faceUp).length;
  const upCount = Math.max(0, pile.length - downCount - 1);
  const available = bottom - tableauY - CARD_H;
  const upFitting = (down: number): number =>
    Math.min(preferredUp, Math.floor((available - downCount * down) / Math.max(1, upCount)));

  // Face-down cards give up their spacing first, for as long as that keeps
  // the run at its preferred spacing...
  for (let down = spacing.faceDown; down > spacing.minFaceDown; down -= 1) {
    if (upFitting(down) >= preferredUp) return { down, up: preferredUp, compact: false };
  }
  // ...then the run tightens, showing whole corners while it can...
  const up = upFitting(spacing.minFaceDown);
  if (up >= spacing.indexBottom) return { down: spacing.minFaceDown, up, compact: false };
  // ...and compact corners after that.
  const down = up >= COMPACT_INDEX_BOTTOM ? spacing.minFaceDown : TIGHTEST_FACE_DOWN;
  // Never below the compact corner: the tests keep every column Klondike
  // can build on the board at that spacing.
  return { down, up: Math.max(COMPACT_INDEX_BOTTOM, upFitting(down)), compact: true };
};

type PileSpots = Readonly<{
  stock: { x: number; y: number };
  waste: { x: number; y: number };
  foundations: ReadonlyArray<{ x: number; y: number }>;
  tableauX: (column: number) => number;
  tableauY: number;
  // Where the columns must stop.
  bottom: number;
}>;

const portraitSpots = (shape: BoardShape): PileSpots => {
  const columnX = (column: number): number => MARGIN + column * (CARD_W + GAP);
  const top = portraitTopY(shape) + cardDrop(shape);
  return {
    stock: { x: columnX(0), y: top },
    waste: { x: columnX(1), y: top },
    foundations: FOUNDATION_INDICES.map((index) => ({ x: columnX(3 + index), y: top })),
    tableauX: columnX,
    tableauY: top + CARD_H + ROW_GAP,
    bottom: shape.h - barHeight(shape) - BAR_CLEARANCE,
  };
};

const landscapeSpots = (shape: BoardShape): PileSpots => {
  const { left, right, tableauX } = landscapeColumns(shape);
  const top = LANDSCAPE_MARGIN;
  // Normal: stock above waste. Readable: side by side, the waste on the
  // right so its fan stays inside the column.
  const stock = { x: right.x, y: top };
  const waste = shape.readable
    ? { x: right.x + CARD_W + GAP, y: top }
    : { x: right.x, y: top + CARD_H + GAP + 1 };
  return {
    stock,
    waste,
    foundations: FOUNDATION_INDICES.map((index) => ({
      x: left.x + (index % 2) * (CARD_W + GAP),
      y: top + Math.floor(index / 2) * (CARD_H + GAP + 1),
    })),
    tableauX: (column) => tableauX + column * (CARD_W + GAP),
    tableauY: top,
    bottom: shape.h - LANDSCAPE_MARGIN,
  };
};

// Whether something drawn over the board reaches into a column.
const coversColumn = (cover: Rect | undefined, x: number): cover is Rect =>
  cover !== undefined && cover.x < x + CARD_W && x < cover.x + cover.w;

/** Where every card goes. `cover` is a panel open over the foot of the board
    (MORE's row, issue #103): the columns it reaches into stop above it, so
    they tighten sooner. One too long even for that keeps its compact corners,
    and its last card runs on under the panel. */
export const computeLayout = (
  board: BoardView,
  shape: BoardShape = portraitShape(),
  cover?: Rect,
): Layout => {
  const cards: CardPlacement[] = [];
  const spots = shape.landscape ? landscapeSpots(shape) : portraitSpots(shape);
  const fan = wasteFan(shape);

  board.stock.forEach((card, index) => {
    const lift = Math.floor(index / 8);
    cards.push({
      id: cardId(card),
      card,
      x: spots.stock.x - lift,
      y: spots.stock.y - lift,
      location: { kind: "stock", index },
      compact: false,
    });
  });

  // The fan always shows the last three waste cards.
  const fanStart = Math.max(0, board.waste.length - 3);
  board.waste.forEach((card, index) => {
    cards.push({
      id: cardId(card),
      card,
      x: spots.waste.x + Math.max(0, index - fanStart) * fan,
      y: spots.waste.y,
      location: { kind: "waste", index },
      compact: false,
    });
  });

  const foundations = FOUNDATION_INDICES.map((foundationIndex) => {
    const { x, y } = spots.foundations[foundationIndex] ?? spots.stock;
    board.foundations[foundationIndex].cards.forEach((card, index) => {
      cards.push({
        id: cardId(card),
        card,
        x,
        y,
        location: { kind: "foundation", foundationIndex, index },
        compact: false,
      });
    });
    return cardRect(x, y);
  });

  const { tableauY } = spots;
  const tableau = TABLEAU_INDICES.map((tableauIndex) => {
    const x = spots.tableauX(tableauIndex);
    const pile = board.tableau[tableauIndex];
    const covered = coversColumn(cover, x);
    const bottom = covered ? Math.min(spots.bottom, cover.y - BAR_CLEARANCE) : spots.bottom;
    const offsets = pileOffsets(pile, shape, tableauY, bottom);
    let y = tableauY;

    pile.forEach((card, index) => {
      // The last card shows its whole face, unless the panel leaves too little
      // of it for the whole corner. (The panel can have a pixel of outline.)
      const last = index === pile.length - 1;
      const cutShort = covered && cover.y - 1 - y < spacingOf(shape).indexBottom;
      cards.push({
        id: cardId(card),
        card,
        x,
        y,
        location: { kind: "tableau", tableauIndex, index },
        compact: offsets.compact && card.faceUp && (!last || cutShort),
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
    stock: cardRect(spots.stock.x, spots.stock.y),
    waste: { x: spots.waste.x, y: spots.waste.y, w: CARD_W + fan * 2, h: CARD_H },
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

/** Whether a placement is the card a lifted run (the first card of a drag)
    uncovers: it then shows its whole face, not its compact corner. */
export const uncoveredBy = (
  placement: CardPlacement,
  lifted: CardLocation | undefined,
): boolean => {
  const { location } = placement;
  return (
    lifted?.kind === "tableau" &&
    location.kind === "tableau" &&
    location.tableauIndex === lifted.tableauIndex &&
    location.index === lifted.index - 1
  );
};

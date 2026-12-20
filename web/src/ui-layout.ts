// Where the board's text and buttons go for each board shape: the top bar,
// the buttons, and the panels drawn over the board. Pure, so every shape can
// be checked in unit tests; main.ts draws what this places.
//
// The portrait board keeps the places it has always had. The readable style
// (issue #57) doubles every text size, which needs a two-row top bar, wider
// buttons and taller panels. A landscape board has no bars: the score and
// clock stand under the foundations and the buttons under the waste.

import { BAR_H, CARD_H, HUD_H, READABLE_BAR_H, READABLE_HUD_H, landscapeColumns } from "./layout";
import type { BoardShape, Rect } from "./layout";
import { textWidth } from "./pixel-font";

/** Text scale for drawText: double in the readable style. */
export const textScale = (shape: BoardShape): number => (shape.readable ? 2 : 1);

/** How tall a line of text is in board pixels at a scale (nine half pixels). */
export const textHeight = (scale: number): number => (9 * scale) / 2;

/** The biggest scale, up to `preferred`, at which `text` fits in `maxW`.
    Rare long values (a nine-digit deal, a win bonus) drop to normal size
    rather than run into their neighbours. */
export const fittingScale = (text: string, maxW: number, preferred: number): number => {
  for (let scale = preferred; scale > 1; scale -= 1) {
    if (textWidth(text, scale) <= maxW) return scale;
  }
  return 1;
};

// ---------------------------------------------------------------------------
// Top bar

export type TextSpot = Readonly<{ x: number; y: number; align: "left" | "right" }>;

export type HudPlan = Readonly<{
  /** The dark strip behind the counters. */
  backdrop: Rect;
  scale: number;
  deal: TextSpot;
  moves: TextSpot;
  score: TextSpot;
  time: TextSpot;
  /** The widest any counter may be before it drops to normal size. */
  maxTextW: number;
  /** Where the name of a newly picked background shows: in place of the
      counters on the normal portrait board, otherwise as a toast at the top. */
  sceneLabel: Readonly<{ y: number; toast: boolean }>;
}>;

export const hudPlan = (shape: BoardShape): HudPlan => {
  const scale = textScale(shape);
  if (shape.landscape) {
    const { left } = landscapeColumns(shape);
    // Under the two rows of foundations.
    const top = left.y + CARD_H * 2 + 8;
    const lineH = textHeight(scale) + (shape.readable ? 3 : 2.5);
    const x = left.x + 1;
    const at = (line: number): TextSpot => ({ x, y: top + 3 + line * lineH, align: "left" });
    return {
      backdrop: { x: left.x, y: top, w: left.w, h: Math.ceil(lineH * 4 + 3) },
      scale,
      deal: at(0),
      moves: at(1),
      score: at(2),
      time: at(3),
      maxTextW: left.w - 2,
      sceneLabel: { y: 3, toast: true },
    };
  }
  if (shape.readable) {
    // Two rows: what changes most often on top.
    const right = shape.w - 4;
    return {
      backdrop: { x: 0, y: 0, w: shape.w, h: READABLE_HUD_H },
      scale,
      moves: { x: 4, y: 3, align: "left" },
      time: { x: right, y: 3, align: "right" },
      deal: { x: 4, y: 15, align: "left" },
      score: { x: right, y: 15, align: "right" },
      maxTextW: Math.floor(shape.w / 2) - 6,
      sceneLabel: { y: READABLE_HUD_H + 3, toast: true },
    };
  }
  // Fixed left edges, so the labels don't shuffle as the numbers grow. They
  // leave room for a nine-digit deal number on the left and a
  // three-digit-minute timer on the right.
  return {
    backdrop: { x: 0, y: 0, w: shape.w, h: HUD_H },
    scale,
    deal: { x: 4, y: 3, align: "left" },
    moves: { x: 66, y: 3, align: "left" },
    score: { x: 112, y: 3, align: "left" },
    time: { x: shape.w - 4, y: 3, align: "right" },
    maxTextW: shape.w,
    sceneLabel: { y: 3, toast: false },
  };
};

/** The tappable deal number, padded out to a reasonable target on a phone:
    the full height of the top bar, or of its line beside the foundations. */
export const dealLabelRect = (shape: BoardShape, plan: HudPlan, textW: number): Rect => {
  if (!shape.landscape && !shape.readable) return { x: 0, y: 0, w: 4 + textW + 4, h: HUD_H };
  const h = textHeight(plan.scale);
  // Half the gap to the next line at most, so it stays off the MOVES line.
  const padY = shape.readable ? 3 : 2.5;
  return {
    x: plan.deal.x - 2,
    y: plan.deal.y - padY,
    w: textW + 6,
    h: h + padY * 2,
  };
};

/** How far below the deal number its dotted underline goes. */
export const dealUnderlineDy = (scale: number): number => (scale === 1 ? 6 : 10);

// ---------------------------------------------------------------------------
// Buttons

export type BarButtonId = "undo" | "new" | "stats" | "hint" | "background";
export const BAR_BUTTON_IDS: ReadonlyArray<BarButtonId> = [
  "undo",
  "new",
  "stats",
  "hint",
  "background",
];
export const BAR_BUTTON_LABELS: Readonly<Record<BarButtonId, string>> = {
  undo: "UNDO",
  new: "NEW",
  stats: "STATS",
  hint: "HINT",
  // A picture icon instead of a label.
  background: "",
};

/** The picture icon's size in board pixels at text scale 1. */
export const PICTURE_ICON_W = 9;
export const PICTURE_ICON_H = 7;

export type ButtonSpot<Id extends string> = Readonly<{
  id: Id;
  /** Where the button is drawn. */
  rect: Rect;
  /** Where a tap counts for it: more than the drawn button where there's room. */
  hit: Rect;
}>;

/** How tall a button is for a text scale. */
export const buttonHeight = (scale: number): number => (scale === 1 ? 10 : 15);

const BUTTON_PAD = 8;
const barButtonW = (id: BarButtonId, scale: number): number =>
  id === "background"
    ? PICTURE_ICON_W * scale + BUTTON_PAD
    : textWidth(BAR_BUTTON_LABELS[id], scale) + BUTTON_PAD;

// The buttons along the bottom bar of the normal portrait board, as they have
// always been. They are only 10px tall (about 18 CSS px on a phone), so taps
// count anywhere in the bar's full height above or below them.
const NORMAL_BAR: ReadonlyArray<readonly [BarButtonId, number, number]> = [
  ["undo", 7, 25],
  ["new", 36, 21],
  ["stats", 61, 27],
  ["hint", 92, 25],
];

export const barButtons = (shape: BoardShape): ReadonlyArray<ButtonSpot<BarButtonId>> => {
  const scale = textScale(shape);
  const h = buttonHeight(scale);
  if (shape.landscape) {
    // Stacked under the waste, as wide as the column, ending at its foot.
    const { right } = landscapeColumns(shape);
    const gap = 3;
    const step = h + gap;
    const bottom = right.y + right.h;
    return BAR_BUTTON_IDS.map((id, index) => {
      const y = bottom - (BAR_BUTTON_IDS.length - index) * step + gap;
      const rect = { x: right.x, y, w: right.w, h };
      return { id, rect, hit: { x: rect.x, y: y - 1, w: rect.w, h: step } };
    });
  }
  if (shape.readable) {
    // Sized to their labels and spread across the bar.
    const barTop = shape.h - READABLE_BAR_H;
    const y = barTop + 4;
    const widths = BAR_BUTTON_IDS.map((id) => barButtonW(id, scale));
    const margin = 3;
    const total = widths.reduce((sum, w) => sum + w, 0);
    const gap = Math.floor((shape.w - margin * 2 - total) / (widths.length - 1));
    let x = margin;
    return BAR_BUTTON_IDS.map((id, index) => {
      const w = widths[index] ?? 0;
      // The last one keeps to the right edge whatever the rounding.
      const left = index === BAR_BUTTON_IDS.length - 1 ? shape.w - margin - w : x;
      x += w + gap;
      const rect = { x: left, y, w, h };
      return {
        id,
        rect,
        hit: { x: left - gap / 2, y: barTop, w: w + gap, h: READABLE_BAR_H },
      };
    });
  }
  const y = shape.h - BAR_H + 3;
  const spots: ButtonSpot<BarButtonId>[] = NORMAL_BAR.map(([id, x, w]) => ({
    id,
    rect: { x, y, w, h },
    hit: { x: x - 1, y: shape.h - BAR_H, w: w + 2, h: BAR_H },
  }));
  // The picture icon at the far right.
  const bgRect = { x: shape.w - 7 - 15, y, w: 15, h };
  spots.push({
    id: "background",
    rect: bgRect,
    hit: { x: bgRect.x - 1, y: shape.h - BAR_H, w: bgRect.w + 2, h: BAR_H },
  });
  return spots;
};

// ---------------------------------------------------------------------------
// Panels over the board

export type PanelStyle = Readonly<{
  scale: number;
  titleScale: number;
  /** Where the first line of text starts below the panel's top, and the
      distance between lines. */
  linesTop: number;
  lineH: number;
  buttonH: number;
  /** Width of each button in a row of panel buttons, and the gap between. */
  rowButtonW: number;
  rowGap: number;
  /** Distance from a panel's bottom edge to its buttons' top edge. */
  buttonsFromBottom: number;
}>;

export const panelStyle = (shape: BoardShape): PanelStyle =>
  shape.readable
    ? {
        scale: 2,
        titleScale: 3,
        linesTop: 28,
        lineH: 12,
        buttonH: 16,
        rowButtonW: 52,
        rowGap: 6,
        buttonsFromBottom: 22,
      }
    : {
        scale: 1,
        titleScale: 2,
        linesTop: 30,
        lineH: 9,
        buttonH: 11,
        rowButtonW: 36,
        rowGap: 6,
        buttonsFromBottom: 18,
      };

// Panels keep a fixed width, sized for their text, centred on the board.
const PANEL_W = 139;
const READABLE_PANEL_W = 184;
const centredX = (shape: BoardShape, w: number): number => Math.round((shape.w - w) / 2);
const panelW = (shape: BoardShape): number =>
  shape.readable ? Math.min(READABLE_PANEL_W, shape.w - 6) : PANEL_W;

/** The win and stats panel, for `lines` lines of text above one row of
    buttons. The normal one is the same height whatever it holds. */
export const mainPanel = (shape: BoardShape, lines: number): Rect => {
  const w = panelW(shape);
  if (!shape.readable) {
    return { x: centredX(shape, w), y: Math.round(shape.h / 2 - 50), w, h: 81 };
  }
  const style = panelStyle(shape);
  const h = style.linesTop + lines * style.lineH + 4 + style.buttonH + 6;
  return { x: centredX(shape, w), y: Math.round((shape.h - h) / 2), w, h };
};

/** One button centred at the foot of a panel, sized to its label. */
export const panelButton = (shape: BoardShape, panel: Rect, label: string): Rect => {
  const style = panelStyle(shape);
  const w = shape.readable ? textWidth(label, style.scale) + 10 : 50;
  return {
    x: Math.round(shape.w / 2 - w / 2),
    y: panel.y + panel.h - style.buttonsFromBottom,
    w,
    h: style.buttonH,
  };
};

/** A row of fixed slots along the foot of a panel; an empty slot stays
    empty, so a button that replaces another lands where it was. */
export const panelButtonRow = (shape: BoardShape, panel: Rect, slots: number): Rect[] => {
  const style = panelStyle(shape);
  const w = style.rowButtonW;
  const gap = style.rowGap;
  const x = Math.round((shape.w - slots * (w + gap) + gap) / 2);
  const y = panel.y + panel.h - style.buttonsFromBottom;
  return Array.from({ length: slots }, (_, index) => ({
    x: x + index * (w + gap),
    y,
    w,
    h: style.buttonH,
  }));
};

// A smaller panel than the win screen: being stuck isn't the end of the
// world, and the board stays visible around it.
const STUCK_PANEL_W = 151;
export const STUCK_LINE = "UNDO OR TRY AGAIN";
export const START_OVER_LABEL = "START OVER";

export type StuckPanel = Readonly<{
  panel: Rect;
  titleY: number;
  lineY: number;
  undo: Rect;
  /** Deals the same game again (issue #67). Between UNDO and NEW, or on a
      row of its own in the readable style, whose text is too wide for that. */
  startOver: Rect;
  newDeal: Rect;
  /** The WINNABLE? button, and where its answer goes once there is one
      (issue #62). Its own row, so a tap aimed at the others can't ask. */
  ask: Rect;
}>;

/** The NO MOVES LEFT notice. `askLabel` is the widest text the WINNABLE?
    button shows, so the button keeps one size while its label changes. */
export const stuckPanel = (shape: BoardShape, askLabel: string): StuckPanel => {
  if (!shape.readable) {
    const panel = {
      x: centredX(shape, STUCK_PANEL_W),
      y: Math.round(shape.h / 2 - 39),
      w: STUCK_PANEL_W,
      h: 62,
    };
    const y = panel.y + 32;
    const askW = textWidth(askLabel, 1) + 8;
    const startOverW = textWidth(START_OVER_LABEL, 1) + 8;
    const startOver = { x: centredX(shape, startOverW), y, w: startOverW, h: 10 };
    const buttonW = 25;
    const gap = 6;
    return {
      panel,
      titleY: panel.y + 9,
      lineY: panel.y + 19,
      undo: { x: startOver.x - gap - buttonW, y, w: buttonW, h: 10 },
      startOver,
      newDeal: { x: startOver.x + startOver.w + gap, y, w: buttonW, h: 10 },
      ask: { x: centredX(shape, askW), y: y + 14, w: askW, h: 10 },
    };
  }
  const center = Math.round(shape.w / 2);
  const w = panelW(shape);
  const h = 104;
  const panel = { x: centredX(shape, w), y: Math.round((shape.h - h) / 2), w, h };
  const y = panel.y + 41;
  const buttonW = 44;
  const askW = textWidth(askLabel, 2) + 10;
  const startOverW = textWidth(START_OVER_LABEL, 2) + 10;
  return {
    panel,
    titleY: panel.y + 7,
    lineY: panel.y + 23,
    undo: { x: center - 4 - buttonW, y, w: buttonW, h: 15 },
    newDeal: { x: center + 4, y, w: buttonW, h: 15 },
    startOver: { x: centredX(shape, startOverW), y: y + 21, w: startOverW, h: 15 },
    ask: { x: centredX(shape, askW), y: y + 42, w: askW, h: 15 },
  };
};

export type DealPanel = Readonly<{
  panel: Rect;
  field: Rect;
  /** Where the typed number's top edge sits inside the field. */
  textDy: number;
  start: Rect;
  cancel: Rect;
}>;

/** The deal number dialog. It sits near the top rather than centred: on
    iPhones the numeric keypad slides over the bottom of the page without
    resizing it, and would hide the buttons. */
export const dealPanel = (shape: BoardShape, maxDigits: number): DealPanel => {
  const style = panelStyle(shape);
  const w = panelW(shape);
  const readable = shape.readable;
  const h = readable ? 78 : 72;
  const y = shape.landscape ? 6 : readable ? READABLE_HUD_H + 20 : HUD_H + 26;
  const panel = { x: centredX(shape, w), y, w, h };
  const fieldW = textWidth("9".repeat(maxDigits), style.scale) + 12;
  const fieldH = readable ? 20 : 13;
  const field = {
    x: centredX(shape, fieldW),
    y: panel.y + (readable ? 29 : 28),
    w: fieldW,
    h: fieldH,
  };
  const startW = readable ? textWidth("START", 2) + 10 : 31;
  const cancelW = readable ? textWidth("CANCEL", 2) + 10 : 35;
  const gap = 6;
  const left = Math.round((shape.w - startW - gap - cancelW) / 2);
  const buttonsY = panel.y + h - style.buttonsFromBottom;
  return {
    panel,
    field,
    textDy: readable ? 6 : 4,
    start: { x: left, y: buttonsY, w: startW, h: style.buttonH },
    cancel: { x: left + startW + gap, y: buttonsY, w: cancelW, h: style.buttonH },
  };
};

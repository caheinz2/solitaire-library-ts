// Where the board's text and buttons go for each board shape: the top bar,
// the buttons, and the panels drawn over the board. Pure, so every shape can
// be checked in unit tests; main.ts draws what this places.
//
// The normal portrait board's counters and panels keep the places they have
// always had; its buttons fill the bar (issue #72). The readable style
// (issue #57) doubles every text size, which needs a two-row top bar, wider
// buttons and taller panels. A landscape board has no bars: the score and
// clock stand under the foundations and the buttons under the waste.

import {
  BAR_H,
  BUFFER_SCALE,
  CARD_H,
  HUD_H,
  READABLE_BAR_H,
  READABLE_HUD_H,
  landscapeColumns,
} from "./layout";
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

/** The picture icon's size in its own pixels. */
const PICTURE_ICON_W = 9;
const PICTURE_ICON_H = 7;

/** How many board pixels one of the icon's pixels takes. Less than double in
    the readable style: the icon is taller than a letter, and doubled it would
    fill its button from edge to edge (issue #72). */
export const pictureIconScale = (shape: BoardShape): number => (shape.readable ? 1.5 : 1);

export type ButtonSpot<Id extends string> = Readonly<{
  id: Id;
  /** Where the button is drawn. */
  rect: Rect;
  /** Where a tap counts for it: more than the drawn button where there's room. */
  hit: Rect;
}>;

/** How tall a button is for a text scale. */
export const buttonHeight = (scale: number): number => (scale === 1 ? 10 : 15);

// To the nearest pixel of the render buffer (half a board pixel), the finest
// step that stays crisp.
const snap = (value: number): number => Math.round(value * BUFFER_SCALE) / BUFFER_SCALE;

/** Where a button's label or icon goes: in the middle of it, the same way for
    every button. */
export const centredIn = (
  rect: Rect,
  content: Readonly<{ w: number; h: number }>,
): Readonly<{ x: number; y: number }> => ({
  x: snap(rect.x + (rect.w - content.w) / 2),
  y: snap(rect.y + (rect.h - content.h) / 2),
});

/** The size of what a bar button shows: its label's ink, or the icon. */
export const barButtonContent = (
  shape: BoardShape,
  id: BarButtonId,
): Readonly<{ w: number; h: number }> => {
  if (id === "background") {
    const scale = pictureIconScale(shape);
    return { w: PICTURE_ICON_W * scale, h: PICTURE_ICON_H * scale };
  }
  const scale = textScale(shape);
  return { w: textWidth(BAR_BUTTON_LABELS[id], scale), h: textHeight(scale) };
};

// An upright board's bar: every button has the same room either side of its
// label and the same gap to the next. The two together fill the bar, leaving
// about the margin the counters in the top bar have.
type BarStyle = Readonly<{ barH: number; top: number; pad: number; gap: number }>;
const NORMAL_BAR: BarStyle = { barH: BAR_H, top: 3, pad: 10, gap: 4 };
const READABLE_BAR: BarStyle = { barH: READABLE_BAR_H, top: 4, pad: 4, gap: 3 };

export const barButtons = (shape: BoardShape): ReadonlyArray<ButtonSpot<BarButtonId>> => {
  const h = buttonHeight(textScale(shape));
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
  const { barH, top, pad, gap } = shape.readable ? READABLE_BAR : NORMAL_BAR;
  const barTop = shape.h - barH;
  const widths = BAR_BUTTON_IDS.map((id) => barButtonContent(shape, id).w + pad * 2);
  const total = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1);
  let x = snap((shape.w - total) / 2);
  return BAR_BUTTON_IDS.map((id, index) => {
    const rect = { x, y: barTop + top, w: widths[index] ?? 0, h };
    x += rect.w + gap;
    // The buttons are small on a phone, so taps count for the bar's full
    // height, up to halfway to the next button or all the way to the edge.
    const left = index === 0 ? 0 : rect.x - gap / 2;
    const right = index === BAR_BUTTON_IDS.length - 1 ? shape.w : rect.x + rect.w + gap / 2;
    return { id, rect, hit: { x: left, y: barTop, w: right - left, h: barH } };
  });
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

export const STUCK_LINE = "UNDO OR TRY AGAIN";
export const START_OVER_LABEL = "START OVER";

export type StuckPanel = Readonly<{
  panel: Rect;
  titleY: number;
  lineY: number;
  undo: Rect;
  newDeal: Rect;
  /** Deals the same game again (issue #67). */
  startOver: Rect;
  /** The WINNABLE? button (issue #62). Its own row, so a tap aimed at the
      others can't ask. */
  ask: Rect;
  /** The top of the answer that replaces the button (issue #68). */
  answerY: number;
  /** REWIND, under the answer when there may be somewhere to go back to
      (issue #66). */
  rewind: Rect;
}>;

/** The NO MOVES LEFT notice: smaller than the win screen, since being stuck
    isn't the end of the world and the board should stay visible around it.
    Its buttons sit on a grid: every row has the same width, height and gap,
    and the margin is the same on all four sides. UNDO and NEW split a row.
    `answerOpen` (0 to 1) is how far the panel has grown to give the answer as
    much room below as above, or with `withRewind`, to fit REWIND under it. It
    only grows downwards, so the buttons don't move under a finger. */
export const stuckPanel = (shape: BoardShape, answerOpen = 0, withRewind = false): StuckPanel => {
  const { w, pad, gap, buttonH, lineDy, buttonsDy, answerGap, grow, rewindGap } = shape.readable
    ? {
        w: panelW(shape),
        pad: 8,
        gap: 6,
        buttonH: 17,
        lineDy: 15,
        buttonsDy: 31,
        answerGap: 15,
        grow: 8,
        rewindGap: 8,
      }
    : {
        w: 121,
        pad: 8,
        gap: 5,
        buttonH: 11,
        lineDy: 10,
        buttonsDy: 21,
        answerGap: 12,
        grow: 5,
        rewindGap: 7,
      };
  const h = pad + buttonsDy + 3 * buttonH + 2 * gap + pad;
  // From the panel's top: the end of START OVER, then REWIND below the answer.
  const startOverEnd = pad + buttonsDy + 2 * buttonH + gap;
  const rewindDy = startOverEnd + Math.round(2 * rewindGap + textHeight(textScale(shape)) - 0.5);
  const tallest = rewindDy + buttonH + pad;
  const panel = {
    x: centredX(shape, w),
    // Centred, or higher if REWIND would otherwise not fit below: whether it
    // will be there isn't known yet, and the panel mustn't jump when it is.
    y: Math.min(Math.round((shape.h - h) / 2), shape.h - tallest - 2),
    w,
    h: h + Math.round((withRewind ? tallest - h : grow) * answerOpen),
  };
  const x = panel.x + pad;
  const rowW = w - 2 * pad;
  const halfW = Math.floor((rowW - gap) / 2);
  const rowY = (row: number): number => panel.y + pad + buttonsDy + row * (buttonH + gap);
  return {
    panel,
    titleY: panel.y + pad,
    lineY: panel.y + pad + lineDy,
    undo: { x, y: rowY(0), w: halfW, h: buttonH },
    newDeal: { x: x + rowW - halfW, y: rowY(0), w: halfW, h: buttonH },
    startOver: { x, y: rowY(1), w: rowW, h: buttonH },
    ask: { x, y: rowY(2), w: rowW, h: buttonH },
    answerY: panel.y + startOverEnd + (withRewind ? rewindGap : answerGap),
    rewind: { x, y: panel.y + rewindDy, w: rowW, h: buttonH },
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

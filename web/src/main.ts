import { Game } from "@caheinz2/solitaire-core";
import type { Card, Move } from "@caheinz2/solitaire-core";
import { buildBackground } from "./background";
import {
  BAR_H,
  CARD_H,
  CARD_W,
  HUD_H,
  MAX_SCREEN_H,
  SCREEN_H,
  SCREEN_W,
  cardId,
  computeLayout,
  hitTestCard,
  overlapArea,
  pointInRect,
} from "./layout";
import type { BoardView, CardPlacement, Layout, Rect } from "./layout";
import { hintHighlight, hintMoves, nextHintIndex, playMove } from "./hints";
import type { HintHighlight, HintTarget } from "./hints";
import {
  autoFoundationStep,
  smartTargets,
  sourceForLocation,
  tryTargets,
} from "./moves";
import type { MoveSource, MoveTarget } from "./moves";
import { PALETTE } from "./palette";
import { drawText, textWidth } from "./pixel-font";
import { mulberry32, randomSeed } from "./rng";
import { createSpriteSheet } from "./sprites";
import { UndoGroups } from "./undo-groups";
import {
  formatTime,
  loadStats,
  recordGameStarted,
  recordWin,
} from "./stats";
import type { Stats } from "./stats";

// ---------------------------------------------------------------------------
// Canvas setup

// The board is drawn at its native low resolution into `buffer`, then copied
// to the on-screen canvas at full device resolution with nearest-neighbour
// scaling. Doing the upscale ourselves keeps pixels crisp in every browser,
// instead of relying on CSS image-rendering support.
const canvas = document.querySelector<HTMLCanvasElement>("#screen");
const frame = document.querySelector<HTMLElement>("#frame");
const screenCtxOrNull = canvas?.getContext("2d");
const buffer = document.createElement("canvas");
const ctxOrNull = buffer.getContext("2d");
if (!canvas || !frame || !screenCtxOrNull || !ctxOrNull) {
  throw new Error("Missing #screen canvas");
}
const screenCtx: CanvasRenderingContext2D = screenCtxOrNull;
const ctx: CanvasRenderingContext2D = ctxOrNull;
buffer.width = SCREEN_W;
buffer.height = SCREEN_H;

const sprites = createSpriteSheet();
let screenH = SCREEN_H;
let background = buildBackground(screenH);

// Portrait screens get a taller logical board instead of letterboxing.
const fitToWindow = (): void => {
  const aspectHeight = Math.round(
    (SCREEN_W * window.innerHeight) / window.innerWidth,
  );
  const nextH = Math.min(MAX_SCREEN_H, Math.max(SCREEN_H, aspectHeight));
  if (nextH !== screenH) {
    screenH = nextH;
    buffer.height = screenH;
    background = buildBackground(screenH);
    relayout();
  }

  const fit = Math.min(
    window.innerWidth / SCREEN_W,
    window.innerHeight / screenH,
  );
  // Whole-number scaling keeps pixels square when there's room for it.
  const scale = fit >= 2 ? Math.floor(fit) : fit;
  const cssW = Math.floor(SCREEN_W * scale);
  const cssH = Math.floor(screenH * scale);
  const dpr = window.devicePixelRatio || 1;
  frame.style.width = `${cssW}px`;
  frame.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  ctx.imageSmoothingEnabled = false;
  screenCtx.imageSmoothingEnabled = false;
};

const presentBuffer = (): void => {
  screenCtx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
};

// ---------------------------------------------------------------------------
// Game session

type Session = {
  game: Game;
  seed: number;
  moves: number;
  startedAt: number | null;
  finishedSeconds: number | null;
  // Stats count a deal's win once, even if it is undone and won again.
  winRecorded: boolean;
  // Sending playable cards to the foundations, one every AUTO_STEP_MS.
  autoPlaying: boolean;
  undoGroups: UndoGroups;
  // Cards the player just pulled down from a foundation. Auto-play leaves
  // them alone until they are covered or moved, or it would undo the pull.
  heldBack: Set<string>;
  // No move can make progress any more (see Game.isStuck).
  stuck: boolean;
};

// The hint cycle: the useful moves when HINT was first pressed, and which
// one is showing. Any move clears it, so the next press starts afresh.
type HintState = { moves: ReadonlyArray<Move>; index: number; shownAt: number };
let hint: HintState | null = null;

// The NO MOVES LEFT notice waits for auto-play and the last card to settle.
// It comes up once each time the game becomes stuck: once dismissed (or
// after its UNDO), it stays away while the player cycles the deck or undoes,
// until the game gets going again and then gets stuck again.
const STUCK_DELAY_MS = 600;
let stuckDismissed = false;
let stuckVisibleAt = 0;

let stats: Stats = loadStats();
let session: Session = createSession(seedFromHash() ?? randomSeed());
let board: BoardView = readBoard();
let layout: Layout = computeLayout(board, screenH);

function createSession(seed: number): Session {
  history.replaceState(null, "", `#${seed}`);
  const game = Game.create({ rng: mulberry32(seed) });
  return {
    game,
    seed,
    moves: 0,
    startedAt: null,
    finishedSeconds: null,
    winRecorded: false,
    autoPlaying: false,
    undoGroups: new UndoGroups(),
    heldBack: new Set(),
    stuck: game.isStuck,
  };
}

function seedFromHash(): number | null {
  const seed = Number.parseInt(location.hash.slice(1), 10);
  return Number.isInteger(seed) && seed > 0 ? seed : null;
}

function relayout(): void {
  layout = computeLayout(board, screenH);
}

function readBoard(): BoardView {
  const { game } = session;
  return {
    stock: game.stock,
    waste: game.waste,
    foundations: game.foundations,
    tableau: game.tableau,
  };
}

const elapsedSeconds = (): number => {
  if (session.finishedSeconds !== null) {
    return session.finishedSeconds;
  }
  return session.startedAt === null
    ? 0
    : Math.floor((performance.now() - session.startedAt) / 1000);
};

// Called after every successful game action. delta is the change in the
// player's move count (0 for auto-play moves).
const afterMove = (delta: number): void => {
  if (session.startedAt === null && delta > 0) {
    session.startedAt = performance.now();
    stats = recordGameStarted(stats);
  }
  session.moves = Math.max(0, session.moves + delta);
  wasteSteps = [];
  board = readBoard();
  layout = computeLayout(board, screenH);
  hint = null;
  const wasStuck = session.stuck;
  session.stuck = session.game.isStuck;
  if (session.stuck && !wasStuck) {
    stuckDismissed = false;
  }
  stuckVisibleAt = performance.now() + STUCK_DELAY_MS;

  if (session.game.isWon && session.finishedSeconds === null) {
    session.finishedSeconds = elapsedSeconds();
    session.autoPlaying = false;
    if (!session.winRecorded) {
      session.winRecorded = true;
      stats = recordWin(stats, session.finishedSeconds);
    }
    startConfetti();
  }
};

// A drag remembers where its cards came from, so anything that changes the
// board under it (draw, undo, new deal) drops it first. Auto-play waits for
// the drag to end instead.
const cancelDrag = (): void => {
  drag = null;
};

// ---------------------------------------------------------------------------
// Auto-play: after every player action (and each deal), every card that can
// go to a foundation slides there one at a time, so each move animates and
// the card it uncovers flips or the waste fan shifts before the next one.

// Wait for the player's card to land (or the deal to finish) before starting.
const AUTO_START_MS = 220;
const AUTO_AFTER_DEAL_MS = 1300;
const AUTO_STEP_MS = 170;
let nextAutoAt = 0;

const stopAutoPlay = (): void => {
  session.autoPlaying = false;
  session.undoGroups.closeAutoPlay();
};

const startAutoPlay = (delayMs: number): void => {
  session.autoPlaying = true;
  nextAutoAt = performance.now() + delayMs;
};

// Called after a successful player move: one undo group, then auto-play.
const afterPlayerMove = (): void => {
  stopAutoPlay();
  session.undoGroups.startPlayerMove();
  afterMove(1);
  if (session.finishedSeconds === null) startAutoPlay(AUTO_START_MS);
};

const wasteMoving = (now: number): boolean =>
  layout.cards.some((placement) => {
    if (placement.location.kind !== "waste") return false;
    const motion = motions.get(placement.id);
    const target = targetOf(placement, now);
    // updateMotions snaps a card onto its target once it is close, so a
    // card at rest sits exactly on it (the same test isFloating uses).
    return !!motion && (motion.x !== target.x || motion.y !== target.y);
  });

const autoPlayStep = (now: number): void => {
  // Hold off while the player is holding cards or a draw is still dealing,
  // and until the waste has come to rest: right after a draw the old fan is
  // still tucking under the new cards, and taking the top card then would
  // show the old cards sliding left behind the new ones shifting right.
  // (Tableau auto-plays wait too; the fan settles in under 200ms.)
  const dealing = wasteSteps.length > 0 && now < (wasteSteps.at(-1)?.at ?? 0);
  if (!session.autoPlaying || now < nextAutoAt || drag || dealing || wasteMoving(now)) {
    return;
  }
  // A held-back card is released once it is no longer on top of a pile.
  const tops = new Set(board.tableau.flatMap((pile) => pile.slice(-1).map(cardId)));
  for (const id of session.heldBack) if (!tops.has(id)) session.heldBack.delete(id);
  const skip = (card: Card): boolean => session.heldBack.has(cardId(card));
  if (autoFoundationStep(session.game, board, skip)) {
    session.undoGroups.addAutoMove();
    nextAutoAt = now + AUTO_STEP_MS;
    afterMove(0);
  } else {
    stopAutoPlay();
  }
};

const draw = (): void => {
  cancelDrag();
  const previousWasteLength = board.waste.length;
  const recycled = board.stock.length === 0;
  if (session.game.draw()) {
    afterPlayerMove();
    animateDraw(previousWasteLength, recycled);
  }
};

const undo = (): void => {
  // Nothing to undo: leave a running auto-play (e.g. the deal's aces) alone.
  if (!session.undoGroups.canUndo) return;
  cancelDrag();
  stopAutoPlay();
  const group = session.undoGroups.takeUndo();
  if (!group) return;
  let undone = 0;
  while (undone < group.coreMoves && session.game.undo()) undone += 1;
  if (undone > 0) {
    if (session.finishedSeconds !== null) {
      session.finishedSeconds = null;
      confetti.length = 0;
    }
    // Undo doesn't start auto-play, or it would replay what was just undone.
    afterMove(group.counted ? -1 : 0);
  }
};

const newGame = (seed = randomSeed()): void => {
  cancelDrag();
  wasteSteps = [];
  session = createSession(seed);
  board = readBoard();
  layout = computeLayout(board, screenH);
  hint = null;
  stuckDismissed = false;
  stuckVisibleAt = performance.now() + AUTO_AFTER_DEAL_MS + STUCK_DELAY_MS;
  confetti.length = 0;
  dealAnimation();
  startDealAutoPlay();
};

// Each press of HINT shows the next useful move. With none left, it brings
// back the NO MOVES LEFT notice instead.
const showHint = (): void => {
  if (session.finishedSeconds !== null) return;
  const now = performance.now();
  // Once a highlight has faded, the next press starts again from the best move.
  if (hint && now - hint.shownAt > HINT_MS) hint = null;
  if (hint) {
    hint = { ...hint, index: nextHintIndex(hint.index, hint.moves.length), shownAt: now };
    return;
  }
  const moves = hintMoves(session.game.usefulMoves(), board, session.heldBack);
  if (moves.length === 0) {
    stuckDismissed = false;
    stuckVisibleAt = now;
    return;
  }
  hint = { moves, index: 0, shownAt: now };
};

const stuckNoticeShown = (now: number): boolean =>
  session.stuck &&
  !stuckDismissed &&
  !session.autoPlaying &&
  session.finishedSeconds === null &&
  now >= stuckVisibleAt;

// Aces showing in a fresh deal go up once the deal has landed.
function startDealAutoPlay(): void {
  session.undoGroups.startDeal();
  startAutoPlay(AUTO_AFTER_DEAL_MS);
}

// ---------------------------------------------------------------------------
// Card motion: every card eases toward its layout position, so moves, undo,
// draws and deals all animate the same way.

type Motion = {
  x: number;
  y: number;
  faceUp: boolean;
  flipStartedAt: number;
  flipMs: number;
  previousFaceUp: boolean;
  delayUntil: number;
};

const motions = new Map<string, Motion>();
const FLIP_MS = 160;
const DRAW_STAGGER_MS = 110;
const DRAW_FLIP_MS = 90;
const DRAW_SETTLE_MS = 260;

// Drawn cards are dealt off the deck one at a time, filling the fan left
// to right: each goes straight to its final slot, next to the deck first.
// The old fan holds still underneath until the new cards have landed, then
// tucks under them. Drawn cards not yet dealt wait face down on the stock.
// On a recycle, the drawn cards come from the bottom of the old waste, so
// they first travel back to the stock with everything else.
type WasteStep = {
  at: number;
  positions: Map<string, { x: number; y: number }>;
  inDeck: Set<string>;
  // Old fan cards: they stay under the new ones for the whole draw.
  sinking: Set<string>;
  // While a recycled waste flies back to the deck: card ids from the bottom
  // of the old waste pile to its top, so the pile keeps its stacking order.
  returnOrder?: string[];
};
let wasteSteps: WasteStep[] = [];

const wastePositions = (waste: BoardView["waste"]): WasteStep["positions"] => {
  const positions: WasteStep["positions"] = new Map();
  for (const placement of computeLayout({ ...board, waste }, screenH).cards) {
    if (placement.location.kind === "waste") {
      positions.set(placement.id, { x: placement.x, y: placement.y });
    }
  }
  return positions;
};

function animateDraw(previousWasteLength: number, recycled: boolean): void {
  const now = performance.now();
  const baseLength = recycled ? 0 : previousWasteLength;
  const oldIds = board.waste.slice(0, baseLength).map(cardId);
  const drawnIds = board.waste.slice(baseLength).map(cardId);
  const oldPositions = wastePositions(board.waste.slice(0, baseLength));
  const finalPositions = wastePositions(board.waste);
  const deckTop =
    layout.cards.filter((placement) => placement.location.kind === "stock").at(-1) ??
    layout.stock;
  // A short draw (the last 1-2 cards of the deck) leaves some old cards
  // showing, so the old fan slides left while the new cards are dealt.
  // A full draw covers the whole old fan, which then just stays put.
  const shiftFirst = !recycled && oldIds.length > 0 && drawnIds.length < 3;
  const start = now + (recycled ? DRAW_SETTLE_MS : 0);

  const step = (at: number, dealt: number, settled: boolean): WasteStep => {
    const positions: WasteStep["positions"] = new Map();
    const inDeck = new Set<string>();
    for (const id of oldIds) {
      const position = (settled ? finalPositions : oldPositions).get(id);
      if (position) positions.set(id, position);
    }
    drawnIds.forEach((id, index) => {
      const position = index < dealt ? finalPositions.get(id) : undefined;
      if (position) {
        positions.set(id, position);
      } else {
        inDeck.add(id);
        positions.set(id, { x: deckTop.x, y: deckTop.y });
      }
    });
    return { at, positions, inDeck, sinking: new Set(oldIds) };
  };

  const first = step(now, 0, shiftFirst);
  if (recycled) {
    const stockIds = board.stock.map(cardId).reverse();
    first.returnOrder = [...drawnIds, ...stockIds];
  }
  const steps = [first];
  drawnIds.forEach((_id, index) => {
    steps.push(step(start + index * DRAW_STAGGER_MS, index + 1, shiftFirst));
  });
  const lastDeal = start + (drawnIds.length - 1) * DRAW_STAGGER_MS;
  steps.push(step(lastDeal + DRAW_SETTLE_MS, drawnIds.length, true));
  wasteSteps = steps;
}

const currentWasteStep = (now: number): WasteStep | undefined => {
  let current: WasteStep | undefined;
  for (const step of wasteSteps) {
    if (step.at <= now) current = step;
  }
  return current;
};

// Where a card is heading right now: its layout slot, unless a draw is
// still stepping the waste fan along.
const targetOf = (
  placement: CardPlacement,
  now: number,
): { x: number; y: number } => {
  if (placement.location.kind !== "waste") return placement;
  return currentWasteStep(now)?.positions.get(placement.id) ?? placement;
};

// Drawn cards still waiting in the deck show their backs.
const shownFaceUp = (placement: CardPlacement, now: number): boolean =>
  placement.card.faceUp &&
  !(placement.location.kind === "waste" && currentWasteStep(now)?.inDeck.has(placement.id));

const stockOrigin = (): { x: number; y: number } => layout.stock;

function dealAnimation(): void {
  const now = performance.now();
  motions.clear();
  let order = 0;
  for (const placement of layout.cards) {
    const origin = stockOrigin();
    const isTableau = placement.location.kind === "tableau";
    motions.set(placement.id, {
      x: origin.x,
      y: origin.y,
      faceUp: false,
      previousFaceUp: false,
      flipStartedAt: 0,
      flipMs: FLIP_MS,
      delayUntil: isTableau ? now + 120 + order * 28 : now,
    });
    if (isTableau) {
      order += 1;
    }
  }
}

const updateMotions = (now: number, dt: number): void => {
  const ease = 1 - Math.pow(0.7, dt / 16.7);
  for (const placement of layout.cards) {
    let motion = motions.get(placement.id);
    if (!motion) {
      motion = {
        x: placement.x,
        y: placement.y,
        faceUp: placement.card.faceUp,
        previousFaceUp: placement.card.faceUp,
        flipStartedAt: 0,
        flipMs: FLIP_MS,
        delayUntil: 0,
      };
      motions.set(placement.id, motion);
    }
    if (now < motion.delayUntil) {
      continue;
    }
    const faceUp = shownFaceUp(placement, now);
    if (motion.faceUp !== faceUp) {
      motion.previousFaceUp = motion.faceUp;
      motion.faceUp = faceUp;
      motion.flipStartedAt = now;
      // Cards dealt during a draw flip quickly as they leave the deck.
      motion.flipMs =
        placement.location.kind === "waste" && wasteSteps.length > 0
          ? DRAW_FLIP_MS
          : FLIP_MS;
    }
    if (isDragged(placement.id)) {
      continue;
    }
    const target = targetOf(placement, now);
    motion.x += (target.x - motion.x) * ease;
    motion.y += (target.y - motion.y) * ease;
    if (Math.abs(target.x - motion.x) < 0.4) motion.x = target.x;
    if (Math.abs(target.y - motion.y) < 0.4) motion.y = target.y;
  }
  const lastStep = wasteSteps.at(-1);
  if (lastStep && now > lastStep.at + 1000) {
    wasteSteps = [];
  }
};

const isDragged = (id: string): boolean =>
  drag !== null && drag.active && drag.ids.has(id);

// Cards being dragged or still easing into place draw above settled cards,
// except old waste cards tucking under a freshly dealt fan.
const isFloating = (placement: CardPlacement, now: number): boolean => {
  const motion = motions.get(placement.id);
  if (currentWasteStep(now)?.sinking.has(placement.id)) {
    return false;
  }
  return (
    isDragged(placement.id) ||
    (!!motion && (motion.x !== placement.x || motion.y !== placement.y))
  );
};

// ---------------------------------------------------------------------------
// Shake feedback for taps that lead nowhere.

let shake: { ids: Set<string>; until: number } | null = null;

const shakeCards = (ids: ReadonlyArray<string>): void => {
  shake = { ids: new Set(ids), until: performance.now() + 260 };
};

const shakeOffset = (id: string, now: number): number => {
  if (!shake || now > shake.until || !shake.ids.has(id)) {
    return 0;
  }
  return Math.round(Math.sin((shake.until - now) / 22) * 2);
};

// ---------------------------------------------------------------------------
// Ambient dust and win confetti

type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string };

const dust: Particle[] = Array.from({ length: 16 }, () => ({
  x: Math.random() * SCREEN_W,
  y: Math.random() * screenH,
  vx: (Math.random() - 0.5) * 0.004,
  vy: -0.002 - Math.random() * 0.004,
  life: Math.random() * Math.PI * 2,
  color: PALETTE.goldDim,
}));

const confetti: Particle[] = [];
const CONFETTI_COLORS = [PALETTE.gold, PALETTE.red, PALETTE.backLight, PALETTE.cardFace];

function startConfetti(): void {
  for (let index = 0; index < 90; index += 1) {
    confetti.push({
      x: Math.random() * SCREEN_W,
      y: -Math.random() * screenH * 0.8,
      vx: (Math.random() - 0.5) * 0.01,
      vy: 0.015 + Math.random() * 0.02,
      life: Math.random() * Math.PI * 2,
      color: CONFETTI_COLORS[index % CONFETTI_COLORS.length] ?? PALETTE.gold,
    });
  }
}

const updateParticles = (dt: number): void => {
  for (const mote of dust) {
    mote.x = (mote.x + mote.vx * dt + SCREEN_W) % SCREEN_W;
    mote.y += mote.vy * dt;
    mote.life += dt * 0.0015;
    if (mote.y < -2) {
      mote.y = screenH + 2;
      mote.x = Math.random() * SCREEN_W;
    }
  }
  for (const bit of confetti) {
    bit.life += dt * 0.006;
    bit.x += (bit.vx + Math.sin(bit.life) * 0.008) * dt;
    bit.y += bit.vy * dt;
    if (bit.y > screenH + 2) {
      bit.y = -2;
    }
  }
};

// ---------------------------------------------------------------------------
// Buttons (bottom bar and win panel)

type Button = {
  id: "undo" | "new" | "hint" | "again";
  label: string;
  rect: Rect;
  enabled: boolean;
};

const barY = (): number => screenH - BAR_H + 3;

const bottomButtons = (): Button[] => [
  { id: "undo", label: "UNDO", rect: { x: 7, y: barY(), w: 25, h: 10 }, enabled: session.undoGroups.canUndo },
  { id: "new", label: "NEW", rect: { x: 36, y: barY(), w: 21, h: 10 }, enabled: true },
  {
    id: "hint",
    label: "HINT",
    rect: { x: 61, y: barY(), w: 25, h: 10 },
    enabled: session.finishedSeconds === null,
  },
];

const panel = (): Rect => ({ x: 40, y: Math.round(screenH / 2 - 46), w: SCREEN_W - 80, h: 72 });
const againButton = (): Button => {
  const PANEL = panel();
  return {
    id: "again",
    label: "DEAL AGAIN",
    rect: { x: Math.round(SCREEN_W / 2 - 25), y: PANEL.y + PANEL.h - 18, w: 50, h: 11 },
    enabled: true,
  };
};

// A smaller panel than the win screen: being stuck isn't the end of the
// world, and the board stays visible around it.
const stuckPanel = (): Rect => ({ x: 34, y: Math.round(screenH / 2 - 34), w: SCREEN_W - 68, h: 52 });
const stuckButtons = (): Button[] => {
  const PANEL = stuckPanel();
  const y = PANEL.y + PANEL.h - 16;
  const center = Math.round(SCREEN_W / 2);
  return [
    { id: "undo", label: "UNDO", rect: { x: center - 29, y, w: 25, h: 10 }, enabled: session.undoGroups.canUndo },
    { id: "new", label: "NEW", rect: { x: center + 4, y, w: 25, h: 10 }, enabled: true },
  ];
};

const activeButtons = (): Button[] => {
  if (session.finishedSeconds !== null) return [againButton(), ...bottomButtons()];
  if (stuckNoticeShown(performance.now())) return [...stuckButtons(), ...bottomButtons()];
  return bottomButtons();
};

const pressButton = (button: Button): void => {
  if (!button.enabled) return;
  // Undoing from the notice (or anywhere) means the player has seen it.
  if (button.id === "undo" && stuckNoticeShown(performance.now())) stuckDismissed = true;
  if (button.id === "undo") undo();
  if (button.id === "new" || button.id === "again") newGame();
  if (button.id === "hint") showHint();
};

// ---------------------------------------------------------------------------
// Input: drag to move, tap to auto-play, tap stock to draw.

type Drag = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  source: MoveSource;
  ids: Set<string>;
  placements: CardPlacement[];
  startX: number;
  startY: number;
  grabX: number;
  grabY: number;
  pointerX: number;
  pointerY: number;
  active: boolean;
};

let drag: Drag | null = null;

const toLogical = (event: PointerEvent): { x: number; y: number } => {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * SCREEN_W,
    y: ((event.clientY - rect.top) / rect.height) * screenH,
  };
};

const placementsFrom = (hit: CardPlacement): CardPlacement[] => {
  const { location } = hit;
  if (location.kind !== "tableau") return [hit];
  return layout.cards.filter(
    (placement) =>
      placement.location.kind === "tableau" &&
      placement.location.tableauIndex === location.tableauIndex &&
      placement.location.index >= location.index,
  );
};

canvas.addEventListener("contextmenu", (event) => event.preventDefault());

canvas.addEventListener("pointerdown", (event) => {
  // Primary button only, and one pointer at a time (a second finger is ignored).
  if (event.button !== 0 || drag) return;
  const { x, y } = toLogical(event);
  const button = activeButtons().find((candidate) => pointInRect(candidate.rect, x, y));
  if (button) {
    pressButton(button);
    return;
  }
  if (session.finishedSeconds !== null) return;
  // Tapping anywhere else just closes the notice, so the player can look.
  if (stuckNoticeShown(performance.now())) {
    stuckDismissed = true;
    return;
  }

  const hit = hitTestCard(layout, x, y);
  if ((!hit && pointInRect(layout.stock, x, y)) || hit?.location.kind === "stock") {
    draw();
    return;
  }
  if (!hit) return;

  const source = sourceForLocation(hit.location, board);
  if (!source) {
    shakeCards([hit.id]);
    return;
  }

  const placements = placementsFrom(hit);
  drag = {
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    source,
    ids: new Set(placements.map((placement) => placement.id)),
    placements,
    startX: x,
    startY: y,
    // Measured from the layout slot (as hit-testing is), not the animated
    // position, so grabbing a card that is still flying in drops correctly.
    grabX: x - hit.x,
    grabY: y - hit.y,
    pointerX: x,
    pointerY: y,
    active: false,
  };
  canvas.setPointerCapture(event.pointerId);
});

// Movement (in CSS px) before a press counts as a drag instead of a tap.
const DRAG_THRESHOLD_PX = 6;

canvas.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const { x, y } = toLogical(event);
  drag.pointerX = x;
  drag.pointerY = y;
  const moved = Math.hypot(
    event.clientX - drag.startClientX,
    event.clientY - drag.startClientY,
  );
  if (!drag.active && moved > DRAG_THRESHOLD_PX) {
    drag.active = true;
  }
  if (drag.active) {
    const first = drag.placements[0];
    for (const placement of drag.placements) {
      const motion = motions.get(placement.id);
      if (motion && first) {
        motion.x = x - drag.grabX;
        motion.y = y - drag.grabY + (placement.y - first.y);
      }
    }
  }
});

const dropTargets = (current: Drag): MoveTarget[] => {
  const draggedRect: Rect = {
    x: current.pointerX - current.grabX,
    y: current.pointerY - current.grabY,
    w: CARD_W,
    h: CARD_H,
  };
  const candidates: { target: MoveTarget; area: number }[] = [];
  layout.foundations.forEach((rect, index) => {
    candidates.push({
      target: { kind: "foundation", foundationIndex: index as 0 | 1 | 2 | 3 },
      area: overlapArea(draggedRect, rect),
    });
  });
  layout.tableau.forEach((rect, index) => {
    candidates.push({
      target: { kind: "tableau", tableauIndex: index as 0 | 1 | 2 | 3 | 4 | 5 | 6 },
      area: overlapArea(draggedRect, { ...rect, h: rect.h + 12 }),
    });
  });
  const ranked = candidates
    .filter((candidate) => candidate.area > 0)
    .sort((a, b) => b.area - a.area)
    .map((candidate) => candidate.target);
  // Released mostly over its own pile: put it back, don't try a neighbour.
  const best = ranked[0];
  if (best && isSourcePile(current.source, best)) return [];
  return ranked;
};

const isSourcePile = (source: MoveSource, target: MoveTarget): boolean =>
  (source.kind === "tableau" &&
    target.kind === "tableau" &&
    source.tableauIndex === target.tableauIndex) ||
  (source.kind === "foundation" &&
    target.kind === "foundation" &&
    source.foundationIndex === target.foundationIndex);

const endDrag = (cancelled: boolean): void => {
  const current = drag;
  drag = null;
  if (!current || cancelled) return;

  const targets = current.active
    ? dropTargets(current)
    : smartTargets(current.source, board);
  const pulledDown =
    current.source.kind === "foundation"
      ? board.foundations[current.source.foundationIndex].cards.at(-1)
      : undefined;
  if (tryTargets(session.game, current.source, targets)) {
    if (pulledDown) session.heldBack.add(cardId(pulledDown));
    afterPlayerMove();
  } else if (!current.active) {
    shakeCards([...current.ids]);
  }
};

canvas.addEventListener("pointerup", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(false);
});
canvas.addEventListener("pointercancel", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(true);
});
// Safety net: if the browser drops the capture without a pointerup, clear the
// drag so later presses aren't ignored. (After a normal pointerup, drag is
// already null and this does nothing.)
canvas.addEventListener("lostpointercapture", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(true);
});

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "z" && (event.ctrlKey || event.metaKey)) {
    undo();
  } else if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  } else if (key === " " || key === "d") {
    // Like a tap, a draw key first just closes the notice.
    if (stuckNoticeShown(performance.now())) stuckDismissed = true;
    else if (session.finishedSeconds === null) draw();
  } else if (key === "u" || key === "backspace") {
    undo();
  } else if (key === "n") {
    newGame();
  } else if (key === "h") {
    showHint();
  } else if (key === "escape" && stuckNoticeShown(performance.now())) {
    stuckDismissed = true;
  } else {
    return;
  }
  event.preventDefault();
});

window.addEventListener("hashchange", () => {
  const seed = seedFromHash();
  if (seed !== null && seed !== session.seed) newGame(seed);
});

// ---------------------------------------------------------------------------
// Rendering

// ---------------------------------------------------------------------------
// Hint highlight: the cards to move get a gold outline and nudge toward
// where they go, which is outlined too. For a draw, the deck does.

const HINT_MS = 2600;
const HINT_NUDGE_MS = 700;
const HINT_FADE_MS = 300;

type FrameHint = {
  highlight: HintHighlight;
  source: Rect;
  target: Rect | null;
  nudge: { x: number; y: number };
  alpha: number;
};
let frameHint: FrameHint | null = null;

const cardRectAt = (x: number, y: number): Rect => ({ x, y, w: CARD_W, h: CARD_H });

const boundingRect = (rects: ReadonlyArray<Rect>): Rect | null => {
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.w));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
};

const hintTargetRect = (target: HintTarget): Rect => {
  const topOf = (match: (placement: CardPlacement) => boolean): Rect | null => {
    const top = layout.cards.filter(match).at(-1);
    return top ? cardRectAt(top.x, top.y) : null;
  };
  switch (target.kind) {
    case "waste":
      return topOf((placement) => placement.location.kind === "waste") ??
        cardRectAt(layout.waste.x, layout.waste.y);
    case "foundation": {
      const slot = layout.foundations[target.foundationIndex] ?? layout.stock;
      return cardRectAt(slot.x, slot.y);
    }
    case "tableau": {
      const slot = layout.tableau[target.tableauIndex] ?? layout.stock;
      return topOf(
        (placement) =>
          placement.location.kind === "tableau" &&
          placement.location.tableauIndex === target.tableauIndex,
      ) ?? cardRectAt(slot.x, slot.y);
    }
  }
};

const computeFrameHint = (now: number): FrameHint | null => {
  const move = hint?.moves[hint.index];
  if (!hint || !move) return null;
  const age = now - hint.shownAt;
  if (age > HINT_MS) return null;
  const highlight = hintHighlight(move, board);
  const ids = new Set(highlight.sourceIds);
  const source =
    boundingRect(
      layout.cards
        .filter((placement) => ids.has(placement.id))
        .map((placement) => cardRectAt(placement.x, placement.y)),
    ) ?? layout.stock;
  const target = hintTargetRect(highlight.target);
  // Two quick bumps toward the target, then the outline carries on alone.
  const dx = target.x + target.w / 2 - (source.x + source.w / 2);
  const dy = target.y + target.h / 2 - (source.y + source.h / 2);
  const length = Math.hypot(dx, dy) || 1;
  const bump = age < HINT_NUDGE_MS ? Math.abs(Math.sin((Math.PI * age) / (HINT_NUDGE_MS / 2))) * 3 : 0;
  return {
    highlight,
    source,
    // A draw only needs the deck lit up; the waste is right next to it.
    target: highlight.fromStock ? null : target,
    nudge: { x: Math.round((dx / length) * bump), y: Math.round((dy / length) * bump) },
    alpha: Math.min(1, (HINT_MS - age) / HINT_FADE_MS) * (0.65 + 0.35 * Math.cos(age / 120)),
  };
};

const outlineRect = (rect: Rect, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(rect.x - 1, rect.y - 1, rect.w + 2, 1);
  ctx.fillRect(rect.x - 1, rect.y + rect.h, rect.w + 2, 1);
  ctx.fillRect(rect.x - 1, rect.y, 1, rect.h);
  ctx.fillRect(rect.x + rect.w, rect.y, 1, rect.h);
};

const drawHintOutlines = (shown: FrameHint): void => {
  ctx.globalAlpha = Math.max(0, shown.alpha);
  const { source, nudge } = shown;
  outlineRect({ ...source, x: source.x + nudge.x, y: source.y + nudge.y }, PALETTE.gold);
  if (shown.target) outlineRect(shown.target, PALETTE.goldDim);
  ctx.globalAlpha = 1;
};

const drawCard = (placement: CardPlacement, now: number, floating: boolean): void => {
  const motion = motions.get(placement.id);
  if (!motion) return;
  const nudge =
    frameHint?.highlight.sourceIds.includes(placement.id) && !isDragged(placement.id)
      ? frameHint.nudge
      : null;
  const x = Math.round(motion.x) + shakeOffset(placement.id, now) + (nudge?.x ?? 0);
  const y = Math.round(motion.y) + (nudge?.y ?? 0);

  const flipProgress = (now - motion.flipStartedAt) / motion.flipMs;
  const flipping = flipProgress < 1;
  const faceUp = flipping && flipProgress < 0.5 ? motion.previousFaceUp : motion.faceUp;
  // A flipping card narrows to its edge; its shadow narrows with it.
  const width = flipping
    ? Math.max(1, Math.round(CARD_W * Math.abs(1 - 2 * flipProgress)))
    : CARD_W;
  const left = x + Math.round((CARD_W - width) / 2);

  if (floating) {
    ctx.fillStyle = PALETTE.shadow;
    ctx.fillRect(left + 2, y + 3, width, CARD_H);
  } else if (placement.location.kind === "waste" && left > layout.waste.x) {
    // Fanned waste cards shade the covered card just left of their edge,
    // matching the 1px shaded edge every card sprite already has.
    ctx.fillStyle = PALETTE.cardShade;
    ctx.fillRect(left - 1, y + 1, 1, CARD_H - 2);
  }
  ctx.drawImage(
    faceUp ? sprites.face(placement.card) : sprites.back,
    left,
    y,
    width,
    CARD_H,
  );
};

const drawSlots = (): void => {
  const stockLabel = board.stock.length === 0 && board.waste.length > 0 ? "O" : "empty";
  ctx.drawImage(sprites.slots[stockLabel], layout.stock.x, layout.stock.y);
  ctx.drawImage(sprites.slots.empty, layout.waste.x, layout.waste.y);
  layout.foundations.forEach((rect) => ctx.drawImage(sprites.slots.A, rect.x, rect.y));
  layout.tableau.forEach((rect) => ctx.drawImage(sprites.slots.K, rect.x, rect.y));
};

const drawHud = (): void => {
  ctx.fillStyle = "rgba(12, 9, 18, 0.55)";
  ctx.fillRect(0, 0, SCREEN_W, HUD_H);
  drawText(ctx, `DEAL ${session.seed}`, 4, 3, PALETTE.textDim);
  const moves = `MOVES ${session.moves}`;
  drawText(ctx, moves, Math.round((SCREEN_W - textWidth(moves)) / 2), 3, PALETTE.text);
  const time = formatTime(elapsedSeconds());
  drawText(ctx, time, SCREEN_W - 4 - textWidth(time), 3, PALETTE.text);
};

const drawButton = (button: Button): void => {
  const { rect } = button;
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(rect.x, rect.y + 1, rect.w, rect.h);
  ctx.fillStyle = button.enabled ? PALETTE.back : PALETTE.slotDim;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.fillStyle = button.enabled ? PALETTE.backLight : PALETTE.slot;
  ctx.fillRect(rect.x, rect.y, rect.w, 1);
  const color = button.enabled ? PALETTE.text : PALETTE.textDim;
  drawText(
    ctx,
    button.label,
    rect.x + Math.round((rect.w - textWidth(button.label)) / 2),
    rect.y + Math.round((rect.h - 5) / 2),
    color,
  );
};

const drawBottomBar = (): void => {
  ctx.fillStyle = "rgba(12, 9, 18, 0.55)";
  ctx.fillRect(0, screenH - BAR_H, SCREEN_W, BAR_H);
  bottomButtons().forEach(drawButton);
};

const drawStuckNotice = (): void => {
  const PANEL = stuckPanel();
  ctx.fillStyle = "rgba(12, 9, 18, 0.3)";
  ctx.fillRect(0, 0, SCREEN_W, screenH);
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(PANEL.x - 1, PANEL.y - 1, PANEL.w + 2, PANEL.h + 3);
  ctx.fillStyle = PALETTE.feltDark;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  ctx.fillStyle = PALETTE.goldDim;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, 1);

  const title = "NO MOVES LEFT";
  drawText(ctx, title, Math.round((SCREEN_W - textWidth(title)) / 2), PANEL.y + 9, PALETTE.gold);
  const line = "UNDO OR TRY A NEW DEAL";
  drawText(ctx, line, Math.round((SCREEN_W - textWidth(line)) / 2), PANEL.y + 19, PALETTE.textDim);
  stuckButtons().forEach(drawButton);
};

const drawWinPanel = (now: number): void => {
  const PANEL = panel();
  ctx.fillStyle = "rgba(12, 9, 18, 0.5)";
  ctx.fillRect(0, 0, SCREEN_W, screenH);
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(PANEL.x - 1, PANEL.y - 1, PANEL.w + 2, PANEL.h + 3);
  ctx.fillStyle = PALETTE.feltDark;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, 1);

  const title = "YOU WIN!";
  const bob = Math.round(Math.sin(now / 300));
  drawText(ctx, title, Math.round((SCREEN_W - textWidth(title, 2)) / 2), PANEL.y + 10 + bob, PALETTE.gold, 2);

  const seconds = session.finishedSeconds ?? 0;
  const lines = [
    `MOVES ${session.moves}  TIME ${formatTime(seconds)}`,
    `WINS ${stats.won}/${stats.played}  BEST ${stats.bestSeconds === null ? "--:--" : formatTime(stats.bestSeconds)}`,
  ];
  lines.forEach((line, index) => {
    drawText(ctx, line, Math.round((SCREEN_W - textWidth(line)) / 2), PANEL.y + 30 + index * 9, PALETTE.text);
  });
  drawButton(againButton());
};

const drawParticles = (now: number): void => {
  for (const mote of dust) {
    if (Math.sin(mote.life) > 0.2) {
      ctx.fillStyle = mote.color;
      ctx.fillRect(Math.round(mote.x), Math.round(mote.y), 1, 1);
    }
  }
  for (const bit of confetti) {
    ctx.fillStyle = bit.color;
    const wide = Math.sin(bit.life + now / 200) > 0;
    ctx.fillRect(Math.round(bit.x), Math.round(bit.y), wide ? 2 : 1, wide ? 1 : 2);
  }
};

const render = (now: number): void => {
  frameHint = computeFrameHint(now);
  ctx.drawImage(background, 0, 0);
  drawParticles(now);
  drawHud();
  drawSlots();

  const floating: CardPlacement[] = [];
  for (const placement of layout.cards) {
    if (isFloating(placement, now)) {
      floating.push(placement);
    } else {
      drawCard(placement, now, false);
    }
  }
  // Dragged cards always on top; other in-flight cards keep layout order,
  // except a recycled waste, which keeps its old pile order on the way back.
  const returnOrder = currentWasteStep(now)?.returnOrder;
  if (returnOrder) {
    const rank = new Map(returnOrder.map((id, index) => [id, index]));
    floating.sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
  }
  floating.sort((a, b) => Number(isDragged(a.id)) - Number(isDragged(b.id)));
  floating.forEach((placement) => drawCard(placement, now, true));
  if (frameHint) drawHintOutlines(frameHint);

  drawBottomBar();
  if (session.finishedSeconds !== null) {
    drawWinPanel(now);
  } else if (stuckNoticeShown(now)) {
    drawStuckNotice();
  }
};

// ---------------------------------------------------------------------------
// Main loop

let lastFrame = performance.now();

const tick = (now: number): void => {
  const dt = Math.min(64, now - lastFrame);
  lastFrame = now;

  autoPlayStep(now);

  updateMotions(now, dt);
  updateParticles(dt);
  render(now);
  presentBuffer();
  requestAnimationFrame(tick);
};

window.addEventListener("resize", fitToWindow);
fitToWindow();
dealAnimation();
startDealAutoPlay();
requestAnimationFrame(tick);


// Dev-only read hook for browser-driven tests; stripped from production builds.
if (import.meta.env.DEV) {
  (window as unknown as { __solitaire: unknown }).__solitaire = {
    board: () => board,
    moves: () => session.moves,
    hint: () => (hint ? { moves: hint.moves, index: hint.index } : null),
    stuck: () => session.stuck,
    stuckNotice: () => stuckNoticeShown(performance.now()),
    // Plays a core move as if the player had made it, so browser tests can
    // reach a given position quickly.
    play: (move: Move): boolean => {
      if (move.kind === "draw") {
        const before = session.moves;
        draw();
        return session.moves !== before;
      }
      cancelDrag();
      if (!playMove(session.game, move)) return false;
      afterPlayerMove();
      return true;
    },
    usefulMoves: () => session.game.usefulMoves(),
  };
}

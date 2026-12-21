// Frame skipping (issue #88). The board used to be drawn and put on screen 60
// times a second even when nothing moved, which keeps a phone's CPU and GPU
// busy for nothing. Instead, each frame's canvas calls go to a FrameRecorder,
// which fingerprints them as they come and keeps them. A frame whose calls
// match the last frame shown would draw the same pixels, so it is skipped;
// any other frame is replayed onto the real canvas.
//
// This needs no list of things that can change the picture: whatever the
// frame draws (a card easing, a fading hint, the clock's next second, a
// background's flicker) changes its calls, so it is drawn. It relies on two
// things staying true: frames draw only through the calls below, and an image
// a frame draws never changes its pixels after it was first drawn (sprites and
// backgrounds are built once; a rebuilt one is a new canvas). That is why
// drawImage takes only canvases: a video, say, changes under the same identity.

// The canvas calls a frame may make. Drawing code takes a Painter, so using
// anything else is a type error rather than a call the recorder misses.
export type Painter = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "globalAlpha"
  | "lineWidth"
  | "imageSmoothingEnabled"
  | "fillRect"
  | "strokeRect"
> & {
  drawImage(image: HTMLCanvasElement, dx: number, dy: number): void;
  drawImage(image: HTMLCanvasElement, dx: number, dy: number, dw: number, dh: number): void;
  drawImage(
    image: HTMLCanvasElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
};

type Style = CanvasRenderingContext2D["fillStyle"];

const FILL_STYLE = 1;
const STROKE_STYLE = 2;
const GLOBAL_ALPHA = 3;
const LINE_WIDTH = 4;
const SMOOTHING = 5;
const FILL_RECT = 6;
const STROKE_RECT = 7;
// drawImage is recorded as DRAW_IMAGE + the number of coordinates (2, 4 or 8).
const DRAW_IMAGE = 10;
const INTEGER_TAG = 0x494e5431;
const FLOAT_TAG = 0x464c5432;

export class FrameRecorder implements Painter {
  // The frame being recorded: one entry per call in `ops`, its numbers in
  // `nums` and its strings, images and flags in `refs`, in call order. The
  // arrays are reused, so recording allocates nothing once warmed up.
  private readonly ops: number[] = [];
  private readonly nums: number[] = [];
  private readonly refs: unknown[] = [];
  // Two 32-bit hashes of the frame, mixed differently, so a false match is
  // vanishingly rare (and would only last until the picture next changes).
  // Each mixing step is invertible, so frames that differ in one value never
  // match.
  private hashA = 0;
  private hashB = 0;
  private shownA = 0;
  private shownB = 0;
  private hasShown = false;
  // Values as frames last set them, for code that reads them back. They are
  // not the real context's: resizing a canvas resets that one, not these.
  private fill: Style = "#000";
  private stroke: Style = "#000";
  private alpha = 1;
  private width = 1;
  private smoothing = true;

  private static readonly imageIds = new WeakMap<object, number>();
  private static nextImageId = 1;
  private readonly float = new Float64Array(1);
  private readonly words = new Uint32Array(this.float.buffer);

  // Starts recording a new frame.
  begin(): void {
    this.ops.length = 0;
    this.nums.length = 0;
    this.refs.length = 0;
    this.hashA = 0x811c9dc5;
    this.hashB = 0x9747b28c;
  }

  // True when the frame recorded since begin() makes exactly the calls of the
  // last frame replayed, so the canvas already shows it.
  get matchesShown(): boolean {
    return this.hasShown && this.hashA === this.shownA && this.hashB === this.shownB;
  }

  // Makes the recorded frame's calls on `target`, and remembers it as shown.
  replay(target: Painter): void {
    const { ops, nums, refs } = this;
    let n = 0;
    let r = 0;
    for (const op of ops) {
      switch (op) {
        case FILL_STYLE:
          target.fillStyle = refs[r++] as Style;
          break;
        case STROKE_STYLE:
          target.strokeStyle = refs[r++] as Style;
          break;
        case GLOBAL_ALPHA:
          target.globalAlpha = nums[n++] ?? 1;
          break;
        case LINE_WIDTH:
          target.lineWidth = nums[n++] ?? 1;
          break;
        case SMOOTHING:
          target.imageSmoothingEnabled = refs[r++] === true;
          break;
        case FILL_RECT:
        case STROKE_RECT: {
          const x = nums[n] ?? 0;
          const y = nums[n + 1] ?? 0;
          const w = nums[n + 2] ?? 0;
          const h = nums[n + 3] ?? 0;
          n += 4;
          if (op === FILL_RECT) target.fillRect(x, y, w, h);
          else target.strokeRect(x, y, w, h);
          break;
        }
        default: {
          const image = refs[r++] as HTMLCanvasElement;
          const a = nums[n] ?? 0;
          const b = nums[n + 1] ?? 0;
          if (op === DRAW_IMAGE + 2) {
            target.drawImage(image, a, b);
          } else if (op === DRAW_IMAGE + 4) {
            target.drawImage(image, a, b, nums[n + 2] ?? 0, nums[n + 3] ?? 0);
          } else {
            target.drawImage(
              image,
              a,
              b,
              nums[n + 2] ?? 0,
              nums[n + 3] ?? 0,
              nums[n + 4] ?? 0,
              nums[n + 5] ?? 0,
              nums[n + 6] ?? 0,
              nums[n + 7] ?? 0,
            );
          }
          n += op - DRAW_IMAGE;
        }
      }
    }
    this.shownA = this.hashA;
    this.shownB = this.hashB;
    this.hasShown = true;
  }

  // Forgets the frame shown, so the next one is replayed whatever it holds
  // (after the canvas was cleared by a resize, say).
  invalidate(): void {
    this.hasShown = false;
  }

  get fillStyle(): Style {
    return this.fill;
  }
  set fillStyle(value: Style) {
    this.fill = value;
    this.op(FILL_STYLE);
    this.ref(value);
  }

  get strokeStyle(): Style {
    return this.stroke;
  }
  set strokeStyle(value: Style) {
    this.stroke = value;
    this.op(STROKE_STYLE);
    this.ref(value);
  }

  get globalAlpha(): number {
    return this.alpha;
  }
  set globalAlpha(value: number) {
    this.alpha = value;
    this.op(GLOBAL_ALPHA);
    this.num(value);
  }

  get lineWidth(): number {
    return this.width;
  }
  set lineWidth(value: number) {
    this.width = value;
    this.op(LINE_WIDTH);
    this.num(value);
  }

  get imageSmoothingEnabled(): boolean {
    return this.smoothing;
  }
  set imageSmoothingEnabled(value: boolean) {
    this.smoothing = value;
    this.op(SMOOTHING);
    this.ref(value);
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    this.rect(FILL_RECT, x, y, w, h);
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    this.rect(STROKE_RECT, x, y, w, h);
  }

  drawImage(image: HTMLCanvasElement, dx: number, dy: number): void;
  drawImage(image: HTMLCanvasElement, dx: number, dy: number, dw: number, dh: number): void;
  drawImage(
    image: HTMLCanvasElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  // Named parameters rather than a rest array, so a call allocates nothing.
  drawImage(
    image: HTMLCanvasElement,
    a: number,
    b: number,
    c?: number,
    d?: number,
    e?: number,
    f?: number,
    g?: number,
    h?: number,
  ): void {
    const count = c === undefined ? 2 : e === undefined ? 4 : 8;
    this.op(DRAW_IMAGE + count);
    this.ref(image);
    this.num(a);
    this.num(b);
    if (count === 2) return;
    this.num(c ?? 0);
    this.num(d ?? 0);
    if (count === 4) return;
    this.num(e ?? 0);
    this.num(f ?? 0);
    this.num(g ?? 0);
    this.num(h ?? 0);
  }

  private rect(op: number, x: number, y: number, w: number, h: number): void {
    this.op(op);
    this.num(x);
    this.num(y);
    this.num(w);
    this.num(h);
  }

  private op(op: number): void {
    this.ops.push(op);
    this.mix(op);
  }

  private num(value: number): void {
    this.nums.push(value);
    // Tagged by kind, so an integer can't hash like part of a float. Any
    // integer that fits in 32 bits is exact as one word.
    if (Number.isInteger(value) && value >= -0x80000000 && value < 0x80000000) {
      this.mix(INTEGER_TAG);
      this.mix(value | 0);
    } else {
      this.float[0] = value;
      this.mix(FLOAT_TAG);
      this.mix(this.words[0] ?? 0);
      this.mix(this.words[1] ?? 0);
    }
  }

  private ref(value: unknown): void {
    this.refs.push(value);
    if (typeof value === "string") {
      this.mix(value.length);
      for (let i = 0; i < value.length; i += 1) this.mix(value.charCodeAt(i));
    } else if (typeof value === "boolean") {
      this.mix(value ? 1 : 0);
    } else if (typeof value === "object" && value !== null) {
      // Images (and any gradient or pattern) by identity.
      let id = FrameRecorder.imageIds.get(value);
      if (id === undefined) {
        id = FrameRecorder.nextImageId++;
        FrameRecorder.imageIds.set(value, id);
      }
      this.mix(id);
    }
  }

  // Both lanes multiply by an odd number and fold the high bits back down, so
  // a change in any bit reaches every bit of the hash.
  private mix(word: number): void {
    const a = Math.imul(this.hashA ^ word, 0x01000193);
    this.hashA = a ^ (a >>> 13);
    const b = Math.imul(this.hashB ^ word, 0x5bd1e995);
    this.hashB = b ^ (b >>> 15);
  }
}

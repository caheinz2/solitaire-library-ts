import { FrameRecorder } from "../src/frame-recorder";
import type { Painter } from "../src/frame-recorder";

// A stand-in canvas that logs every call made on it.
const loggingPainter = (): Painter & { calls: string[] } => {
  const calls: string[] = [];
  const painter = {
    calls,
    set fillStyle(value: unknown) {
      calls.push(`fillStyle=${String(value)}`);
    },
    set strokeStyle(value: unknown) {
      calls.push(`strokeStyle=${String(value)}`);
    },
    set globalAlpha(value: number) {
      calls.push(`globalAlpha=${value}`);
    },
    set lineWidth(value: number) {
      calls.push(`lineWidth=${value}`);
    },
    set imageSmoothingEnabled(value: boolean) {
      calls.push(`smoothing=${value}`);
    },
    fillRect: (...args: number[]) => calls.push(`fillRect(${args.join(",")})`),
    strokeRect: (...args: number[]) => calls.push(`strokeRect(${args.join(",")})`),
    drawImage: (image: { name: string }, ...args: number[]) =>
      calls.push(`drawImage(${image.name},${args.join(",")})`),
  };
  return painter as unknown as Painter & { calls: string[] };
};

const image = (name: string): HTMLCanvasElement => ({ name }) as unknown as HTMLCanvasElement;
const SPRITE = image("sprite");
const OTHER = image("other");

// A frame like the board's: every kind of call, with a value that varies.
const drawFrame = (painter: Painter, x: number, sprite = SPRITE): void => {
  painter.imageSmoothingEnabled = false;
  painter.fillStyle = "#123456";
  painter.fillRect(x, 2, 3, 4);
  painter.globalAlpha = 0.5;
  painter.strokeStyle = "#abcdef";
  painter.lineWidth = 2;
  painter.strokeRect(1.5, 2.5, 3, 4);
  painter.globalAlpha = 1;
  painter.drawImage(sprite, 10, 20);
  painter.drawImage(sprite, 10, 20, 30, 40);
  painter.drawImage(sprite, 0, 0, 5, 5, 10, 20, 30, 40);
};

const record = (recorder: FrameRecorder, draw: (painter: Painter) => void): boolean => {
  recorder.begin();
  draw(recorder);
  return recorder.matchesShown;
};

describe("FrameRecorder", () => {
  it("replays a frame's calls in order, with the same values", () => {
    const direct = loggingPainter();
    drawFrame(direct, 7);
    const target = loggingPainter();
    const recorder = new FrameRecorder();
    record(recorder, (painter) => drawFrame(painter, 7));
    recorder.replay(target);
    expect(target.calls).toEqual(direct.calls);
  });

  it("has nothing shown before the first replay", () => {
    expect(record(new FrameRecorder(), (painter) => drawFrame(painter, 1))).toBe(false);
  });

  it("matches a frame that repeats the one shown", () => {
    const recorder = new FrameRecorder();
    record(recorder, (painter) => drawFrame(painter, 1));
    recorder.replay(loggingPainter());
    expect(record(recorder, (painter) => drawFrame(painter, 1))).toBe(true);
    // Still matches after skipped frames.
    expect(record(recorder, (painter) => drawFrame(painter, 1))).toBe(true);
  });

  it("tells apart frames that differ in any value, image or order", () => {
    const recorder = new FrameRecorder();
    const shown = (draw: (painter: Painter) => void): void => {
      record(recorder, draw);
      recorder.replay(loggingPainter());
    };
    const variants: ReadonlyArray<(painter: Painter) => void> = [
      (painter) => drawFrame(painter, 2),
      (painter) => drawFrame(painter, 1.25),
      (painter) => drawFrame(painter, 1, OTHER),
      (painter) => {
        drawFrame(painter, 1);
        painter.fillRect(0, 0, 1, 1);
      },
      (painter) => {
        drawFrame(painter, 1);
        painter.fillStyle = "#123457";
      },
      (painter) => {
        painter.fillRect(1, 2, 3, 4);
        painter.fillStyle = "#123456";
      },
      (painter) => {
        painter.fillStyle = "#123456";
        painter.fillRect(1, 2, 3, 4);
      },
      (painter) => painter.drawImage(SPRITE, 1, 2, 3, 4),
      (painter) => painter.drawImage(SPRITE, 1, 2),
      (painter) => {
        painter.imageSmoothingEnabled = true;
      },
      (painter) => {
        drawFrame(painter, 1);
        painter.strokeStyle = "#abcdee";
      },
      (painter) => {
        drawFrame(painter, 1);
        painter.lineWidth = 3;
      },
      // The sign of two floats flipped, and an integer against a float just off it.
      (painter) => {
        drawFrame(painter, 1);
        painter.strokeRect(1.5, 2.5, 3, 4);
      },
      (painter) => drawFrame(painter, 1.0000001),
    ];
    for (const [index, draw] of variants.entries()) {
      shown((painter) => drawFrame(painter, 1));
      expect([index, record(recorder, draw)]).toEqual([index, false]);
    }
  });

  it("tells apart frames whose only change is the sign of two floats", () => {
    const recorder = new FrameRecorder();
    record(recorder, (painter) => painter.strokeRect(1.5, 2.5, 3, 4));
    recorder.replay(loggingPainter());
    expect(record(recorder, (painter) => painter.strokeRect(-1.5, -2.5, 3, 4))).toBe(false);
  });

  it("compares with the frame shown last, not any earlier one", () => {
    const recorder = new FrameRecorder();
    record(recorder, (painter) => drawFrame(painter, 1));
    recorder.replay(loggingPainter());
    record(recorder, (painter) => drawFrame(painter, 2));
    recorder.replay(loggingPainter());
    expect(record(recorder, (painter) => drawFrame(painter, 1))).toBe(false);
  });

  it("replays the next frame after invalidate, even if it matches", () => {
    const recorder = new FrameRecorder();
    record(recorder, (painter) => drawFrame(painter, 1));
    recorder.replay(loggingPainter());
    recorder.invalidate();
    expect(record(recorder, (painter) => drawFrame(painter, 1))).toBe(false);
  });

  it("reads back the values the frame set", () => {
    const recorder = new FrameRecorder();
    recorder.begin();
    recorder.fillStyle = "#010203";
    recorder.globalAlpha = 0.25;
    expect(recorder.fillStyle).toBe("#010203");
    expect(recorder.globalAlpha).toBe(0.25);
  });
});

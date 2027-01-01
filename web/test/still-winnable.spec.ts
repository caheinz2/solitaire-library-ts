import { RecordingGame } from "../src/recording-game";
import type { CoreMove } from "../src/recording-game";
import { RewindSearch } from "../src/rewind";
import type { RewindPoint } from "../src/rewind";
import { layoutOf } from "../src/search/cards.ts";
import {
  PositionFacts,
  dropsPositionCheck,
  hasWayBack,
  positionVerdict,
  searchPosition,
  searchSliceMs,
} from "../src/still-winnable";
import { takeBack } from "../src/undo-groups";
import { playUntilStuck } from "./simulated-player";

const finish = (search: RewindSearch, slice = Number.POSITIVE_INFINITY): RewindPoint => {
  let point = search.step(slice);
  while (point === null) point = search.step(slice);
  return point;
};
const ask = (game: RecordingGame, slice?: number) =>
  positionVerdict(finish(searchPosition(layoutOf(game)), slice));

describe("searchPosition", () => {
  it("says NO after the move that lost a real game, and YES before it and after UNDO", () => {
    let checked = 0;
    for (let seed = 1; seed <= 12 && checked < 3; seed += 1) {
      const played = playUntilStuck(seed);
      if (!played) continue;
      const { game, groups } = played;
      const boundaries = groups.boundaries();
      const at = (index: number): RecordingGame =>
        RecordingGame.replay(seed, game.log.slice(0, boundaries[index]))!;
      const last = boundaries.length - 1;
      const point = finish(
        new RewindSearch({ winnable: -1, lost: last }, (index) => layoutOf(at(index))),
      );
      if (point.index === null || !point.exact) continue;
      checked += 1;
      expect(ask(at(point.index))).toBe("winnable");
      expect(ask(at(point.index + 1))).toBe("unwinnable");
      // The same however it is sliced.
      expect(ask(at(point.index + 1), 700)).toBe("unwinnable");
      takeBack(game, groups, last - point.index);
      expect(ask(game)).toBe("winnable");
    }
    expect(checked).toBe(3);
  });

  it("is UNSURE, not NO, when the budget runs out", () => {
    const layout = layoutOf(RecordingGame.deal(1));
    expect(positionVerdict(finish(searchPosition(layout, 5)))).toBe("unknown");
  });
});

describe("PositionFacts", () => {
  const draw: CoreMove = { kind: "draw" };
  const run = (from: number, to: number): CoreMove =>
    ({ kind: "tableauToTableau", from, to, count: 1 }) as CoreMove;
  const line = (): CoreMove[] => [draw, run(1, 2), draw, run(3, 4)];

  it("answers for positions before a winnable one and after a lost one", () => {
    const facts = new PositionFacts(1);
    facts.add(line().slice(0, 2), "winnable");
    facts.add(line().slice(0, 3), "unwinnable");
    expect([0, 1, 2, 3, 4].map((moves) => facts.verdictFor(line().slice(0, moves)))).toEqual([
      "winnable",
      "winnable",
      "winnable",
      "unwinnable",
      "unwinnable",
    ]);
  });

  it("says nothing about a different line of play", () => {
    const facts = new PositionFacts(1);
    facts.add(line().slice(0, 2), "winnable");
    facts.add(line().slice(0, 3), "unwinnable");
    expect(facts.verdictFor([draw, run(1, 3)])).toBeNull();
    expect(facts.verdictFor([draw, run(1, 2), run(3, 4)])).toBeNull();
    // Nor is a winnable position's future known.
    const won = new PositionFacts(1);
    won.add([draw], "winnable");
    expect(won.verdictFor([draw, draw])).toBeNull();
  });

  it("keeps nothing from an UNSURE", () => {
    const facts = new PositionFacts(1);
    facts.add([draw], "unknown");
    facts.add([draw], null);
    expect(facts.verdictFor([draw])).toBeNull();
  });

  it("knows every position of an unwinnable deal at once, with no way back", () => {
    const facts = new PositionFacts(1);
    facts.add([], "unwinnable");
    expect(facts.verdictFor([])).toBe("unwinnable");
    expect(facts.verdictFor(line())).toBe("unwinnable");
    expect(hasWayBack(facts, line(), [0, 1, 2, 3, 4])).toBe(false);
  });

  it("offers a way back only when there are moves to take back", () => {
    const facts = new PositionFacts(1);
    facts.add(line(), "unwinnable");
    expect(hasWayBack(facts, line(), [0, 2, 4])).toBe(true);
    expect(hasWayBack(facts, line(), [4])).toBe(false);
  });

  it("closes in a boundary search's gap, and learns from its result", () => {
    const facts = new PositionFacts(1);
    const boundaries = [0, 1, 2, 3, 4];
    facts.add(line().slice(0, 1), "winnable");
    expect(facts.narrow({ winnable: -1, lost: 4 }, line(), boundaries)).toEqual({
      winnable: 1,
      lost: 4,
    });
    facts.addPoint({ index: 2, exact: true }, line(), boundaries);
    expect(facts.narrow({ winnable: -1, lost: 4 }, line(), boundaries)).toEqual({
      winnable: 2,
      lost: 3,
    });
    const none = new PositionFacts(1);
    none.addPoint({ index: null, exact: false }, line(), boundaries);
    expect(none.narrow({ winnable: -1, lost: 4 }, line(), boundaries)).toEqual({
      winnable: -1,
      lost: 4,
    });
    none.addPoint({ index: null, exact: true }, line(), boundaries);
    expect(none.verdictFor([])).toBe("unwinnable");
  });
});

describe("the question while the game goes on", () => {
  it("is dropped by a move, an undo or a win, but waits for auto-play", () => {
    expect(dropsPositionCheck(1, false)).toBe(true);
    expect(dropsPositionCheck(-3, false)).toBe(true);
    expect(dropsPositionCheck(0, true)).toBe(true);
    expect(dropsPositionCheck(0, false)).toBe(false);
  });

  it("leaves a 60 Hz frame more time while cards move", () => {
    expect(searchSliceMs(true)).toBeLessThan(searchSliceMs(false));
    expect(searchSliceMs(false)).toBeLessThan(1000 / 60);
  });
});

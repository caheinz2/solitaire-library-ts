import { summarise } from "../src/summary.js";

const line = (game: string, seed: number, day: string, rest: object): string =>
  JSON.stringify({ time: `${day}T10:00:00.000Z`, ip: "203.0.113.7", game, seed, ...rest });
const start = (game: string, seed: number, day: string) =>
  line(game, seed, day, { event: "start", build: "dev" });
const outcome = (game: string, seed: number, day: string, result: string) =>
  line(game, seed, day, { event: "outcome", build: "dev", result, moves: 9, seconds: 60 });

describe("summarise", () => {
  it("counts games per day, results and repeated deals", () => {
    const report = summarise(
      [
        start("a", 7, "2026-12-20"),
        outcome("a", 7, "2026-12-20", "won"),
        // The same game's outcome again, from a second tab.
        outcome("a", 7, "2026-12-20", "abandoned"),
        start("b", 7, "2026-12-20"),
        outcome("b", 7, "2026-12-21", "stuck"),
        start("c", 8, "2026-12-21"),
        start("d", 9, "2026-12-21"),
        '{"time":"2026-12-2',
      ].join("\n"),
    );

    expect(report).toContain("Games: 4   Addresses: 1");
    expect(report).toContain("Win rate: 25%");
    expect(report).toMatch(/won +1\n +stuck +1\n +unfinished +2\n/);
    expect(report).toMatch(/2026-12-20 +2\n +2026-12-21 +2\n/);
    expect(report).toMatch(/more than once\n +#7 +2$/);
  });

  it("handles an empty log", () => {
    expect(summarise("")).toContain("Games: 0");
  });
});

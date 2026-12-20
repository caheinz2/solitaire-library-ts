import { jest } from "@jest/globals";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.js";
import type { AppOptions } from "../src/app.js";
import type { LogEntry } from "../src/usage-event.js";

const start = { event: "start", game: "a".repeat(32), seed: 4821, build: "dev" };

describe("the usage endpoint", () => {
  let server: Server;
  let logged: LogEntry[];
  let allowed: boolean;
  let log: AppOptions["log"];

  beforeEach(async () => {
    logged = [];
    allowed = true;
    log = (entry) => void logged.push(entry);
    server = createApp({
      log: (entry) => log(entry),
      isTrustedProxy: () => false,
      allow: () => allowed,
      now: () => new Date("2026-12-20T10:00:00Z"),
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const request = async (path: string, init: RequestInit = {}): Promise<number> => {
    const { port } = server.address() as AddressInfo;
    return (await fetch(`http://127.0.0.1:${port}${path}`, init)).status;
  };
  const post = (body: string, headers: Record<string, string> = {}): Promise<number> =>
    request("/api/events", {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json", ...headers },
    });

  it("logs a valid event with the server's time and the client's address", async () => {
    expect(await post(JSON.stringify(start), { "X-Forwarded-For": "203.0.113.7" })).toBe(204);
    expect(logged).toEqual([{ time: "2026-12-20T10:00:00.000Z", ip: "203.0.113.7", ...start }]);
  });

  it("logs nothing for anything else", async () => {
    const body = JSON.stringify(start);
    expect(await post("{}")).toBe(400);
    expect(await post(body + " ".repeat(2000))).toBe(413);
    expect(await post(body, { "Content-Type": "text/plain" })).toBe(415);
    expect(await request("/api/events")).toBe(405);
    expect(await request("/api/other")).toBe(404);
    expect(await request("/api/health")).toBe(204);
    allowed = false;
    expect(await post(body)).toBe(429);
    expect(logged).toEqual([]);
  });

  it("keeps serving when the log can't be written", async () => {
    const complaint = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const working = log;
    log = () => {
      throw new Error("disk full");
    };
    expect(await post(JSON.stringify(start))).toBe(500);
    expect(complaint).toHaveBeenCalled();
    complaint.mockRestore();
    log = working;
    expect(await post(JSON.stringify(start))).toBe(204);
  });
});

// The usage log (issue #69): tells the server when a game starts and how it
// ends, so the owner knows whether people play. The server adds the time and
// the client's address. These are the only things sent; the owner decided
// against logging anything else, so don't add fields without asking.

export type GameResult = "won" | "stuck" | "abandoned";

export type UsageEvent =
  | Readonly<{ event: "start"; game: string; seed: number }>
  | Readonly<{
      event: "outcome";
      game: string;
      seed: number;
      result: GameResult;
      moves: number;
      seconds: number;
    }>;

// Random, so it pairs a game's two events and says nothing about the player.
// Not crypto.randomUUID, which browsers only offer over HTTPS.
export const newGameId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

// Which build this is: the content fingerprint Vite puts in the script's name
// (assets/index-<fingerprint>.js), so it changes exactly when the app does.
export const buildId = (scriptUrl: string): string =>
  /-([\w-]{8})\.js$/.exec(new URL(scriptUrl).pathname)?.[1] ?? "dev";

// How a game ended when the player leaves it for another deal.
export const resultOnLeaving = (stuck: boolean): GameResult => (stuck ? "stuck" : "abandoned");

// Sends an event and forgets it: no reply, no retry, no error. Offline, or
// with no server there, it is simply lost. A beacon also survives the page
// closing or reloading straight after.
export const sendUsage = (event: UsageEvent): void => {
  try {
    const body = JSON.stringify({ ...event, build: buildId(import.meta.url) });
    navigator.sendBeacon("./api/events", new Blob([body], { type: "application/json" }));
  } catch {
    // Never the player's problem.
  }
};

import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import { clientIp } from "./client-ip.js";
import type { IsTrusted } from "./client-ip.js";
import type { RateLimit } from "./rate-limit.js";
import { parseUsageEvent } from "./usage-event.js";
import type { LogEntry } from "./usage-event.js";

export type AppOptions = Readonly<{
  log: (entry: LogEntry) => void;
  isTrustedProxy: IsTrusted;
  /** Whether this client address may send another event now. */
  allow: RateLimit;
  now: () => Date;
}>;

// The largest valid event is under 250 bytes.
const MAX_BODY_BYTES = 1024;

// The body as text, or null once it passes the cap.
const readBody = async (request: IncomingMessage): Promise<string | null> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
};

// Answers a request with a status code. The app ignores it; it is there for
// the health check and for people testing with curl.
const handle = async (request: IncomingMessage, options: AppOptions): Promise<number> => {
  if (request.url === "/api/health") return 204;
  if (request.url !== "/api/events") return 404;
  if (request.method !== "POST") return 405;

  const ip = clientIp(
    // Node joins repeated X-Forwarded-For headers into one list.
    request.headers["x-forwarded-for"] as string | undefined,
    request.socket.remoteAddress ?? "",
    options.isTrustedProxy,
  );
  if (!options.allow(ip)) return 429;
  // Another site can't make a visitor's browser send this type without asking
  // permission first (a CORS preflight), which this server never gives.
  if (request.headers["content-type"] !== "application/json") return 415;
  const body = await readBody(request);
  if (body === null) return 413;
  const event = parseUsageEvent(body);
  if (!event) return 400;
  options.log({ time: options.now().toISOString(), ip, ...event });
  return 204;
};

export const createApp = (options: AppOptions): Server =>
  createServer((request, response) => {
    const answer = (status: number): void => {
      // An unread body would be taken for the next request, so hang up.
      if (!request.complete) response.setHeader("Connection", "close");
      response.writeHead(status).end();
    };
    handle(request, options).then(answer, (error: unknown) => {
      // The client hung up halfway, or the disk is full: keep serving.
      console.error("usage event failed", error);
      answer(500);
    });
  });

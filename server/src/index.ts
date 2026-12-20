import { createApp } from "./app.js";
import { parseTrustedProxies } from "./client-ip.js";
import { LOG_LIMITS, LOG_PATH } from "./config.js";
import { createRateLimit } from "./rate-limit.js";
import { createUsageLog } from "./usage-log.js";

const PORT = Number(process.env.PORT ?? 8787);
// Only this machine unless told otherwise; the Docker image sets 0.0.0.0.
const HOST = process.env.HOST ?? "127.0.0.1";

// A player sends two events a game, so 30 a minute is plenty even for a few
// people behind one address. The limit for everyone together stops many
// addresses at once from pushing real games out of the size-capped log.
const MINUTE_MS = 60_000;
const perClient = createRateLimit(30, MINUTE_MS, Date.now);
const overall = createRateLimit(600, MINUTE_MS, Date.now);

const server = createApp({
  log: createUsageLog(LOG_PATH, LOG_LIMITS),
  isTrustedProxy: parseTrustedProxies(process.env.TRUSTED_PROXIES ?? ""),
  allow: (ip) => perClient(ip) && overall("all"),
  now: () => new Date(),
});

server.listen(PORT, HOST, () => {
  console.log(`usage log: listening on ${HOST}:${PORT}, writing ${LOG_PATH}`);
});

// Node as a container's first process gets no default signal handling, and
// Docker would wait ten seconds before killing it.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => process.exit(0));
}

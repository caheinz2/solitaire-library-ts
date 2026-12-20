import { existsSync, readFileSync } from "node:fs";
import { LOG_LIMITS, LOG_PATH } from "./config.js";
import { summarise } from "./summary.js";
import { logFiles } from "./usage-log.js";

const files = logFiles(LOG_PATH, LOG_LIMITS.keep).filter((file) => existsSync(file));
console.log(summarise(files.map((file) => readFileSync(file, "utf8")).join("")));

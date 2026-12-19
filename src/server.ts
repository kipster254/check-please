import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { MemoryStore, PostgresStore, type Store } from "./store/index.js";

const cfg = loadConfig();
const log = (msg: string, extra?: unknown) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), msg, ...(extra !== undefined ? { detail: extra } : {}) }));

const store: Store = cfg.databaseUrl ? new PostgresStore(cfg.databaseUrl) : new MemoryStore();
if (!cfg.databaseUrl) log("DATABASE_URL not set: using memory storage, data is lost on restart");
await store.init();

const { app, service } = createApp({ cfg, store, log });
app.listen(cfg.port, () => log(`Check, Please! is open on port ${cfg.port}`));

// Once a day, clear out users who removed the app in Hevy.
const DAY = 24 * 60 * 60 * 1000;
setInterval(() => {
  service.sweepRevoked().then((n) => log("revoked sweep done", { removed: n })).catch((e) => log("revoked sweep failed", String(e)));
}, DAY).unref();

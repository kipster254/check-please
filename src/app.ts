// HTTP routes. Kept separate from server.ts so tests can build the app
// with a memory store and a fake Hevy.

import express, { type NextFunction, type Request, type Response } from "express";
import type { Config } from "./config.js";
import { randomToken, signValue, unsignValue, verifyHevySignature } from "./crypto.js";
import { authorizeUrl, exchangeCode, type FetchLike } from "./hevy/api.js";
import { renderBillSvg } from "./bill/render.js";
import { svgToPng, FONT_DIR } from "./bill/png.js";
import { sampleBill } from "./bill/sample.js";
import { BillService, NotConnectedError } from "./service.js";
import type { Store } from "./store/index.js";
import {
  billPage, consentPage, dashboardPage, errorPage, landingPage, privacyPage, type WorkoutRow,
} from "./web/pages.js";

const SESSION_COOKIE = "cp_session";
const STATE_COOKIE = "cp_state";
const SESSION_MAX_AGE = 1000 * 60 * 60 * 24 * 90;

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function validTimeZone(tz: unknown): string | null {
  if (typeof tz !== "string" || tz.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

export interface AppDeps {
  cfg: Config;
  store: Store;
  fetchFn?: FetchLike;
  log?: (msg: string, extra?: unknown) => void;
}

export function createApp({ cfg, store, fetchFn = fetch, log = () => {} }: AppDeps) {
  const app = express();
  const service = new BillService(cfg, store, fetchFn);
  const secure = cfg.baseUrl.startsWith("https://");
  const baseHost = new URL(cfg.baseUrl).host;
  const sampleSvg = renderBillSvg(sampleBill());
  let samplePng: Buffer | null = null;
  const inFlight = new Set<string>();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const cookie = (res: Response, name: string, value: string, maxAge: number) =>
    res.cookie(name, value, { httpOnly: true, secure, sameSite: "lax", maxAge, path: "/" });

  const currentUser = (req: Request): string | null =>
    unsignValue(parseCookies(req.headers.cookie)[SESSION_COOKIE], cfg.sessionSecret);

  /** Rejects form posts from other sites. */
  const sameOrigin = (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin ?? req.headers.referer;
    if (origin) {
      try {
        if (new URL(origin).host !== baseHost) return res.status(403).send(errorPage("That request came from another site."));
      } catch {
        return res.status(403).send(errorPage("That request came from another site."));
      }
    }
    next();
  };

  const requireUser = (req: Request, res: Response, next: NextFunction) => {
    const id = currentUser(req);
    if (!id) return res.redirect("/");
    res.locals.userId = id;
    next();
  };

  // Webhook first: it needs the raw body for the signature check.
  app.post("/webhook/hevy", express.raw({ type: "*/*", limit: "64kb" }), (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
    if (!verifyHevySignature(raw, req.header("hevy-signature"), cfg.hevyClientSecret)) {
      return res.status(401).send("bad signature");
    }
    let event: { type?: string; workoutId?: string; userId?: string };
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      return res.status(200).send("ignored");
    }
    // Answer within Hevy's 5 seconds, then cook.
    res.status(200).send("ok");
    if (event.type !== "workout.created" || !event.workoutId || !event.userId) return;
    const key = `${event.userId}:${event.workoutId}`;
    if (inFlight.has(key)) return;
    inFlight.add(key);
    setImmediate(async () => {
      try {
        if (!(await store.getUser(event.userId!))) return;
        if (await store.getBill(event.userId!, event.workoutId!)) return; // retry of one we already printed
        await service.billWorkout(event.userId!, event.workoutId!);
        log("billed workout from webhook");
      } catch (err) {
        log("webhook billing failed", err instanceof Error ? err.message : err);
      } finally {
        inFlight.delete(key);
      }
    });
  });

  app.use(express.urlencoded({ extended: false, limit: "16kb" }));
  app.use("/fonts", express.static(FONT_DIR, { maxAge: "30d", fallthrough: false }));

  app.get("/healthz", (_req, res) => { res.json({ ok: true }); });

  app.get("/", (req, res) => {
    const error = typeof req.query.error === "string" ? req.query.error : undefined;
    const msg = typeof req.query.msg === "string" ? req.query.msg : undefined;
    res.send(landingPage(sampleSvg, !!currentUser(req), error, msg));
  });

  app.get("/sample.png", (_req, res) => {
    samplePng ??= svgToPng(sampleSvg);
    res.type("png").set("Cache-Control", "public, max-age=86400").send(samplePng);
  });

  app.get("/privacy", (_req, res) => { res.send(privacyPage(cfg.baseUrl)); });

  // Step 1: explicit consent, then off to Hevy.
  app.get("/connect", (req, res) => {
    res.send(consentPage(validTimeZone(req.query.tz) ?? "UTC"));
  });

  app.post("/connect", sameOrigin, (req, res) => {
    if (req.body?.consent !== "yes") return res.redirect("/?error=" + encodeURIComponent("Please tick the box to connect."));
    const state = randomToken();
    const tz = validTimeZone(req.body?.tz) ?? "UTC";
    cookie(res, STATE_COOKIE, signValue(`${state}|${tz}`, cfg.sessionSecret), 10 * 60 * 1000);
    res.redirect(authorizeUrl(cfg, state));
  });

  // Step 2: Hevy sends the user back with a code.
  app.get("/oauth/callback", async (req, res) => {
    const saved = unsignValue(parseCookies(req.headers.cookie)[STATE_COOKIE], cfg.sessionSecret);
    res.clearCookie(STATE_COOKIE, { path: "/" });
    if (req.query.error) return res.redirect("/?msg=" + encodeURIComponent("No problem. You didn't connect, so nothing was shared."));
    const [state, tz] = (saved ?? "").split("|");
    if (!state || req.query.state !== state || typeof req.query.code !== "string") {
      return res.status(400).send(errorPage("The sign-in link expired. Please try connecting again."));
    }
    try {
      const tokens = await exchangeCode(cfg, req.query.code, fetchFn);
      const user = await service.connect(tokens, validTimeZone(tz) ?? "UTC");
      cookie(res, SESSION_COOKIE, signValue(user.hevyUserId, cfg.sessionSecret), SESSION_MAX_AGE);
      let first = null;
      try { first = await service.billLatest(user.hevyUserId); } catch (err) { log("first bill failed", err instanceof Error ? err.message : err); }
      res.redirect(first ? `/bills/${encodeURIComponent(first.workoutId)}?welcome=1` : "/bills?welcome=1");
    } catch (err) {
      log("oauth callback failed", err instanceof Error ? err.message : err);
      res.status(502).send(errorPage("Hevy didn't accept the connection. Please try again."));
    }
  });

  app.get("/bills", requireUser, async (req, res) => {
    const userId = res.locals.userId as string;
    const user = await store.getUser(userId);
    if (!user) { res.clearCookie(SESSION_COOKIE, { path: "/" }); return res.redirect("/"); }
    const page = Math.max(1, Number(req.query.page) || 1);
    try {
      const [bills, recent] = await Promise.all([store.listBills(userId, 12), service.recentWorkouts(userId, page)]);
      const all = await store.listBills(userId, 500);
      const billed = new Set(all.map((b) => b.workoutId));
      const rows: WorkoutRow[] = recent.workouts.map((w, i) => ({
        workout: w,
        billed: !!w.id && billed.has(w.id),
        tableNumber: recent.count !== null ? recent.count - (page - 1) * 10 - i : null,
      }));
      const notice = req.query.welcome ? "You're connected. Your next workout in Hevy will be billed by itself." : undefined;
      res.send(dashboardPage({
        username: user.username, bills, rows, timeZone: user.timeZone, unit: user.weightUnit,
        notice, page, pageCount: recent.page_count,
      }));
    } catch (err) {
      if (err instanceof NotConnectedError) { res.clearCookie(SESSION_COOKIE, { path: "/" }); return res.redirect("/?error=" + encodeURIComponent("Your Hevy connection ended. Please connect again.")); }
      log("dashboard failed", err instanceof Error ? err.message : err);
      res.status(502).send(errorPage("Hevy didn't answer just now. Please try again in a minute."));
    }
  });

  app.get("/bills/:file", requireUser, async (req, res) => {
    const userId = res.locals.userId as string;
    const file = String(req.params.file);
    const wantsPng = file.endsWith(".png");
    const workoutId = wantsPng ? file.slice(0, -4) : file;
    const record = await store.getBill(userId, workoutId);
    if (!record) return res.status(404).send(errorPage("We couldn't find that bill."));
    if (wantsPng) {
      return res.type("png").set("Cache-Control", "private, max-age=300").send(svgToPng(renderBillSvg(record.bill)));
    }
    res.send(billPage(record, renderBillSvg(record.bill)));
  });

  app.post("/bills/:workoutId", requireUser, sameOrigin, async (req, res) => {
    const userId = res.locals.userId as string;
    const workoutId = String(req.params.workoutId);
    const tableRaw = Number(req.body?.table);
    const existing = await store.getBill(userId, workoutId);
    try {
      const record = await service.billWorkout(userId, workoutId, {
        workoutNumber: Number.isInteger(tableRaw) && tableRaw > 0 ? tableRaw : existing?.bill.table ?? undefined,
      });
      res.redirect(`/bills/${encodeURIComponent(record.workoutId)}`);
    } catch (err) {
      if (err instanceof NotConnectedError) return res.redirect("/");
      log("billing failed", err instanceof Error ? err.message : err);
      res.status(502).send(errorPage("Hevy didn't send that workout just now. Please try again."));
    }
  });

  app.post("/settings", requireUser, sameOrigin, async (req, res) => {
    const userId = res.locals.userId as string;
    const unit = req.body?.unit === "lbs" ? "lbs" : req.body?.unit === "kg" ? "kg" : undefined;
    await store.updatePrefs(userId, { timeZone: validTimeZone(req.body?.tz) ?? undefined, weightUnit: unit });
    res.redirect("/bills");
  });

  app.post("/disconnect", requireUser, sameOrigin, async (_req, res) => {
    await service.disconnect(res.locals.userId as string);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    res.redirect("/?msg=" + encodeURIComponent("Disconnected. Your bills and tokens are deleted."));
  });

  app.use((_req, res) => { res.status(404).send(errorPage("That page isn't on the menu.")); });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    log("unhandled error", err instanceof Error ? err.message : err);
    res.status(500).send(errorPage("Something broke in the kitchen. Please try again."));
  });

  return { app, service };
}


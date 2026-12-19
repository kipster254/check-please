// Ties the pieces together: tokens, Hevy calls and bill building.

import type { Config } from "./config.js";
import { TokenCipher } from "./crypto.js";
import { HevyApiError, HevyClient, refreshTokens, type FetchLike } from "./hevy/api.js";
import type { HevyExerciseTemplate, TokenResponse } from "./hevy/types.js";
import { buildBill, previousBestFromHistory, type Bill } from "./bill/build.js";
import type { BillRecord, Store, UserRecord } from "./store/index.js";

const REFRESH_MARGIN_MS = 2 * 60 * 1000;
const MAX_HISTORY_LOOKUPS = 12;

export class NotConnectedError extends Error {}

export class BillService {
  private cipher: TokenCipher;
  private refreshing = new Map<string, Promise<string>>();
  /** Public exercise templates rarely change, so keep them in memory.
   *  Custom templates are cached per user. */
  private templateCache = new Map<string, HevyExerciseTemplate>();

  constructor(private cfg: Config, private store: Store, private fetchFn: FetchLike = fetch) {
    this.cipher = new TokenCipher(cfg.tokenKey);
  }

  /** Saves a user after the OAuth callback. */
  async connect(tokens: TokenResponse, timeZone = "UTC"): Promise<UserRecord> {
    let userId = tokens.user_id;
    const client = new HevyClient(this.cfg, tokens.access_token, this.fetchFn);
    let weightUnit: "kg" | "lbs" = "kg";
    try {
      const info = await client.userInfo();
      userId = userId ?? info.id;
      if (info.weight_unit === "lbs") weightUnit = "lbs";
    } catch {
      // read-profile may not be granted; kg is the default.
    }
    if (!userId) throw new Error("Hevy did not say which user connected");
    const existing = await this.store.getUser(userId);
    const user: UserRecord = {
      hevyUserId: userId,
      username: tokens.username ?? existing?.username ?? null,
      accessToken: this.cipher.encrypt(tokens.access_token),
      refreshToken: this.cipher.encrypt(tokens.refresh_token),
      expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
      timeZone: existing?.timeZone ?? timeZone,
      weightUnit,
      createdAt: existing?.createdAt ?? Date.now(),
    };
    await this.store.saveUser(user);
    return user;
  }

  /** A valid access token, refreshed if needed. Refresh tokens are single
   *  use, so only one refresh per user may run at a time. */
  async accessToken(userId: string): Promise<string> {
    const user = await this.store.getUser(userId);
    if (!user) throw new NotConnectedError("User is not connected");
    if (user.expiresAt - REFRESH_MARGIN_MS > Date.now()) return this.cipher.decrypt(user.accessToken);
    const running = this.refreshing.get(userId);
    if (running) return running;
    const job = (async () => {
      try {
        const fresh = await this.store.getUser(userId);
        if (!fresh) throw new NotConnectedError("User is not connected");
        if (fresh.expiresAt - REFRESH_MARGIN_MS > Date.now()) return this.cipher.decrypt(fresh.accessToken);
        let tokens: TokenResponse;
        try {
          tokens = await refreshTokens(this.cfg, this.cipher.decrypt(fresh.refreshToken), this.fetchFn);
        } catch (err) {
          if (err instanceof HevyApiError && (err.status === 400 || err.status === 401)) {
            // The user disconnected us in Hevy: their data must go too.
            await this.store.deleteUser(userId);
            throw new NotConnectedError("Hevy access was revoked");
          }
          throw err;
        }
        await this.store.updateTokens(
          userId,
          this.cipher.encrypt(tokens.access_token),
          this.cipher.encrypt(tokens.refresh_token),
          Date.now() + (tokens.expires_in ?? 3600) * 1000,
        );
        return tokens.access_token;
      } finally {
        this.refreshing.delete(userId);
      }
    })();
    this.refreshing.set(userId, job);
    return job;
  }

  async client(userId: string): Promise<HevyClient> {
    return new HevyClient(this.cfg, await this.accessToken(userId), this.fetchFn);
  }

  private async template(client: HevyClient, userId: string, id: string): Promise<HevyExerciseTemplate | undefined> {
    const userKey = `${userId}:${id}`;
    const cached = this.templateCache.get(id) ?? this.templateCache.get(userKey);
    if (cached) return cached;
    try {
      const t = await client.exerciseTemplate(id);
      this.templateCache.set(t.is_custom ? userKey : id, t);
      return t;
    } catch {
      return undefined;
    }
  }

  /** Fetches one workout and everything the bill needs, then saves the bill.
   *  `workoutNumber` lets the dashboard pass the table number for older workouts. */
  async billWorkout(userId: string, workoutId: string, opts: { workoutNumber?: number | null } = {}): Promise<BillRecord> {
    const user = await this.store.getUser(userId);
    if (!user) throw new NotConnectedError("User is not connected");
    const client = await this.client(userId);
    const workout = await client.workout(workoutId);
    const exercises = workout.exercises ?? [];
    const templateIds = [...new Set(exercises.map((e) => e.exercise_template_id).filter((x): x is string => !!x))];

    const templates = new Map<string, HevyExerciseTemplate>();
    await Promise.all(templateIds.map(async (id) => {
      const t = await this.template(client, userId, id);
      if (t) templates.set(id, t);
    }));

    // Personal bests before this workout, for the "chef's special" stamp.
    const previousBestKg = new Map<string, number | null>();
    await Promise.all(templateIds.slice(0, MAX_HISTORY_LOOKUPS).map(async (id) => {
      try {
        const history = await client.exerciseHistory(id);
        previousBestKg.set(id, previousBestFromHistory(history, workout.id ?? workoutId, workout.start_time) ?? null);
      } catch {
        // Unknown: the bill simply makes no record claim for this exercise.
      }
    }));

    let workoutNumber = opts.workoutNumber;
    if (workoutNumber === undefined) {
      try { workoutNumber = await client.workoutCount(); } catch { workoutNumber = null; }
    }

    const bill: Bill = buildBill(workout, {
      templates, previousBestKg, workoutNumber, unit: user.weightUnit, timeZone: user.timeZone,
    });
    const record: BillRecord = {
      workoutId: workout.id ?? workoutId, hevyUserId: userId, bill,
      workoutStart: workout.start_time ?? null, createdAt: Date.now(),
    };
    await this.store.saveBill(record);
    return record;
  }

  /** Bills the newest workout right after connecting, so there's something to see. */
  async billLatest(userId: string): Promise<BillRecord | null> {
    const client = await this.client(userId);
    const { workouts } = await client.workouts(1, 1);
    const latest = workouts[0];
    if (!latest?.id) return null;
    const existing = await this.store.getBill(userId, latest.id);
    return existing ?? this.billWorkout(userId, latest.id);
  }

  async recentWorkouts(userId: string, page = 1) {
    const client = await this.client(userId);
    const [list, count] = await Promise.all([
      client.workouts(page, 10),
      client.workoutCount().catch(() => null),
    ]);
    return { ...list, count };
  }

  /** Deletes users who removed the app in Hevy. Run once a day. */
  async sweepRevoked(): Promise<number> {
    let removed = 0;
    for (const id of await this.store.listUserIds()) {
      try {
        await (await this.client(id)).workoutCount();
      } catch (err) {
        if (err instanceof NotConnectedError) removed++;
        else if (err instanceof HevyApiError && err.status === 401) {
          await this.disconnect(id);
          removed++;
        }
      }
      await new Promise((r) => setTimeout(r, 250)); // stay well under the rate limit
    }
    return removed;
  }

  async disconnect(userId: string): Promise<void> {
    await this.store.deleteUser(userId);
    for (const key of this.templateCache.keys()) if (key.startsWith(`${userId}:`)) this.templateCache.delete(key);
  }
}

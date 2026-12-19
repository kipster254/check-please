// Storage for connected users and their bills. Postgres in production
// (DATABASE_URL), memory for local runs and tests.

import pg from "pg";
import type { Bill } from "../bill/build.js";

export interface UserRecord {
  hevyUserId: string;
  username: string | null;
  /** Encrypted with TokenCipher. */
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
  timeZone: string;
  weightUnit: "kg" | "lbs";
  createdAt: number;
}

export interface BillRecord {
  workoutId: string;
  hevyUserId: string;
  bill: Bill;
  workoutStart: string | null;
  createdAt: number;
}

export interface Store {
  init(): Promise<void>;
  getUser(id: string): Promise<UserRecord | null>;
  saveUser(user: UserRecord): Promise<void>;
  updateTokens(id: string, accessToken: string, refreshToken: string, expiresAt: number): Promise<void>;
  updatePrefs(id: string, prefs: { timeZone?: string; weightUnit?: "kg" | "lbs" }): Promise<void>;
  deleteUser(id: string): Promise<void>;
  listUserIds(): Promise<string[]>;
  saveBill(record: BillRecord): Promise<void>;
  getBill(hevyUserId: string, workoutId: string): Promise<BillRecord | null>;
  listBills(hevyUserId: string, limit: number): Promise<BillRecord[]>;
}

export class MemoryStore implements Store {
  users = new Map<string, UserRecord>();
  bills = new Map<string, BillRecord>();
  async init() {}
  async getUser(id: string) { return this.users.get(id) ?? null; }
  async saveUser(user: UserRecord) { this.users.set(user.hevyUserId, { ...user }); }
  async updateTokens(id: string, accessToken: string, refreshToken: string, expiresAt: number) {
    const u = this.users.get(id);
    if (u) Object.assign(u, { accessToken, refreshToken, expiresAt });
  }
  async updatePrefs(id: string, prefs: { timeZone?: string; weightUnit?: "kg" | "lbs" }) {
    const u = this.users.get(id);
    if (u) {
      if (prefs.timeZone) u.timeZone = prefs.timeZone;
      if (prefs.weightUnit) u.weightUnit = prefs.weightUnit;
    }
  }
  async deleteUser(id: string) {
    this.users.delete(id);
    for (const [k, b] of this.bills) if (b.hevyUserId === id) this.bills.delete(k);
  }
  async listUserIds() { return [...this.users.keys()]; }
  async saveBill(record: BillRecord) { this.bills.set(`${record.hevyUserId}:${record.workoutId}`, record); }
  async getBill(hevyUserId: string, workoutId: string) { return this.bills.get(`${hevyUserId}:${workoutId}`) ?? null; }
  async listBills(hevyUserId: string, limit: number) {
    return [...this.bills.values()]
      .filter((b) => b.hevyUserId === hevyUserId)
      .sort((a, b) => (b.workoutStart ?? "").localeCompare(a.workoutStart ?? "") || b.createdAt - a.createdAt)
      .slice(0, limit);
  }
}

export class PostgresStore implements Store {
  private pool: pg.Pool;
  constructor(connectionString: string) {
    const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(connectionString);
    this.pool = new pg.Pool({ connectionString, ssl: local ? undefined : { rejectUnauthorized: false }, max: 5 });
  }
  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        hevy_user_id TEXT PRIMARY KEY,
        username TEXT,
        access_token TEXT NOT NULL,
        refresh_token TEXT NOT NULL,
        expires_at BIGINT NOT NULL,
        time_zone TEXT NOT NULL DEFAULT 'UTC',
        weight_unit TEXT NOT NULL DEFAULT 'kg',
        created_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS bills (
        hevy_user_id TEXT NOT NULL REFERENCES users(hevy_user_id) ON DELETE CASCADE,
        workout_id TEXT NOT NULL,
        bill JSONB NOT NULL,
        workout_start TEXT,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (hevy_user_id, workout_id)
      );
      CREATE INDEX IF NOT EXISTS bills_by_user ON bills (hevy_user_id, workout_start DESC);
    `);
  }
  private row(r: any): UserRecord {
    return {
      hevyUserId: r.hevy_user_id, username: r.username, accessToken: r.access_token,
      refreshToken: r.refresh_token, expiresAt: Number(r.expires_at), timeZone: r.time_zone,
      weightUnit: r.weight_unit === "lbs" ? "lbs" : "kg", createdAt: Number(r.created_at),
    };
  }
  async getUser(id: string) {
    const { rows } = await this.pool.query("SELECT * FROM users WHERE hevy_user_id = $1", [id]);
    return rows[0] ? this.row(rows[0]) : null;
  }
  async saveUser(u: UserRecord) {
    await this.pool.query(
      `INSERT INTO users (hevy_user_id, username, access_token, refresh_token, expires_at, time_zone, weight_unit, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (hevy_user_id) DO UPDATE SET username = EXCLUDED.username, access_token = EXCLUDED.access_token,
         refresh_token = EXCLUDED.refresh_token, expires_at = EXCLUDED.expires_at, weight_unit = EXCLUDED.weight_unit`,
      [u.hevyUserId, u.username, u.accessToken, u.refreshToken, u.expiresAt, u.timeZone, u.weightUnit, u.createdAt],
    );
  }
  async updateTokens(id: string, accessToken: string, refreshToken: string, expiresAt: number) {
    await this.pool.query(
      "UPDATE users SET access_token = $2, refresh_token = $3, expires_at = $4 WHERE hevy_user_id = $1",
      [id, accessToken, refreshToken, expiresAt],
    );
  }
  async updatePrefs(id: string, prefs: { timeZone?: string; weightUnit?: "kg" | "lbs" }) {
    if (prefs.timeZone) await this.pool.query("UPDATE users SET time_zone = $2 WHERE hevy_user_id = $1", [id, prefs.timeZone]);
    if (prefs.weightUnit) await this.pool.query("UPDATE users SET weight_unit = $2 WHERE hevy_user_id = $1", [id, prefs.weightUnit]);
  }
  async deleteUser(id: string) {
    await this.pool.query("DELETE FROM users WHERE hevy_user_id = $1", [id]); // bills cascade
  }
  async listUserIds() {
    const { rows } = await this.pool.query("SELECT hevy_user_id FROM users");
    return rows.map((r) => r.hevy_user_id as string);
  }
  async saveBill(b: BillRecord) {
    await this.pool.query(
      `INSERT INTO bills (hevy_user_id, workout_id, bill, workout_start, created_at) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (hevy_user_id, workout_id) DO UPDATE SET bill = EXCLUDED.bill, workout_start = EXCLUDED.workout_start`,
      [b.hevyUserId, b.workoutId, JSON.stringify(b.bill), b.workoutStart, b.createdAt],
    );
  }
  private billRow(r: any): BillRecord {
    return { hevyUserId: r.hevy_user_id, workoutId: r.workout_id, bill: r.bill, workoutStart: r.workout_start, createdAt: Number(r.created_at) };
  }
  async getBill(hevyUserId: string, workoutId: string) {
    const { rows } = await this.pool.query("SELECT * FROM bills WHERE hevy_user_id = $1 AND workout_id = $2", [hevyUserId, workoutId]);
    return rows[0] ? this.billRow(rows[0]) : null;
  }
  async listBills(hevyUserId: string, limit: number) {
    const { rows } = await this.pool.query(
      "SELECT * FROM bills WHERE hevy_user_id = $1 ORDER BY workout_start DESC NULLS LAST, created_at DESC LIMIT $2",
      [hevyUserId, limit],
    );
    return rows.map((r) => this.billRow(r));
  }
}

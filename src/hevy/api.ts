// Small client for the Hevy OAuth flow and the v1 API.

import type { Config } from "../config.js";
import type {
  HevyExerciseHistoryEntry, HevyExerciseTemplate, HevyUserInfo, HevyWorkout, TokenResponse,
} from "./types.js";

export type FetchLike = typeof fetch;

export class HevyApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function authorizeUrl(cfg: Config, state: string): string {
  const u = new URL(cfg.hevyAuthorizeUrl);
  u.searchParams.set("client_id", cfg.hevyClientId);
  u.searchParams.set("redirect_uri", `${cfg.baseUrl}/oauth/callback`);
  u.searchParams.set("state", state);
  return u.toString();
}

async function tokenRequest(cfg: Config, body: Record<string, string>, fetchFn: FetchLike): Promise<TokenResponse> {
  const res = await fetchFn(cfg.hevyTokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ ...body, client_id: cfg.hevyClientId, client_secret: cfg.hevyClientSecret }).toString(),
  });
  if (!res.ok) throw new HevyApiError(`Token request failed (${res.status})`, res.status);
  const json = (await res.json()) as TokenResponse;
  if (!json.access_token || !json.refresh_token) throw new HevyApiError("Token response was missing tokens", 502);
  return json;
}

export function exchangeCode(cfg: Config, code: string, fetchFn: FetchLike = fetch) {
  return tokenRequest(cfg, { grant_type: "authorization_code", code }, fetchFn);
}

export function refreshTokens(cfg: Config, refreshToken: string, fetchFn: FetchLike = fetch) {
  return tokenRequest(cfg, { grant_type: "refresh_token", refresh_token: refreshToken }, fetchFn);
}

/** Calls the API with one user's access token. */
export class HevyClient {
  constructor(private cfg: Config, private accessToken: string, private fetchFn: FetchLike = fetch) {}

  private async get<T>(path: string, query: Record<string, string | number> = {}): Promise<T> {
    const u = new URL(this.cfg.hevyApiBase + path);
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, String(v));
    const res = await this.fetchFn(u, { headers: { Authorization: `Bearer ${this.accessToken}`, Accept: "application/json" } });
    if (!res.ok) throw new HevyApiError(`GET ${path} failed (${res.status})`, res.status);
    return (await res.json()) as T;
  }

  async workout(id: string): Promise<HevyWorkout> {
    const json = await this.get<HevyWorkout & { workout?: HevyWorkout }>(`/v1/workouts/${encodeURIComponent(id)}`);
    return json.workout ?? json;
  }

  async workouts(page = 1, pageSize = 10): Promise<{ workouts: HevyWorkout[]; page_count: number }> {
    const json = await this.get<{ workouts?: HevyWorkout[]; page_count?: number }>("/v1/workouts", { page, pageSize });
    return { workouts: json.workouts ?? [], page_count: json.page_count ?? 1 };
  }

  async workoutCount(): Promise<number | null> {
    const json = await this.get<{ workout_count?: number }>("/v1/workouts/count");
    return typeof json.workout_count === "number" ? json.workout_count : null;
  }

  async exerciseTemplate(id: string): Promise<HevyExerciseTemplate> {
    const json = await this.get<HevyExerciseTemplate & { exercise_template?: HevyExerciseTemplate }>(
      `/v1/exercise_templates/${encodeURIComponent(id)}`,
    );
    return json.exercise_template ?? json;
  }

  async exerciseHistory(templateId: string, endDate?: string): Promise<HevyExerciseHistoryEntry[]> {
    const json = await this.get<{ exercise_history?: HevyExerciseHistoryEntry[] }>(
      `/v1/exercise_history/${encodeURIComponent(templateId)}`,
      endDate ? { end_date: endDate } : {},
    );
    return json.exercise_history ?? [];
  }

  async userInfo(): Promise<HevyUserInfo> {
    const json = await this.get<HevyUserInfo & { data?: HevyUserInfo }>("/v1/user/info");
    return json.data ?? json;
  }
}

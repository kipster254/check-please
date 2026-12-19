// Settings come from environment variables. See .env.example.

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

export interface Config {
  port: number;
  baseUrl: string;
  hevyClientId: string;
  hevyClientSecret: string;
  sessionSecret: string;
  tokenKey: string;
  databaseUrl?: string;
  hevyAuthorizeUrl: string;
  hevyTokenUrl: string;
  hevyApiBase: string;
}

export function loadConfig(): Config {
  const dev = process.env.NODE_ENV !== "production";
  return {
    port: Number(process.env.PORT ?? 3000),
    baseUrl: required("BASE_URL", dev ? "http://localhost:3000" : undefined).replace(/\/$/, ""),
    hevyClientId: required("HEVY_CLIENT_ID", dev ? "dev-client-id" : undefined),
    hevyClientSecret: required("HEVY_CLIENT_SECRET", dev ? "dev-client-secret" : undefined),
    sessionSecret: required("SESSION_SECRET", dev ? "dev-session-secret-change-me" : undefined),
    tokenKey: required("TOKEN_KEY", dev ? "dev-token-key-change-me" : undefined),
    databaseUrl: process.env.DATABASE_URL || undefined,
    hevyAuthorizeUrl: process.env.HEVY_AUTHORIZE_URL ?? "https://hevy.com/oauth/authorize",
    hevyTokenUrl: process.env.HEVY_TOKEN_URL ?? "https://hevy.com/api/token",
    hevyApiBase: (process.env.HEVY_API_BASE ?? "https://api.hevyapp.com").replace(/\/$/, ""),
  };
}

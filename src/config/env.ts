/**
 * Public runtime configuration for the web app.
 *
 * Only `NEXT_PUBLIC_*` variables are readable in the browser, so nothing
 * secret may live here. Tenant identity is never configured on the client —
 * the server derives it from the authenticated membership
 * (docs/MULTI_TENANCY.md §7).
 *
 * Variables are read through explicit `process.env.NEXT_PUBLIC_*` references
 * because Next.js inlines them at build time; dynamic lookup would not work.
 */

type AppEnvironment = "development" | "test" | "production";

const APP_ENVIRONMENTS: readonly AppEnvironment[] = ["development", "test", "production"];

function requireUrl(name: string, raw: string | undefined): string {
  if (!raw) {
    throw new Error(`Missing required environment variable ${name}. See .env.example.`);
  }
  try {
    new URL(raw);
  } catch {
    throw new Error(
      `Environment variable ${name} must be a valid absolute URL, received "${raw}".`,
    );
  }
  return raw.replace(/\/+$/, "");
}

/**
 * `/` puts the API on the application's own address, which `next.config.ts`
 * passes on to it (docs/DEPLOYMENT.md, "One address"). The browser then has no
 * permission to ask for before each request.
 */
function readApiUrl(raw: string | undefined): string {
  if (raw !== "/") return requireUrl("NEXT_PUBLIC_API_URL", raw);
  // Pages are also drawn once while building, where nothing is requested.
  return typeof window === "undefined" ? "" : window.location.origin;
}

function readAppEnvironment(raw: string | undefined): AppEnvironment {
  if (!raw) return "development";
  if (!APP_ENVIRONMENTS.includes(raw as AppEnvironment)) {
    throw new Error(
      `NEXT_PUBLIC_APP_ENV must be one of ${APP_ENVIRONMENTS.join(", ")}, received "${raw}".`,
    );
  }
  return raw as AppEnvironment;
}

export const env = {
  apiBaseUrl: readApiUrl(process.env.NEXT_PUBLIC_API_URL),
  appEnv: readAppEnvironment(process.env.NEXT_PUBLIC_APP_ENV),
} as const;

export const isProduction = env.appEnv === "production";

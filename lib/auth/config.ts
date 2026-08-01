const buildSecret = "carried-build-only-7f3cd2e1a90b4f65b117f949cf1b89ef";
const developmentSecret = "carried-development-only-18d44a65fbb44dce975c08ce288bd43e";

function isProductionBuild(): boolean {
  return process.env.npm_lifecycle_event === "build"
    || process.env.NEXT_PHASE === "phase-production-build";
}

export function authConfigurationError(): string | null {
  if (!process.env.DATABASE_URL && !process.env.PGHOST) {
    return "PostgreSQL is not configured.";
  }
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    return "BETTER_AUTH_SECRET must contain at least 32 characters.";
  }
  const origin = process.env.BETTER_AUTH_URL || process.env.APP_ORIGIN;
  if (!origin) return "APP_ORIGIN or BETTER_AUTH_URL is required.";
  try {
    const url = new URL(origin);
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
      return "The production auth origin must use HTTPS.";
    }
  } catch {
    return "The auth origin must be an absolute URL.";
  }
  return null;
}

export function authSecret(): string {
  const configured = process.env.BETTER_AUTH_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (isProductionBuild()) return buildSecret;
  if (process.env.NODE_ENV !== "production") return developmentSecret;
  throw new Error(authConfigurationError() || "Better Auth is not configured.");
}

export function authBaseUrl(): string {
  const configured = process.env.BETTER_AUTH_URL || process.env.APP_ORIGIN;
  if (configured) return configured;
  if (isProductionBuild() || process.env.NODE_ENV !== "production") return "http://localhost:3000";
  throw new Error(authConfigurationError() || "Better Auth is not configured.");
}

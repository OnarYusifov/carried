import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { APIError, betterAuth } from "better-auth";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { Pool } from "pg";
import { z } from "zod";
import { authBaseUrl, authSecret } from "./config";
import { claimAnonymousContributions, validContributorToken } from "@/lib/replay/contributor-claim";
import { query } from "@/lib/replay/db";

declare global {
  var carriedBetterAuthPool: Pool | undefined;
}

const contributorCookieName = "carried_contributor";
const scryptAsync = promisify(scrypt);
const handleSchema = z.string().trim().min(3).max(24).regex(
  /^[A-Za-z0-9._-]+$/,
  "Handle can only use letters, numbers, dots, dashes, and underscores.",
);

function invitationHandle(email: string): string {
  const base = email.split("@")[0].replace(/[^A-Za-z0-9._-]/g, "").slice(0, 14) || "member";
  return `${base}-${randomBytes(3).toString("hex")}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] || character);
}

async function deliverMagicLink(email: string, url: string): Promise<void> {
  const access = await query<{ allowed: boolean }>(
    `SELECT EXISTS(
       SELECT 1 FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL
       UNION ALL
       SELECT 1 FROM invitations
       WHERE lower(email) = lower($1) AND accepted_at IS NULL
         AND revoked_at IS NULL AND expires_at > now()
     ) AS allowed`,
    [email],
  );
  if (!access.rows[0]?.allowed) return;

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!apiKey || !from) {
    throw new APIError("SERVICE_UNAVAILABLE", {
      code: "EMAIL_UNAVAILABLE",
      message: "Email delivery is not configured.",
    });
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Your VALORANT reports beta sign-in link",
      html: `<p>Use this one-time link to sign in to the VALORANT reports beta:</p><p><a href="${escapeHtml(url)}">Sign in</a></p><p>This link expires in 15 minutes.</p>`,
    }),
  });
  if (!response.ok) {
    throw new APIError("BAD_GATEWAY", {
      code: "EMAIL_DELIVERY_FAILED",
      message: "Could not send the sign-in email.",
    });
  }
}

function createAuthPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  return new Pool({
    ...(connectionString ? { connectionString } : {}),
    max: Math.max(2, Number(process.env.DATABASE_POOL_MAX || "10")),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  });
}

const authPool = globalThis.carriedBetterAuthPool ||= createAuthPool();

async function verifyLegacyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, version, salt, encoded] = stored.split("$");
  if (algorithm !== "scrypt" || version !== "v1" || !salt || !encoded) return false;
  const expected = Buffer.from(encoded, "base64url");
  const derived = await scryptAsync(password, salt, expected.length) as Buffer;
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

async function hashPasswordWithPolicy(password: string): Promise<string> {
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new APIError("BAD_REQUEST", {
      code: "PASSWORD_POLICY",
      message: "Password must include a letter and a number.",
    });
  }
  return hashPassword(password);
}

async function verifyCarriedPassword(input: { hash: string; password: string }): Promise<boolean> {
  if (input.hash.startsWith("scrypt$v1$")) {
    return verifyLegacyPassword(input.password, input.hash);
  }
  return verifyPassword(input);
}

export const auth = betterAuth({
  appName: "VALORANT Reports beta",
  baseURL: authBaseUrl(),
  secret: authSecret(),
  database: authPool,
  trustedOrigins: [authBaseUrl()],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    password: {
      hash: hashPasswordWithPolicy,
      verify: verifyCarriedPassword,
    },
  },
  user: {
    modelName: "users",
    fields: {
      name: "handle",
      email: "email",
      emailVerified: "email_verified",
      image: "image",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    additionalFields: {
      role: {
        type: "string",
        fieldName: "role",
        required: true,
        input: false,
        defaultValue: "tester",
      },
    },
  },
  session: {
    modelName: "auth_sessions",
    fields: {
      userId: "user_id",
      token: "token",
      expiresAt: "expires_at",
      ipAddress: "ip_address",
      userAgent: "user_agent",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    freshAge: 60 * 60 * 24,
    cookieCache: {
      enabled: true,
      maxAge: 60,
      strategy: "compact",
    },
  },
  account: {
    modelName: "auth_accounts",
    fields: {
      accountId: "account_id",
      providerId: "provider_id",
      userId: "user_id",
      accessToken: "access_token",
      refreshToken: "refresh_token",
      idToken: "id_token",
      accessTokenExpiresAt: "access_token_expires_at",
      refreshTokenExpiresAt: "refresh_token_expires_at",
      scope: "scope",
      password: "password",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  verification: {
    modelName: "auth_verifications",
    fields: {
      identifier: "identifier",
      value: "value",
      expiresAt: "expires_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "auth_rate_limits",
    fields: {
      key: "key",
      count: "count",
      lastRequest: "last_request",
    },
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 12 },
      "/sign-up/email": { window: 60, max: 6 },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const parsed = handleSchema.safeParse(user.name || invitationHandle(user.email));
          if (!parsed.success) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_HANDLE",
              message: parsed.error.issues[0]?.message || "Choose a valid contributor handle.",
            });
          }
          const existing = await query(
            "SELECT 1 FROM users WHERE lower(handle) = lower($1) AND deleted_at IS NULL LIMIT 1",
            [parsed.data],
          );
          if (existing.rowCount) {
            throw new APIError("CONFLICT", {
              code: "HANDLE_TAKEN",
              message: "That contributor handle is already taken.",
            });
          }
          const invitation = await query<{ role: string }>(
            `SELECT role FROM invitations
             WHERE lower(email) = lower($1) AND accepted_at IS NULL
               AND revoked_at IS NULL AND expires_at > now()
             ORDER BY created_at DESC LIMIT 1`,
            [user.email],
          );
          const invitedRole = invitation.rows[0]?.role;
          return {
            data: {
              ...user,
              name: parsed.data,
              ...(invitedRole === "reviewer" || invitedRole === "admin" ? { role: invitedRole } : {}),
            },
          };
        },
      },
    },
    session: {
      create: {
        after: async (session, context) => {
          const operations: Promise<unknown>[] = [
            query("UPDATE users SET last_login_at = now() WHERE id = $1", [session.userId]),
            query(
              `UPDATE invitations SET accepted_at = now()
               WHERE lower(email) = (
                 SELECT lower(email) FROM users WHERE id = $1
               ) AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
              [session.userId],
            ),
          ];
          const contributorToken = context?.getCookie(contributorCookieName);
          if (validContributorToken(contributorToken)) {
            operations.push(claimAnonymousContributions(session.userId, contributorToken));
            context?.setCookie(contributorCookieName, "", {
              httpOnly: true,
              secure: process.env.NODE_ENV === "production",
              sameSite: "lax",
              path: "/",
              maxAge: 0,
            });
          }
          const results = await Promise.allSettled(operations);
          for (const result of results) {
            if (result.status === "rejected") {
              console.error("Post-authentication account update failed:", result.reason);
            }
          }
        },
      },
    },
  },
  advanced: {
    cookiePrefix: "carried_auth",
    useSecureCookies: process.env.NODE_ENV === "production",
    database: { generateId: "uuid" },
  },
  plugins: [
    magicLink({
      expiresIn: 15 * 60,
      disableSignUp: false,
      storeToken: "hashed",
      rateLimit: { window: 60, max: 5 },
      sendMagicLink: ({ email, url }) => deliverMagicLink(email, url),
    }),
    nextCookies(),
  ],
});

import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { validContributorToken } from "./contributor-claim";
import { databaseConfigured, query } from "./db";
import { ApiError } from "./http";
import type { ReplayPrincipal } from "./contracts";

const contributorCookieName = "carried_contributor";

export interface AuthenticatedUser {
  id: string;
  role: "tester" | "reviewer" | "admin";
  handle: string;
  email: string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function networkHash(request: Request): string {
  const secret = process.env.CONTRIBUTOR_HASH_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError(503, "Replay contribution is not configured.", "contribution_unavailable");
  }
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = forwarded || request.headers.get("x-real-ip") || "unknown";
  return createHmac("sha256", secret).update(address).digest("hex");
}

function normalizeEmail(value: string): string {
  return z.string().trim().email().max(320).parse(value).toLowerCase();
}

export async function createInvitation(emailInput: string, role: AuthenticatedUser["role"]): Promise<void> {
  const email = normalizeEmail(emailInput);
  await query(
    `INSERT INTO invitations(email, role, expires_at)
     VALUES ($1, $2, now() + interval '30 days')
     ON CONFLICT (lower(email)) WHERE accepted_at IS NULL AND revoked_at IS NULL
     DO UPDATE SET role = EXCLUDED.role, expires_at = EXCLUDED.expires_at, revoked_at = NULL`,
    [email, role],
  );
}

export async function currentUser(requestHeaders?: Headers): Promise<AuthenticatedUser | null> {
  if (!databaseConfigured()) return null;
  const { auth } = await import("@/lib/auth/server");
  const session = await auth.api.getSession({
    headers: requestHeaders || await headers(),
  });
  if (!session) return null;
  const role = session.user.role;
  if (role !== "tester" && role !== "reviewer" && role !== "admin") return null;
  return {
    id: session.user.id,
    role,
    handle: session.user.name,
    email: session.user.email,
  };
}

export async function requireUser(requiredRole?: AuthenticatedUser["role"]): Promise<AuthenticatedUser> {
  if (!databaseConfigured()) throw new ApiError(503, "Account services are not configured.", "authentication_unavailable");
  const { auth } = await import("@/lib/auth/server");
  const requestHeaders = await headers();
  const session = await auth.api.getSession({
    headers: requestHeaders,
    query: { disableCookieCache: true },
  });
  if (!session) throw new ApiError(401, "Sign in is required.", "authentication_required");
  const role = session.user.role;
  if (role !== "tester" && role !== "reviewer" && role !== "admin") {
    throw new ApiError(403, "You do not have permission for this action.", "permission_denied");
  }
  const user: AuthenticatedUser = {
    id: session.user.id,
    role,
    handle: session.user.name,
    email: session.user.email,
  };
  if (requiredRole && !hasRole(user.role, requiredRole)) {
    throw new ApiError(403, "You do not have permission for this action.", "permission_denied");
  }
  return user;
}

export async function contributionPrincipal(request: Request): Promise<ReplayPrincipal> {
  const user = await currentUser(request.headers);
  if (user) return { kind: "user", id: user.id };

  const cookieStore = await cookies();
  const existingToken = cookieStore.get(contributorCookieName)?.value;
  if (validContributorToken(existingToken)) {
    const existing = await query<{ id: string; blocked_at: Date | null }>(
      `UPDATE replay_contributors SET last_seen_at = now(), network_hash = $2
       WHERE token_hash = $1 RETURNING id, blocked_at`,
      [hashToken(existingToken), networkHash(request)],
    );
    const row = existing.rows[0];
    if (row?.blocked_at) throw new ApiError(403, "Replay contribution is unavailable.", "contributor_blocked");
    if (row) return { kind: "contributor", id: row.id };
  }

  const token = randomBytes(32).toString("base64url");
  const created = await query<{ id: string }>(
    `INSERT INTO replay_contributors(token_hash, network_hash)
     VALUES ($1, $2) RETURNING id`,
    [hashToken(token), networkHash(request)],
  );
  cookieStore.set(contributorCookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
    priority: "high",
  });
  return { kind: "contributor", id: created.rows[0].id };
}

function hasRole(actual: AuthenticatedUser["role"], required: AuthenticatedUser["role"]): boolean {
  const level = { tester: 0, reviewer: 1, admin: 2 } as const;
  return level[actual] >= level[required];
}

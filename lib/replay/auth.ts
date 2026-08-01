import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { query, transaction } from "./db";
import { ApiError } from "./http";
import type { ReplayPrincipal } from "./contracts";

const sessionCookieName = "carried_session";
const contributorCookieName = "carried_contributor";
const loginTokenMinutes = 15;
const sessionDays = 30;

export interface AuthenticatedUser {
  id: string;
  role: "tester" | "reviewer" | "admin";
}

interface UserRow {
  id: string;
  role: AuthenticatedUser["role"];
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

export async function requestMagicLink(emailInput: string, baseUrl: string): Promise<{ developmentUrl?: string }> {
  const email = normalizeEmail(emailInput);
  const access = await query<{ allowed: boolean }>(
    `SELECT EXISTS(
       SELECT 1 FROM users WHERE lower(email) = $1 AND deleted_at IS NULL
       UNION ALL
       SELECT 1 FROM invitations
       WHERE lower(email) = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
     ) AS allowed`,
    [email],
  );
  if (!access.rows[0]?.allowed) return {};

  const recent = await query<{ attempts: string }>(
    `SELECT count(*)::text AS attempts FROM login_tokens
     WHERE lower(email) = $1 AND created_at >= now() - interval '1 hour'`,
    [email],
  );
  // Keep the public response indistinguishable while preventing an invited
  // address from being used as an email-delivery amplifier.
  if (Number(recent.rows[0]?.attempts || 0) >= 5) return {};

  const token = randomBytes(32).toString("base64url");
  await query(
    `INSERT INTO login_tokens(email, token_hash, expires_at)
     VALUES ($1, $2, now() + ($3 * interval '1 minute'))`,
    [email, hashToken(token), loginTokenMinutes],
  );
  const verifyUrl = new URL("/api/auth/verify", baseUrl);
  verifyUrl.searchParams.set("token", token);

  if (process.env.AUTH_DEV_EXPOSE_LINK === "true" && process.env.NODE_ENV !== "production") {
    return { developmentUrl: verifyUrl.toString() };
  }
  try {
    await sendMagicLink(email, verifyUrl.toString());
  } catch (error) {
    await query("DELETE FROM login_tokens WHERE token_hash = $1", [hashToken(token)]).catch(() => {});
    throw error;
  }
  return {};
}

async function sendMagicLink(email: string, verifyUrl: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!apiKey || !from) throw new ApiError(503, "Email delivery is not configured.", "email_unavailable");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Your Carried replay beta sign-in link",
      html: `<p>Use this one-time link to sign in to Carried:</p><p><a href="${escapeHtml(verifyUrl)}">Sign in to Carried</a></p><p>This link expires in ${loginTokenMinutes} minutes.</p>`,
    }),
  });
  if (!response.ok) throw new ApiError(502, "Could not send the sign-in email.", "email_delivery_failed");
}

export async function consumeMagicLink(token: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{40,}$/.test(token)) throw new ApiError(400, "Invalid sign-in link.", "invalid_login_token");
  const sessionToken = randomBytes(32).toString("base64url");
  const sessionExpires = new Date(Date.now() + sessionDays * 86_400_000);
  await transaction(async (client) => {
    const consumed = await client.query<{ email: string }>(
      `UPDATE login_tokens SET consumed_at = now()
       WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > now()
       RETURNING email`,
      [hashToken(token)],
    );
    const email = consumed.rows[0]?.email;
    if (!email) throw new ApiError(400, "This sign-in link is invalid or expired.", "expired_login_token");
    const invitation = await client.query<{ role: AuthenticatedUser["role"] }>(
      `SELECT role FROM invitations
       WHERE lower(email) = lower($1) AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`,
      [email],
    );
    const existing = await client.query<UserRow>(
      "SELECT id, role FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL",
      [email],
    );
    let user = existing.rows[0];
    if (!user) {
      const role = invitation.rows[0]?.role;
      if (!role) throw new ApiError(403, "This beta invitation is no longer active.", "invitation_required");
      const inserted = await client.query<UserRow>(
        "INSERT INTO users(email, role) VALUES ($1, $2) RETURNING id, role",
        [email, role],
      );
      user = inserted.rows[0];
    }
    await client.query(
      "UPDATE invitations SET accepted_at = now() WHERE lower(email) = lower($1) AND accepted_at IS NULL",
      [email],
    );
    await client.query(
      `INSERT INTO sessions(user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, hashToken(sessionToken), sessionExpires],
    );
  });

  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: sessionExpires,
    priority: "high",
  });
}

export async function currentUser(): Promise<AuthenticatedUser | null> {
  const token = (await cookies()).get(sessionCookieName)?.value;
  if (!token) return null;
  const result = await query<UserRow>(
    `SELECT u.id, u.role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.deleted_at IS NULL`,
    [hashToken(token)],
  );
  return result.rows[0] || null;
}

export async function requireUser(requiredRole?: AuthenticatedUser["role"]): Promise<AuthenticatedUser> {
  const user = await currentUser();
  if (!user) throw new ApiError(401, "Sign in is required.", "authentication_required");
  if (requiredRole && !hasRole(user.role, requiredRole)) {
    throw new ApiError(403, "You do not have permission for this action.", "permission_denied");
  }
  return user;
}

export async function contributionPrincipal(request: Request): Promise<ReplayPrincipal> {
  const user = await currentUser();
  if (user) return { kind: "user", id: user.id };

  const cookieStore = await cookies();
  const existingToken = cookieStore.get(contributorCookieName)?.value;
  if (existingToken && /^[A-Za-z0-9_-]{40,}$/.test(existingToken)) {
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

export async function deleteSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  cookieStore.delete(sessionCookieName);
}

function hasRole(actual: AuthenticatedUser["role"], required: AuthenticatedUser["role"]): boolean {
  const level = { tester: 0, reviewer: 1, admin: 2 } as const;
  return level[actual] >= level[required];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] || character);
}

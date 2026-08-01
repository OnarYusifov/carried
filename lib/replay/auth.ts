import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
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
  handle: string;
  email: string;
}

interface UserRow {
  id: string;
  role: AuthenticatedUser["role"];
  handle: string;
  email: string;
  password_hash?: string | null;
}

const scryptAsync = promisify(scrypt);
const passwordSchema = z.string().min(10).max(128)
  .regex(/[A-Za-z]/, "Password must include a letter.")
  .regex(/[0-9]/, "Password must include a number.");
const handleSchema = z.string().trim().min(3).max(24).regex(
  /^[A-Za-z0-9._-]+$/,
  "Handle can only use letters, numbers, dots, dashes, and underscores.",
);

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

function privateHash(purpose: string, value: string): string {
  const secret = process.env.AUTH_RATE_LIMIT_SECRET || process.env.CONTRIBUTOR_HASH_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError(503, "Account registration is not configured.", "account_unavailable");
  }
  return createHmac("sha256", secret).update(`${purpose}:${value}`).digest("hex");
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

export async function registerPasswordAccount(input: {
  request: Request;
  email: string;
  handle: string;
  password: string;
}): Promise<AuthenticatedUser> {
  const email = normalizeEmail(input.email);
  const handle = handleSchema.parse(input.handle);
  const password = passwordSchema.parse(input.password);
  const attemptId = await beginAuthAttempt(input.request, "register", email, 6);

  const existing = await query(
    "SELECT 1 FROM users WHERE (lower(email) = $1 OR lower(handle) = lower($2)) AND deleted_at IS NULL",
    [email, handle],
  );
  if (existing.rowCount) {
    throw new ApiError(409, "That email or handle is already registered.", "account_exists");
  }

  const passwordHash = await hashPassword(password);
  const sessionToken = randomBytes(32).toString("base64url");
  const sessionExpires = new Date(Date.now() + sessionDays * 86_400_000);
  const user = await transaction(async (client) => {
    const inserted = await client.query<UserRow>(
      `INSERT INTO users(email, handle, password_hash, role, last_login_at)
       VALUES ($1, $2, $3, 'tester', now()) RETURNING id, role, handle, email`,
      [email, handle, passwordHash],
    );
    await client.query(
      "INSERT INTO sessions(user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [inserted.rows[0].id, hashToken(sessionToken), sessionExpires],
    );
    return inserted.rows[0];
  });
  await finishAuthentication(user.id, sessionToken, sessionExpires, attemptId);
  return user;
}

export async function signInWithPassword(input: {
  request: Request;
  email: string;
  password: string;
}): Promise<AuthenticatedUser> {
  const email = normalizeEmail(input.email);
  const password = z.string().min(1).max(128).parse(input.password);
  const attemptId = await beginAuthAttempt(input.request, "login", email, 12);
  const result = await query<UserRow>(
    `SELECT id, role, handle, email, password_hash
     FROM users WHERE lower(email) = $1 AND deleted_at IS NULL LIMIT 1`,
    [email],
  );
  const user = result.rows[0];
  const valid = user?.password_hash ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !valid) throw new ApiError(401, "Email or password is incorrect.", "invalid_credentials");

  const sessionToken = randomBytes(32).toString("base64url");
  const sessionExpires = new Date(Date.now() + sessionDays * 86_400_000);
  await transaction(async (client) => {
    await client.query(
      "INSERT INTO sessions(user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [user.id, hashToken(sessionToken), sessionExpires],
    );
    await client.query("UPDATE users SET last_login_at = now() WHERE id = $1", [user.id]);
  });
  await finishAuthentication(user.id, sessionToken, sessionExpires, attemptId);
  return { id: user.id, role: user.role, handle: user.handle, email: user.email };
}

async function beginAuthAttempt(
  request: Request,
  kind: "login" | "register",
  email: string,
  limit: number,
): Promise<string> {
  const emailHash = privateHash("email", email);
  const requestNetworkHash = networkHash(request);
  const recent = await query<{ attempts: string }>(
    `SELECT count(*)::text AS attempts FROM account_auth_attempts
     WHERE successful = false AND created_at >= now() - interval '30 minutes'
       AND (email_hash = $1 OR network_hash = $2)`,
    [emailHash, requestNetworkHash],
  );
  if (Number(recent.rows[0]?.attempts || 0) >= limit) {
    throw new ApiError(429, "Too many account attempts. Please try again later.", "auth_rate_limited");
  }
  await query("DELETE FROM account_auth_attempts WHERE created_at < now() - interval '30 days'");
  const inserted = await query<{ id: string }>(
    `INSERT INTO account_auth_attempts(kind, email_hash, network_hash)
     VALUES ($1, $2, $3) RETURNING id::text`,
    [kind, emailHash, requestNetworkHash],
  );
  return inserted.rows[0].id;
}

async function finishAuthentication(
  userId: string,
  sessionToken: string,
  sessionExpires: Date,
  attemptId: string,
): Promise<void> {
  const cookieStore = await cookies();
  const contributorToken = cookieStore.get(contributorCookieName)?.value;
  if (contributorToken && /^[A-Za-z0-9_-]{40,}$/.test(contributorToken)) {
    await claimAnonymousContributions(userId, contributorToken);
    cookieStore.delete(contributorCookieName);
  }
  await query("UPDATE account_auth_attempts SET successful = true WHERE id = $1", [attemptId]);
  setSessionCookie(cookieStore, sessionToken, sessionExpires);
}

async function claimAnonymousContributions(userId: string, contributorToken: string): Promise<void> {
  await transaction(async (client) => {
    const contributor = await client.query<{ id: string }>(
      "SELECT id FROM replay_contributors WHERE token_hash = $1 AND blocked_at IS NULL FOR UPDATE",
      [hashToken(contributorToken)],
    );
    const contributorId = contributor.rows[0]?.id;
    if (!contributorId) return;
    await client.query("UPDATE replay_batches SET user_id = $1, contributor_id = NULL WHERE contributor_id = $2", [userId, contributorId]);
    await client.query("UPDATE replay_uploads SET user_id = $1, contributor_id = NULL WHERE contributor_id = $2", [userId, contributorId]);
    await client.query("UPDATE replay_jobs SET user_id = $1, contributor_id = NULL WHERE contributor_id = $2", [userId, contributorId]);
    await client.query(
      "UPDATE replay_contributors SET claimed_by = $1, claimed_at = now() WHERE id = $2",
      [userId, contributorId],
    );
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("base64url");
  const derived = await scryptAsync(password, salt, 64) as Buffer;
  return `scrypt$v1$${salt}$${derived.toString("base64url")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, version, salt, encoded] = stored.split("$");
  if (algorithm !== "scrypt" || version !== "v1" || !salt || !encoded) return false;
  const expected = Buffer.from(encoded, "base64url");
  const derived = await scryptAsync(password, salt, expected.length) as Buffer;
  return expected.length === derived.length && timingSafeEqual(expected, derived);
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
      subject: "Your VALORANT reports beta sign-in link",
      html: `<p>Use this one-time link to sign in to the VALORANT reports beta:</p><p><a href="${escapeHtml(verifyUrl)}">Sign in</a></p><p>This link expires in ${loginTokenMinutes} minutes.</p>`,
    }),
  });
  if (!response.ok) throw new ApiError(502, "Could not send the sign-in email.", "email_delivery_failed");
}

export async function consumeMagicLink(token: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{40,}$/.test(token)) throw new ApiError(400, "Invalid sign-in link.", "invalid_login_token");
  const sessionToken = randomBytes(32).toString("base64url");
  const sessionExpires = new Date(Date.now() + sessionDays * 86_400_000);
  const userId = await transaction(async (client) => {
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
        `INSERT INTO users(email, handle, role) VALUES ($1, $2, $3)
         RETURNING id, role, handle, email`,
        [email, availableHandle(email), role],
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
    return user.id;
  });

  const cookieStore = await cookies();
  const contributorToken = cookieStore.get(contributorCookieName)?.value;
  if (contributorToken && /^[A-Za-z0-9_-]{40,}$/.test(contributorToken)) {
    await claimAnonymousContributions(userId, contributorToken);
    cookieStore.delete(contributorCookieName);
  }
  setSessionCookie(cookieStore, sessionToken, sessionExpires);
}

function setSessionCookie(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  sessionToken: string,
  sessionExpires: Date,
): void {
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
    `SELECT u.id, u.role, u.handle, u.email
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

function availableHandle(email: string): string {
  const base = email.split("@")[0].replace(/[^A-Za-z0-9._-]/g, "").slice(0, 14) || "member";
  return `${base}-${randomBytes(3).toString("hex")}`;
}

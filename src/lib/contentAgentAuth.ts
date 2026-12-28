import crypto from "crypto";
import { verifyOwnerPassphrase } from "@/lib/contentAgentServer";

export const SESSION_COOKIE_NAME = "portfolio_agent_session";
export const OAUTH_STATE_COOKIE_NAME = "portfolio_oauth_state";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function isGitHubOAuthConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() &&
      process.env.GITHUB_CLIENT_SECRET?.trim() &&
      process.env.SESSION_SECRET?.trim(),
  );
}

export function getAllowedGitHubLogin(): string {
  return (process.env.ALLOWED_GITHUB_LOGIN?.trim() || "vsvshinde1994").toLowerCase();
}

function getSessionSecret(): string | null {
  return process.env.SESSION_SECRET?.trim() || null;
}

function hmacSign(payloadB64: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseCookie(
  cookieHeader: string | null,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export function createSignedSession(login: string): string | null {
  const secret = getSessionSecret();
  if (!secret) return null;
  const payload = JSON.stringify({
    login: login.toLowerCase(),
    exp: Date.now() + SESSION_TTL_MS,
  });
  const payloadB64 = Buffer.from(payload, "utf-8").toString("base64url");
  const sig = hmacSign(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function verifySignedSession(
  cookieHeader: string | null,
): { valid: boolean; login?: string } {
  const secret = getSessionSecret();
  if (!secret) return { valid: false };
  const raw = parseCookie(cookieHeader, SESSION_COOKIE_NAME);
  if (!raw) return { valid: false };
  const parts = raw.split(".");
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sig] = parts;
  const expectedSig = hmacSign(payloadB64, secret);
  if (!timingSafeEqualStr(sig, expectedSig)) return { valid: false };

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8"),
    ) as { login?: unknown; exp?: unknown };
    if (
      typeof parsed.login !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return { valid: false };
    }
    if (parsed.login.toLowerCase() !== getAllowedGitHubLogin()) {
      return { valid: false };
    }
    return { valid: true, login: parsed.login };
  } catch {
    return { valid: false };
  }
}

export function createOAuthState(): { state: string; cookieValue: string } | null {
  const secret = getSessionSecret();
  if (!secret) return null;
  const state = crypto.randomBytes(24).toString("base64url");
  const payloadB64 = Buffer.from(
    JSON.stringify({ state, exp: Date.now() + STATE_TTL_MS }),
    "utf-8",
  ).toString("base64url");
  const sig = hmacSign(payloadB64, secret);
  return { state, cookieValue: `${payloadB64}.${sig}` };
}

export function verifyOAuthState(
  cookieHeader: string | null,
  returnedState: string | null,
): boolean {
  const secret = getSessionSecret();
  if (!secret || !returnedState) return false;
  const raw = parseCookie(cookieHeader, OAUTH_STATE_COOKIE_NAME);
  if (!raw) return false;
  const parts = raw.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  const expectedSig = hmacSign(payloadB64, secret);
  if (!timingSafeEqualStr(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8"),
    ) as { state?: unknown; exp?: unknown };
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return false;
    }
    return timingSafeEqualStr(parsed.state, returnedState);
  } catch {
    return false;
  }
}

export function buildCookieHeader(
  name: string,
  value: string,
  maxAgeSeconds: number,
  isSecure: boolean,
): string {
  const flags = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) flags.push("Secure");
  return flags.join("; ");
}

/**
 * Authorizes Agent API requests via EITHER:
 * 1. Signed HttpOnly GitHub OAuth session cookie (for ALLOWED_GITHUB_LOGIN), OR
 * 2. Fallback `x-agent-passphrase` header matching server-side `AGENT_PASSPHRASE`.
 */
export function verifyAgentRequest(request: Request): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const session = verifySignedSession(request.headers.get("cookie"));
  if (session.valid) {
    return { ok: true, status: 200 };
  }

  const providedPassphrase = request.headers.get("x-agent-passphrase");
  if (providedPassphrase && providedPassphrase.trim()) {
    return verifyOwnerPassphrase(providedPassphrase);
  }

  if (isGitHubOAuthConfigured()) {
    return {
      ok: false,
      status: 401,
      error: "Please sign in with GitHub to use the Agent.",
    };
  }

  return verifyOwnerPassphrase(null);
}

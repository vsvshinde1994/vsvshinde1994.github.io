// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildCookieHeader,
  createOAuthState,
  createSignedSession,
  getAllowedGitHubLogin,
  isGitHubOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  parseCookie,
  SESSION_COOKIE_NAME,
  verifyAgentRequest,
  verifyOAuthState,
  verifySignedSession,
} from "@/lib/contentAgentAuth";

const ENV_KEYS = [
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "SESSION_SECRET",
  "ALLOWED_GITHUB_LOGIN",
  "AGENT_PASSPHRASE",
] as const;

describe("contentAgentAuth", () => {
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it("parses URL-encoded cookie values safely", () => {
    expect(parseCookie(null, "a")).toBeNull();
    expect(parseCookie("foo=bar; token=abc%3D123%3D", "token")).toBe("abc=123=");
    expect(parseCookie("foo=bar", "missing")).toBeNull();
  });

  it("detects GitHub OAuth configuration and lowercases allowed login", () => {
    expect(isGitHubOAuthConfigured()).toBe(false);
    expect(getAllowedGitHubLogin()).toBe("vsvshinde1994");

    process.env.GITHUB_CLIENT_ID = "client-id";
    process.env.GITHUB_CLIENT_SECRET = "client-secret";
    process.env.SESSION_SECRET = "session-secret";
    process.env.ALLOWED_GITHUB_LOGIN = "VishalOwner";

    expect(isGitHubOAuthConfigured()).toBe(true);
    expect(getAllowedGitHubLogin()).toBe("vishalowner");
  });

  it("creates and verifies signed session cookies and rejects tampering, wrong login, or expiry", async () => {
    // Missing secret returns null
    expect(createSignedSession("vsvshinde1994")).toBeNull();
    expect(verifySignedSession(`${SESSION_COOKIE_NAME}=abc.def`)).toEqual({ valid: false });
    expect(createOAuthState()).toBeNull();
    expect(verifyOAuthState(`${OAUTH_STATE_COOKIE_NAME}=abc.def`, "state")).toBe(false);

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T00:00:00Z"));
    process.env.SESSION_SECRET = "super-secret-value";
    process.env.ALLOWED_GITHUB_LOGIN = "vsvshinde1994";

    // Malformed cookie (wrong segment count) and corrupted JSON payload
    expect(verifySignedSession(`${SESSION_COOKIE_NAME}=singlepart`)).toEqual({ valid: false });
    const cryptoMod = await import("crypto");
    const badB64 = Buffer.from("{bad json", "utf-8").toString("base64url");
    const badSig = cryptoMod
      .createHmac("sha256", "super-secret-value")
      .update(badB64)
      .digest("base64url");
    expect(verifySignedSession(`${SESSION_COOKIE_NAME}=${badB64}.${badSig}`)).toEqual({
      valid: false,
    });

    const token = createSignedSession("VsvShinde1994")!;
    expect(token).toBeTruthy();
    const cookieHeader = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
    expect(verifySignedSession(cookieHeader)).toEqual({
      valid: true,
      login: "vsvshinde1994",
    });

    // Tampered signature
    expect(verifySignedSession(`${cookieHeader}x`)).toEqual({ valid: false });

    // Unauthorized GitHub login
    const otherToken = createSignedSession("attacker")!;
    expect(
      verifySignedSession(`${SESSION_COOKIE_NAME}=${encodeURIComponent(otherToken)}`),
    ).toEqual({ valid: false });

    // Expired token (> 7 days)
    vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000 + 1000);
    expect(verifySignedSession(cookieHeader)).toEqual({ valid: false });
  });

  it("creates and verifies CSRF OAuth state cookies", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T00:00:00Z"));
    process.env.SESSION_SECRET = "oauth-secret";

    const bundle = createOAuthState()!;
    const cookieHeader = `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(bundle.cookieValue)}`;

    expect(verifyOAuthState(cookieHeader, bundle.state)).toBe(true);
    expect(verifyOAuthState(cookieHeader, "wrong-state")).toBe(false);
    expect(verifyOAuthState(cookieHeader, null)).toBe(false);
    expect(verifyOAuthState(null, bundle.state)).toBe(false);
    expect(verifyOAuthState(`${OAUTH_STATE_COOKIE_NAME}=singlepart`, bundle.state)).toBe(false);
    expect(verifyOAuthState(`${cookieHeader}tamper`, bundle.state)).toBe(false);

    const cryptoMod = await import("crypto");
    const badB64 = Buffer.from("{bad json", "utf-8").toString("base64url");
    const badSig = cryptoMod
      .createHmac("sha256", "oauth-secret")
      .update(badB64)
      .digest("base64url");
    expect(
      verifyOAuthState(`${OAUTH_STATE_COOKIE_NAME}=${badB64}.${badSig}`, "any"),
    ).toBe(false);

    vi.advanceTimersByTime(10 * 60 * 1000 + 1000);
    expect(verifyOAuthState(cookieHeader, bundle.state)).toBe(false);
  });

  it("builds HttpOnly SameSite=Lax cookie headers with optional Secure flag", () => {
    expect(buildCookieHeader("s", "a=b", 600, true)).toBe(
      "s=a%3Db; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure",
    );
    expect(buildCookieHeader("s", "", 0, false)).toBe(
      "s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    );
  });

  it("authorizes requests via session cookie, fallback passphrase, or returns proper error codes", () => {
    process.env.SESSION_SECRET = "session-secret";
    process.env.AGENT_PASSPHRASE = "owner-passphrase";
    const token = createSignedSession("vsvshinde1994")!;

    // 1. Valid session cookie
    expect(
      verifyAgentRequest(
        new Request("http://localhost:3000/api/content-agent/propose", {
          headers: { cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}` },
        }),
      ),
    ).toEqual({ ok: true, status: 200 });

    // 2. Valid passphrase fallback
    expect(
      verifyAgentRequest(
        new Request("http://localhost:3000/api/content-agent/propose", {
          headers: { "x-agent-passphrase": "owner-passphrase" },
        }),
      ),
    ).toEqual({ ok: true, status: 200 });

    // 3. Wrong passphrase
    expect(
      verifyAgentRequest(
        new Request("http://localhost:3000/api/content-agent/propose", {
          headers: { "x-agent-passphrase": "wrong" },
        }),
      ),
    ).toMatchObject({ ok: false, status: 401 });

    // 4. Unauthenticated when GitHub OAuth is configured
    process.env.GITHUB_CLIENT_ID = "id";
    process.env.GITHUB_CLIENT_SECRET = "secret";
    expect(
      verifyAgentRequest(
        new Request("http://localhost:3000/api/content-agent/propose"),
      ),
    ).toMatchObject({
      ok: false,
      status: 401,
      error: "Please sign in with GitHub to use the Agent.",
    });

    // 5. Unconfigured passphrase & OAuth
    delete process.env.GITHUB_CLIENT_ID;
    delete process.env.GITHUB_CLIENT_SECRET;
    delete process.env.AGENT_PASSPHRASE;
    expect(
      verifyAgentRequest(
        new Request("http://localhost:3000/api/content-agent/propose"),
      ),
    ).toMatchObject({ ok: false, status: 503 });
  });
});

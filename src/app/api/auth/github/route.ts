import {
  buildCookieHeader,
  createOAuthState,
  isGitHubOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
} from "@/lib/contentAgentAuth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!isGitHubOAuthConfigured()) {
    return Response.json(
      {
        error:
          "GitHub OAuth is not configured. Add GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and SESSION_SECRET in Vercel.",
      },
      { status: 503 },
    );
  }

  const clientId = process.env.GITHUB_CLIENT_ID!.trim();
  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/api/auth/callback`;
  const isSecure = origin.startsWith("https://");

  const stateBundle = createOAuthState();
  if (!stateBundle) {
    return Response.json({ error: "SESSION_SECRET is missing." }, { status: 503 });
  }

  const authUrl = new URL("https://github.com/login/oauth/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", "read:user");
  authUrl.searchParams.set("state", stateBundle.state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      "Set-Cookie": buildCookieHeader(
        OAUTH_STATE_COOKIE_NAME,
        stateBundle.cookieValue,
        600,
        isSecure,
      ),
    },
  });
}

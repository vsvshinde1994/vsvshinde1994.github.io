import {
  buildCookieHeader,
  createSignedSession,
  getAllowedGitHubLogin,
  isGitHubOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifyOAuthState,
} from "@/lib/contentAgentAuth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const reqUrl = new URL(request.url);
  const origin = reqUrl.origin;
  const isSecure = origin.startsWith("https://");
  const clearState = buildCookieHeader(OAUTH_STATE_COOKIE_NAME, "", 0, isSecure);

  if (!isGitHubOAuthConfigured()) {
    return Response.redirect(`${origin}/agent/?auth=unconfigured`, 302);
  }

  const code = reqUrl.searchParams.get("code");
  const state = reqUrl.searchParams.get("state");
  if (!code || !verifyOAuthState(request.headers.get("cookie"), state)) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/agent/?auth=invalid_state`,
        "Set-Cookie": clearState,
      },
    });
  }

  const clientId = process.env.GITHUB_CLIENT_ID!.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET!.trim();
  const redirectUri = `${origin}/api/auth/callback`;

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/agent/?auth=token_failed`,
        "Set-Cookie": clearState,
      },
    });
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/agent/?auth=token_missing`,
        "Set-Cookie": clearState,
      },
    });
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/vnd.github+json",
    },
  });
  if (!userRes.ok) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/agent/?auth=user_failed`,
        "Set-Cookie": clearState,
      },
    });
  }

  const user = (await userRes.json()) as { login?: string };
  const login = user.login?.toLowerCase();
  if (!login || login !== getAllowedGitHubLogin()) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/agent/?auth=forbidden`,
        "Set-Cookie": clearState,
      },
    });
  }

  const sessionToken = createSignedSession(login);
  if (!sessionToken) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/agent/?auth=session_error`,
        "Set-Cookie": clearState,
      },
    });
  }

  const headers = new Headers();
  headers.append("Location", `${origin}/agent/`);
  headers.append("Set-Cookie", clearState);
  headers.append(
    "Set-Cookie",
    buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, 7 * 24 * 60 * 60, isSecure),
  );

  return new Response(null, { status: 302, headers });
}

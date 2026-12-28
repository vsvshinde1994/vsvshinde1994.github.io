import {
  isGitHubOAuthConfigured,
  verifySignedSession,
} from "@/lib/contentAgentAuth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = verifySignedSession(request.headers.get("cookie"));
  return Response.json({
    authenticated: session.valid,
    login: session.login ?? null,
    oauthConfigured: isGitHubOAuthConfigured(),
  });
}

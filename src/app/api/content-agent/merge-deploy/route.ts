import {
  isGitHubOAuthConfigured,
  verifySignedSession,
} from "@/lib/contentAgentAuth";
import {
  MergeDeployError,
  mergePullRequestAndDeploy,
} from "@/lib/contentAgentServer";

export const runtime = "nodejs";

export async function POST(request: Request) {
  // Same-origin guard in addition to SameSite=Lax session cookie
  const origin = request.headers.get("origin");
  if (origin) {
    const expectedOrigin = new URL(request.url).origin;
    if (origin !== expectedOrigin) {
      return Response.json(
        { error: "Cross-origin merge requests are not allowed." },
        { status: 403 },
      );
    }
  }

  if (!isGitHubOAuthConfigured()) {
    return Response.json(
      {
        error:
          "GitHub OAuth is required for Merge PR & Deploy. Configure GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and SESSION_SECRET in Vercel.",
      },
      { status: 503 },
    );
  }

  const session = verifySignedSession(request.headers.get("cookie"));
  if (!session.valid) {
    return Response.json(
      { error: "Please sign in with GitHub to merge PRs and trigger deployments." },
      { status: 401 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    prNumber?: unknown;
    expectedHeadRef?: unknown;
  } | null;

  const prNumber = typeof body?.prNumber === "number" ? body.prNumber : NaN;
  const expectedHeadRef =
    typeof body?.expectedHeadRef === "string" && body.expectedHeadRef.trim()
      ? body.expectedHeadRef.trim()
      : undefined;

  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    return Response.json(
      { error: "A valid positive integer prNumber is required." },
      { status: 400 },
    );
  }

  try {
    const result = await mergePullRequestAndDeploy({
      prNumber,
      expectedHeadRef,
    });
    return Response.json({
      ...result,
      mergedBy: session.login,
    });
  } catch (err) {
    if (err instanceof MergeDeployError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    const message =
      err instanceof Error ? err.message : "Failed to merge PR and deploy.";
    return Response.json({ error: message }, { status: 500 });
  }
}

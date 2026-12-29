import { verifyAgentRequest } from "@/lib/contentAgentAuth";
import {
  getPullRequestPreviewStatus,
  MergeDeployError,
} from "@/lib/contentAgentServer";

export const runtime = "nodejs";

function corsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("origin");
  const allowed = new Set([
    "https://vsvshinde1994.github.io",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ]);
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-agent-passphrase",
  };
  if (origin && allowed.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function GET(request: Request) {
  const headers = corsHeaders(request);
  const auth = verifyAgentRequest(request);
  if (!auth.ok) {
    return Response.json({ error: auth.error }, { status: auth.status, headers });
  }

  const prParam = new URL(request.url).searchParams.get("prNumber") ?? "";
  const prNumber = Number(prParam);
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    return Response.json(
      { error: "A valid positive integer prNumber query parameter is required." },
      { status: 400, headers },
    );
  }

  try {
    const preview = await getPullRequestPreviewStatus(prNumber);
    return Response.json(preview, { headers });
  } catch (err) {
    if (err instanceof MergeDeployError) {
      return Response.json({ error: err.message }, { status: err.status, headers });
    }
    const message =
      err instanceof Error ? err.message : "Failed to fetch PR preview status.";
    return Response.json({ error: message }, { status: 500, headers });
  }
}

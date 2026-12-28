import {
  createMultiFilePullRequest,
  isAllowedCodePath,
  verifyOwnerPassphrase,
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
    "Access-Control-Allow-Methods": "POST, OPTIONS",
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

export async function POST(request: Request) {
  const headers = corsHeaders(request);
  const auth = verifyOwnerPassphrase(request.headers.get("x-agent-passphrase"));
  if (!auth.ok) {
    return Response.json({ error: auth.error }, { status: auth.status, headers });
  }

  const body = (await request.json().catch(() => null)) as {
    summary?: unknown;
    explanation?: unknown;
    files?: unknown;
  } | null;

  const summary = typeof body?.summary === "string" ? body.summary.trim() : "";
  const explanation =
    typeof body?.explanation === "string" ? body.explanation.trim() : "";

  if (!summary || !Array.isArray(body?.files) || body.files.length === 0) {
    return Response.json(
      { error: "A summary and at least one file edit are required." },
      { status: 400, headers },
    );
  }

  const files: Array<{ path: string; content: string }> = [];
  for (const entry of body.files.slice(0, 3)) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const path = typeof rec.path === "string" ? rec.path.trim() : "";
    const content = typeof rec.updatedContent === "string"
      ? rec.updatedContent
      : typeof rec.content === "string"
        ? rec.content
        : "";
    if (!isAllowedCodePath(path)) {
      return Response.json(
        { error: `Disallowed file path: ${path}` },
        { status: 400, headers },
      );
    }
    if (!content.trim()) {
      return Response.json(
        { error: `Empty content for ${path}` },
        { status: 400, headers },
      );
    }
    files.push({ path, content });
  }

  if (files.length === 0) {
    return Response.json(
      { error: "No valid file edits supplied." },
      { status: 400, headers },
    );
  }

  try {
    const pr = await createMultiFilePullRequest({
      summary,
      explanation,
      files,
    });
    return Response.json(pr, { headers });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to open code PR.";
    return Response.json({ error: message }, { status: 500, headers });
  }
}

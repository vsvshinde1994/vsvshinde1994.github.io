import {
  proposeCodeEdit,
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
    instruction?: unknown;
  } | null;

  const instruction =
    typeof body?.instruction === "string" ? body.instruction.trim() : "";
  if (!instruction) {
    return Response.json(
      { error: "A UI/code update instruction is required." },
      { status: 400, headers },
    );
  }

  try {
    const proposal = await proposeCodeEdit(instruction);
    return Response.json(proposal, { headers });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to propose code change.";
    return Response.json({ error: message }, { status: 422, headers });
  }
}

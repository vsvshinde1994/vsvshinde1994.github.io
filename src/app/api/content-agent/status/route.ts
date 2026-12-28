import { getAgentServerStatus } from "@/lib/contentAgentServer";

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
  return Response.json(getAgentServerStatus(), {
    headers: corsHeaders(request),
  });
}

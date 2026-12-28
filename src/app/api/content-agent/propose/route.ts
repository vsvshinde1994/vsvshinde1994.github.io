import { portfolio as basePortfolio, type PortfolioData } from "@/data/portfolio";
import { applyPortfolioPatch, validatePortfolio } from "@/lib/contentAgent";
import {
  OutOfContentScopeError,
  proposePortfolioPatch,
} from "@/lib/contentAgentServer";
import { verifyAgentRequest } from "@/lib/contentAgentAuth";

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
  const auth = verifyAgentRequest(request);
  if (!auth.ok) {
    return Response.json({ error: auth.error }, { status: auth.status, headers });
  }

  const body = (await request.json().catch(() => null)) as {
    instruction?: unknown;
    currentPortfolio?: PortfolioData;
  } | null;

  const instruction =
    typeof body?.instruction === "string" ? body.instruction.trim() : "";
  if (!instruction) {
    return Response.json(
      { error: "An update instruction is required." },
      { status: 400, headers },
    );
  }

  const currentPortfolio =
    body?.currentPortfolio && typeof body.currentPortfolio === "object"
      ? body.currentPortfolio
      : basePortfolio;

  try {
    const proposal = await proposePortfolioPatch(instruction, currentPortfolio);
    const updatedPortfolio = applyPortfolioPatch(currentPortfolio, proposal.patch);
    const issues = validatePortfolio(updatedPortfolio);

    return Response.json(
      {
        patch: proposal.patch,
        updatedPortfolio,
        issues,
        engine: proposal.engine,
        model: proposal.model,
      },
      { headers },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to propose update.";
    if (err instanceof OutOfContentScopeError) {
      return Response.json(
        { error: message, code: "OUT_OF_CONTENT_SCOPE" },
        { status: 422, headers },
      );
    }
    return Response.json({ error: message }, { status: 422, headers });
  }
}

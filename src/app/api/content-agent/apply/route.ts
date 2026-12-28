import { portfolio as basePortfolio, type PortfolioData } from "@/data/portfolio";
import {
  applyPortfolioPatch,
  isValidPortfolioPatch,
  renderPortfolioTs,
  validatePortfolio,
} from "@/lib/contentAgent";
import {
  createPortfolioPullRequest,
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
    patch?: unknown;
    currentPortfolio?: PortfolioData;
  } | null;

  if (!isValidPortfolioPatch(body?.patch)) {
    return Response.json(
      { error: "A valid PortfolioPatch payload is required." },
      { status: 400, headers },
    );
  }

  const currentPortfolio =
    body?.currentPortfolio && typeof body.currentPortfolio === "object"
      ? body.currentPortfolio
      : basePortfolio;

  const updatedPortfolio = applyPortfolioPatch(currentPortfolio, body.patch);
  const issues = validatePortfolio(updatedPortfolio);
  const errors = issues.filter((issue) => issue.severity === "error");
  if (errors.length > 0) {
    return Response.json(
      {
        error: "Resolve validation errors before opening a PR.",
        issues,
      },
      { status: 409, headers },
    );
  }

  const warnings = issues.filter((issue) => issue.severity === "warning");
  const updatedSource = renderPortfolioTs(updatedPortfolio);

  try {
    const pr = await createPortfolioPullRequest({
      updatedSource,
      summary: body.patch.summary,
      warningsCount: warnings.length,
    });

    return Response.json(
      {
        ...pr,
        warnings,
      },
      { headers },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create pull request.";
    return Response.json({ error: message }, { status: 500, headers });
  }
}

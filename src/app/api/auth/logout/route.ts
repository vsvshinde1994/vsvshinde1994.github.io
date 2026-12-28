import { buildCookieHeader, SESSION_COOKIE_NAME } from "@/lib/contentAgentAuth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const isSecure = new URL(request.url).origin.startsWith("https://");
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": buildCookieHeader(SESSION_COOKIE_NAME, "", 0, isSecure),
    },
  });
}

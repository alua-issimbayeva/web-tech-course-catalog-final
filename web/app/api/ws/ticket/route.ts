import { apiUrl } from "@/lib/api";
import { isSameOrigin, problem } from "@/lib/route-guard";
import { readToken } from "@/lib/session";

// RT-02: the browser gets a one-time WebSocket ticket here. The JWT stays in the
// httpOnly cookie and goes to the API only from this server; the ticket, which
// works once and for 30 seconds, is all the browser ever puts in the socket URL.
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "forbidden", "Cross-site request refused");
  const token = await readToken();
  if (!token) return problem(401, "unauthorized", "Sign in for live updates");

  const upstream = await fetch(`${apiUrl()}/ws/ticket`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!upstream.ok) {
    return problem(upstream.status === 401 ? 401 : 502, "unauthorized", "No ticket was issued");
  }
  const { ticket } = (await upstream.json()) as { ticket: string };
  return Response.json({ ticket }, { headers: { "Cache-Control": "no-store" } });
}

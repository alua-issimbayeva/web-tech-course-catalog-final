import type { NextRequest } from "next/server";
import { apiUrl } from "@/lib/api";
import { isSameOrigin, maxVideoBytes, problem } from "@/lib/route-guard";
import { readToken } from "@/lib/session";

// VID-04: the browser gets lesson videos from this site, never from the API. The
// JWT stays in the httpOnly cookie, and the API address never reaches the browser.
// proxy.ts skips /api/, so request bodies are streamed rather than buffered.

const PASSED_ON = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "cache-control",
  "etag",
  "last-modified",
];

function lessonPath(id: string): string | null {
  return /^\d+$/.test(id) ? `${apiUrl()}/lessons/${id}/video` : null;
}

/** The video, with Range passed on so seeking works (206 and 416 come from the API). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/lessons/[id]/video">) {
  const url = lessonPath((await ctx.params).id);
  if (!url) return problem(404, "lesson-not-found", "There is no such lesson");
  const token = await readToken();
  // 401, not a redirect: this address is fetched by <video>, not opened as a page
  if (!token) return problem(401, "unauthorized", "Sign in to watch this lesson");

  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  for (const name of ["range", "if-range"]) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  const upstream = await fetch(url, { headers, cache: "no-store", signal: request.signal });

  const out = new Headers({ "X-Content-Type-Options": "nosniff" });
  for (const name of PASSED_ON) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

/** The administrator's upload: the file body goes on to the API as a stream. */
export async function PUT(request: NextRequest, ctx: RouteContext<"/api/lessons/[id]/video">) {
  if (!isSameOrigin(request)) return problem(403, "forbidden", "Cross-site request refused");
  const url = lessonPath((await ctx.params).id);
  if (!url) return problem(404, "lesson-not-found", "There is no such lesson");
  const token = await readToken();
  if (!token) return problem(401, "unauthorized", "Your session has expired, sign in again");
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > maxVideoBytes()) {
    return problem(413, "video-too-large", "The file is larger than the upload limit");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    // the API decides the format from the file's first bytes, not from this header
    "Content-Type": "application/octet-stream",
  };
  if (length > 0) headers["Content-Length"] = String(length);
  // duplex "half" is required by Node's fetch for a streamed request body; the DOM
  // RequestInit type does not list it yet
  const init: RequestInit & { duplex: "half" } = {
    method: "PUT",
    headers,
    body: request.body,
    duplex: "half",
    cache: "no-store",
  };
  let upstream: Response;
  try {
    upstream = await fetch(url, init);
  } catch {
    return problem(502, "upload-failed", "The upload was interrupted, try again");
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json" },
  });
}

import "server-only";

/**
 * SEC-07: a Route Handler that changes data on the strength of the cookie accepts
 * only requests whose Origin is this site. A form or a script on another site
 * either sends a foreign Origin or none; both are refused.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const expected = process.env.FRONTEND_ORIGIN;
  return Boolean(origin && expected && origin === expected);
}

/** An error in the same Problem Details format as the API's. */
export function problem(status: number, code: string, detail: string): Response {
  const titles: Record<number, string> = {
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    413: "Content Too Large",
    502: "Bad Gateway",
  };
  return Response.json(
    { type: `https://example.com/problems/${code}`, title: titles[status] ?? "Error", status, detail },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

/** The upload limit in MB, the same MAX_VIDEO_MB the API enforces. */
export function maxVideoMb(): number {
  return Number(process.env.MAX_VIDEO_MB) || 50;
}

export function maxVideoBytes(): number {
  return maxVideoMb() * 1024 * 1024;
}

import { NextResponse, type NextRequest } from "next/server";

// Pages that need a session. This is only an early redirect for a request
// without any cookie; the real check is verifySession() on the page itself.
const PROTECTED = [/^\/my-courses/, /^\/account/, /^\/assistant/, /^\/admin/, /^\/courses\/[^/]+\/lessons\//];

const API = process.env.NEXT_PUBLIC_API_URL ?? "";
const WS = process.env.NEXT_PUBLIC_WS_URL ?? "";
const isDev = process.env.NODE_ENV === "development";
// HSTS only where the site is served over HTTPS (the public deployment)
const isHttps = (process.env.FRONTEND_ORIGIN ?? "").startsWith("https://");

function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    // no 'unsafe-inline': only scripts carrying this request's nonce run;
    // 'unsafe-eval' only in development, where React needs it for error stacks
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // style attributes (progress bar widths) cannot carry a nonce
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // the browser talks to the API only for public reads and the WebSocket
    `connect-src 'self' ${API} ${WS}`.trim(),
    // lesson videos come from this site's Route Handler, never from the API
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (PROTECTED.some((re) => re.test(pathname)) && !request.cookies.has("session")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);

  // Next.js reads the nonce from the request's CSP header while rendering
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (isHttps) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return response;
}

export const config = {
  matcher: [
    {
      // Route Handlers under /api (video, upload, WebSocket ticket) are left out:
      // a body passing through the proxy is copied into memory and truncated
      source: "/((?!api/|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};

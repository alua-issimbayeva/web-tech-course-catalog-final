# web

The frontend: Next.js 16 (App Router), React 19, TypeScript in strict mode, Tailwind
CSS and shadcn/ui. The usual way to run it is Docker Compose from the repository root.
This page covers working on it directly.

## How it is built

- **Server Components by default.** Pages read data on the server. `"use client"` is used
  only where the browser is needed: the catalog filter, forms, like and enroll buttons.
- **The session** is the API's JWT in an httpOnly, Secure, SameSite=Lax cookie, set by a
  Server Action (`lib/session.ts`). The browser never sees the token.
- **Access** is checked in the data access layer (`lib/dal.ts`, `verifySession()`) on
  every protected page and in every Server Action. `proxy.ts` only redirects early and
  sets the security headers: a per-request CSP nonce, nosniff, Referrer-Policy, and HSTS
  when served over https.
- **Redirects after sign-in** go only to a path inside the site (`lib/next-path.ts`).
- **API errors** arrive as Problem Details. `lib/api.ts` turns them into messages next to
  the form fields.

## Running without Docker

You need Node.js 24. Create `web/.env.local`:

```bash
API_URL=http://localhost:8000              # the API, for the Next.js server
NEXT_PUBLIC_API_URL=http://localhost:8000  # the API, for the browser
NEXT_PUBLIC_WS_URL=ws://localhost:8000/ws  # real-time updates
FRONTEND_ORIGIN=http://localhost:3000      # the Origin check of uploads; HSTS when https
MAX_VIDEO_MB=50                            # the same upload limit as the API
```

Then:

```bash
npm ci
npm run dev        # http://localhost:3000
```

Without `API_URL` the server stops at start with a clear message instead of failing on
the first request. `NEXT_PUBLIC_*` values are built into the browser bundle, so in Docker
they are build arguments.

## Before a commit

```bash
npm run lint
npm run build
```

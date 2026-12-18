import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { loginUrl } from "@/lib/next-path";
import { readToken } from "@/lib/session";

export type CurrentUser = {
  id: number;
  email: string;
  role: "student" | "admin";
  studentId: number | null;
  name: string | null;
};

type Session =
  | { state: "anonymous" }
  | { state: "expired" }
  | { state: "signed-in"; user: CurrentUser; token: string };

// The real check: the API verifies the signature and looks in the database.
// proxy.ts only redirects early when there is no cookie at all.
const getSession = cache(async (): Promise<Session> => {
  const token = await readToken();
  if (!token) return { state: "anonymous" };
  const res = await apiFetch("/me", { token });
  if (res.status === 401) return { state: "expired" };
  // any other error is a failure, not "not signed in": let it reach error.tsx
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return { state: "signed-in", user: (await res.json()) as CurrentUser, token };
});

/** The user, or null for a guest: for pages that everyone may see. */
export async function getUser(): Promise<CurrentUser | null> {
  const session = await getSession();
  return session.state === "signed-in" ? session.user : null;
}

/** The user and the token, or a redirect to /login?next=<path>. */
export async function verifySession(
  path: string,
): Promise<{ user: CurrentUser; token: string }> {
  const session = await getSession();
  if (session.state === "anonymous") redirect(loginUrl(path));
  if (session.state === "expired") redirect(loginUrl(path, "expired"));
  return { user: session.user, token: session.token };
}

/**
 * For admin pages: a guest goes to sign-in, a signed-in non-admin gets null and
 * the page shows "Insufficient permissions" (table 5.4). The API checks the role
 * again on every call; this only decides what to render.
 */
export async function verifyAdmin(
  path: string,
): Promise<{ user: CurrentUser; token: string } | null> {
  const session = await verifySession(path);
  return session.user.role === "admin" ? session : null;
}

/**
 * For Server Actions: the token or null. A missing or expired session is not
 * an exception here: the action answers with a redirect to /login instead.
 */
export async function sessionToken(): Promise<{ user: CurrentUser; token: string } | null> {
  const session = await getSession();
  return session.state === "signed-in" ? { user: session.user, token: session.token } : null;
}

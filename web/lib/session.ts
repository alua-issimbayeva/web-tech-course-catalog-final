import "server-only";
import { cookies } from "next/headers";

const COOKIE = "session";

// The token is stored in an httpOnly cookie: the page's JavaScript can't read it,
// and the JWT never reaches the browser's code or localStorage.
export async function saveToken(token: string, maxAgeSeconds: number) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, // document.cookie doesn't see it: XSS can't steal the token
    secure: true, // HTTPS only (browsers make an exception for localhost)
    sameSite: "lax", // not sent with requests started by another site (CSRF)
    path: "/",
    maxAge: maxAgeSeconds, // the cookie doesn't outlive the token
  });
}

export async function readToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value;
}

export async function deleteSession() {
  (await cookies()).delete(COOKIE);
}

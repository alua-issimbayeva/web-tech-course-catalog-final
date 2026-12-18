"use server";

import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { safeNext } from "@/lib/next-path";
import { saveToken } from "@/lib/session";

export type LoginState = { error?: string; email?: string } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // validated again here: the hidden field can be edited by anyone (SEC-07)
  const next = safeNext(formData.get("next"));
  if (!email || !password) return { error: "Enter your e-mail and password", email };

  // the API expects a form (OAuth2PasswordRequestForm), not JSON
  const res = await apiFetch("/auth/login", {
    method: "POST",
    form: { username: email, password },
  });
  if (res.status === 429) {
    const seconds = Number(res.headers.get("Retry-After") ?? "900");
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    return { error: `Too many failed attempts. Try again in ${minutes} min.`, email };
  }
  // one text for every failure, as in the API; the e-mail goes back to the form
  if (!res.ok) return { error: "Invalid e-mail or password", email };

  const { access_token, expires_in } = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  await saveToken(access_token, expires_in);
  // not inside try/catch: redirect works by throwing
  redirect(next);
}

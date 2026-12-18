"use server";

import { redirect } from "next/navigation";
import { apiFetch, fieldErrors, problemCode, type Problem } from "@/lib/api";
import { safeNext } from "@/lib/next-path";
import { saveToken } from "@/lib/session";

export type RegisterState =
  | {
      values?: { email: string; name: string };
      errors?: Record<string, string>;
      error?: string;
    }
  | undefined;

export async function register(
  _prev: RegisterState,
  formData: FormData,
): Promise<RegisterState> {
  const values = {
    email: String(formData.get("email") ?? "").trim(),
    name: String(formData.get("name") ?? "").trim(),
  };
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  const res = await apiFetch("/auth/register", {
    method: "POST",
    json: { ...values, password },
  });
  if (!res.ok) {
    // the server is the authority: its messages go next to the fields
    const problem = (await res.json().catch(() => null)) as Problem | null;
    if (res.status === 409 && problem && problemCode(problem) === "email-taken") {
      return { values, errors: { email: "This e-mail is already registered" } };
    }
    if (res.status === 422) return { values, errors: fieldErrors(problem) };
    return { values, error: "Registration failed. Please try again later." };
  }

  // signed in right away (FR-03)
  const { access_token, expires_in } = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  await saveToken(access_token, expires_in);
  redirect(next);
}

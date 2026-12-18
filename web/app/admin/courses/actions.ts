"use server";

import { redirect } from "next/navigation";
import { apiFetch, fieldErrors, problemCode, type Problem } from "@/lib/api";
import { sessionToken } from "@/lib/dal";
import { loginUrl } from "@/lib/next-path";

// FR-07. Every action checks the role itself: a Server Action is a public POST
// endpoint, whatever the page that shows its form. Next.js compares Origin with
// Host for Server Actions, so another site cannot call them (SEC-07).

export type FormState = {
  ok: boolean;
  message?: string;
  errors: Record<string, string>;
  /** what was typed, so a refused form keeps it */
  values?: Record<string, string>;
};

const FORBIDDEN = "Only the administrator can manage courses.";

/** The administrator's token; null for a signed-in user without the role. */
async function requireAdmin(): Promise<string | null> {
  const session = await sessionToken();
  if (!session) redirect(loginUrl("/admin/courses", "expired"));
  return session.user.role === "admin" ? session.token : null;
}

async function problemOf(res: Response): Promise<Problem | null> {
  return (await res.json().catch(() => null)) as Problem | null;
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function saveCourse(_previous: FormState, form: FormData): Promise<FormState> {
  const token = await requireAdmin();
  if (!token) return { ok: false, message: FORBIDDEN, errors: {} };
  const mode = text(form, "mode");
  const id = text(form, "id");
  const values = Object.fromEntries(
    ["id", "title", "description", "credits", "level"].map((name) => [name, text(form, name)]),
  );
  values.isElective = form.get("isElective") === "on" ? "on" : "";

  const course = {
    title: values.title,
    description: values.description,
    credits: Number(values.credits),
    isElective: values.isElective === "on",
    level: values.level,
  };
  const res =
    mode === "edit"
      ? await apiFetch(`/courses/${encodeURIComponent(id)}`, { method: "PUT", token, json: course })
      : await apiFetch("/courses", { method: "POST", token, json: { id, ...course } });

  if (res.status === 401) redirect(loginUrl("/admin/courses", "expired"));
  if (!res.ok) {
    const problem = await problemOf(res);
    const code = problem ? problemCode(problem) : "";
    if (code === "course-id-taken") {
      return { ok: false, errors: { id: "A course with this id already exists." }, values };
    }
    if (code === "course-not-found") {
      return { ok: false, message: "This course no longer exists.", errors: {}, values };
    }
    if (res.status === 422) {
      return { ok: false, message: "Check the fields.", errors: fieldErrors(problem), values };
    }
    return { ok: false, message: "Could not save the course. Try again.", errors: {}, values };
  }
  redirect(`/admin/courses?saved=${encodeURIComponent(id)}`);
}

export type DeleteResult = { ok: true } | { ok: false; error: string };

export async function deleteCourse(courseId: string): Promise<DeleteResult> {
  const token = await requireAdmin();
  if (!token) return { ok: false, error: FORBIDDEN };
  const res = await apiFetch(`/courses/${encodeURIComponent(courseId)}`, {
    method: "DELETE",
    token,
  });
  if (res.status === 401) redirect(loginUrl("/admin/courses", "expired"));
  if (res.ok || res.status === 404) return { ok: true };
  const problem = await problemOf(res);
  if (problem && problemCode(problem) === "course-has-enrollments") {
    return { ok: false, error: "Students are enrolled in this course, so it cannot be deleted." };
  }
  return { ok: false, error: "Could not delete the course. Try again." };
}

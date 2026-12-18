"use server";

import { redirect } from "next/navigation";
import { apiFetch, fieldErrors, problemCode, type Problem } from "@/lib/api";
import { sessionToken } from "@/lib/dal";
import { loginUrl } from "@/lib/next-path";

// VID-02. The video itself never passes through a Server Action (they accept 1 MB):
// the form saves the lesson here, then the browser sends the file to the Route Handler.

export type LessonInput = {
  title: string;
  description: string;
  durationSeconds: number;
  position: number | null;
  isPreview: boolean;
};

export type SaveResult =
  | { ok: true; lessonId: number }
  | { ok: false; message?: string; errors: Record<string, string> };

function lessonsPage(courseId: string): string {
  return `/admin/courses/${encodeURIComponent(courseId)}/lessons`;
}

const FORBIDDEN = "Only the administrator can manage lessons.";

/** The administrator's token; null for a signed-in user without the role. */
async function requireAdmin(courseId: string): Promise<string | null> {
  const session = await sessionToken();
  if (!session) redirect(loginUrl(lessonsPage(courseId), "expired"));
  return session.user.role === "admin" ? session.token : null;
}

/** Create a lesson (a draft until its video arrives) or edit one. */
export async function saveLesson(
  courseId: string,
  lessonId: number | null,
  input: LessonInput,
): Promise<SaveResult> {
  const token = await requireAdmin(courseId);
  if (!token) return { ok: false, message: FORBIDDEN, errors: {} };
  const body = {
    title: String(input.title).trim(),
    description: String(input.description).trim(),
    durationSeconds: Number(input.durationSeconds),
    position: input.position === null ? null : Number(input.position),
    isPreview: Boolean(input.isPreview),
  };
  const res =
    lessonId === null
      ? await apiFetch(`/courses/${encodeURIComponent(courseId)}/lessons`, {
          method: "POST",
          token,
          json: body,
        })
      : await apiFetch(`/lessons/${Number(lessonId)}`, { method: "PUT", token, json: body });

  if (res.status === 401) redirect(loginUrl(lessonsPage(courseId), "expired"));
  if (!res.ok) {
    const problem = (await res.json().catch(() => null)) as Problem | null;
    const code = problem ? problemCode(problem) : "";
    if (code === "course-not-found") return { ok: false, message: "This course no longer exists.", errors: {} };
    if (code === "lesson-not-found") return { ok: false, message: "This lesson no longer exists.", errors: {} };
    if (res.status === 422) return { ok: false, message: "Check the fields.", errors: fieldErrors(problem) };
    return { ok: false, message: "Could not save the lesson. Try again.", errors: {} };
  }
  const lesson = (await res.json()) as { id: number };
  return { ok: true, lessonId: lesson.id };
}

export async function deleteLesson(
  courseId: string,
  lessonId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = await requireAdmin(courseId);
  if (!token) return { ok: false, error: FORBIDDEN };
  const res = await apiFetch(`/lessons/${Number(lessonId)}`, { method: "DELETE", token });
  if (res.status === 401) redirect(loginUrl(lessonsPage(courseId), "expired"));
  if (res.ok || res.status === 404) return { ok: true };
  return { ok: false, error: "Could not delete the lesson. Try again." };
}

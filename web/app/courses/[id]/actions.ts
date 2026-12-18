"use server";

import { redirect } from "next/navigation";
import { apiFetch, problemCode, type Problem } from "@/lib/api";
import { sessionToken } from "@/lib/dal";
import { loginUrl } from "@/lib/next-path";

export type ActionResult =
  | { ok: true; likes?: number; enrolledCount?: number; enrollmentId?: number }
  | { ok: false; error: string };

// Server Actions are POST-only, and Next.js compares their Origin with Host:
// a form on another site cannot call them (SEC-07).

async function requireSession(courseId: string) {
  const session = await sessionToken();
  // a guest (or an expired session) goes to sign-in and comes back here
  if (!session) redirect(loginUrl(`/courses/${encodeURIComponent(courseId)}`));
  return session;
}

async function problemOf(res: Response): Promise<Problem | null> {
  return (await res.json().catch(() => null)) as Problem | null;
}

export async function likeCourse(courseId: string): Promise<ActionResult> {
  const { token } = await requireSession(courseId);
  const res = await apiFetch(`/courses/${encodeURIComponent(courseId)}/like`, {
    method: "POST",
    token,
  });
  if (res.status === 401) redirect(loginUrl(`/courses/${encodeURIComponent(courseId)}`, "expired"));
  if (!res.ok) return { ok: false, error: "Could not like the course. Try again." };
  const course = (await res.json()) as { likes: number; enrolledCount: number };
  return { ok: true, likes: course.likes, enrolledCount: course.enrolledCount };
}

export async function enrollInCourse(courseId: string): Promise<ActionResult> {
  const { token } = await requireSession(courseId);
  // no studentId: the API takes the student from the token
  const res = await apiFetch("/enrollments", { method: "POST", token, json: { courseId } });
  if (res.status === 401) redirect(loginUrl(`/courses/${encodeURIComponent(courseId)}`, "expired"));
  if (!res.ok) {
    const problem = await problemOf(res);
    const code = problem ? problemCode(problem) : "";
    if (code === "already-enrolled") return { ok: false, error: "You are already enrolled." };
    if (code === "student-not-found") {
      return { ok: false, error: "This account has no student profile." };
    }
    return { ok: false, error: "Could not enroll. Try again." };
  }
  const enrollment = (await res.json()) as { id: number };
  return { ok: true, enrollmentId: enrollment.id, enrolledCount: await enrolledCount(courseId) };
}

/** FR-06: the owner cancels; progress marks are kept for a later return. */
export async function cancelEnrollment(
  courseId: string,
  enrollmentId: number,
): Promise<ActionResult> {
  const { token } = await requireSession(courseId);
  const res = await apiFetch(`/enrollments/${Number(enrollmentId)}`, { method: "DELETE", token });
  if (res.status === 401) redirect(loginUrl(`/courses/${encodeURIComponent(courseId)}`, "expired"));
  // 404: already cancelled, for example in another tab; the result is the same
  if (!res.ok && res.status !== 404) {
    return { ok: false, error: "Could not cancel the enrollment. Try again." };
  }
  return { ok: true, enrolledCount: await enrolledCount(courseId) };
}

async function enrolledCount(courseId: string): Promise<number | undefined> {
  const course = await apiFetch(`/courses/${encodeURIComponent(courseId)}`);
  return course.ok ? ((await course.json()) as { enrolledCount: number }).enrolledCount : undefined;
}

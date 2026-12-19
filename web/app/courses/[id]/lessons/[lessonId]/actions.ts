"use server";

import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { sessionToken } from "@/lib/dal";
import { loginUrl } from "@/lib/next-path";

export type ToggleResult = { ok: true; completed: boolean } | { ok: false; error: string };

/** VID-05: mark a lesson completed or remove the mark. Only an enrolled student may. */
export async function setLessonCompleted(
  courseId: string,
  lessonId: number,
  completed: boolean,
): Promise<ToggleResult> {
  const here = `/courses/${encodeURIComponent(courseId)}/lessons/${Number(lessonId)}`;
  const session = await sessionToken();
  if (!session) redirect(loginUrl(here, "expired"));
  const res = await apiFetch(`/lessons/${Number(lessonId)}/progress`, {
    method: "PUT",
    token: session.token,
    json: { completed: Boolean(completed) },
  });
  if (res.status === 401) redirect(loginUrl(here, "expired"));
  if (res.status === 403) return { ok: false, error: "Enroll in the course to track progress." };
  if (!res.ok) return { ok: false, error: "Could not save your progress. Try again." };
  return { ok: true, completed: Boolean(completed) };
}

/**
 * Resume where you left off: the player reports the second it reached, at most
 * every 15 s and on pause. A failure is ignored: the next report tries again.
 */
export async function saveLessonPosition(lessonId: number, seconds: number): Promise<void> {
  const session = await sessionToken();
  if (!session) return;
  const second = Math.max(0, Math.floor(Number(seconds) || 0));
  await apiFetch(`/lessons/${Number(lessonId)}/position`, {
    method: "PUT",
    token: session.token,
    json: { positionSeconds: second },
  }).catch(() => undefined);
}

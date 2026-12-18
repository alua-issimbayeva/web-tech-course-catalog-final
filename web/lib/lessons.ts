import "server-only";
import { cache } from "react";
import { ApiError, apiJson } from "@/lib/api";

/** A lesson as the public list shows it: no description, no file details. */
export type LessonSummary = {
  id: number;
  position: number;
  title: string;
  durationSeconds: number;
  isPreview: boolean;
};

/** The administrator's view of a lesson, drafts included. */
export type AdminLesson = LessonSummary & {
  description: string;
  hasVideo: boolean;
  videoType: "mp4" | "webm" | null;
  videoSize: number | null;
};

export type LessonDetail = LessonSummary & {
  courseId: string;
  description: string;
  hasVideo: boolean;
};

export type CourseProgress = {
  completedLessonIds: number[];
  completedLessons: number;
  totalLessons: number;
  percent: number;
  nextLessonId: number | null;
};

const path = (id: string) => encodeURIComponent(id);

/** Lessons in order. A guest or a student gets lessons with video only. */
export function getLessons(courseId: string, token?: string): Promise<LessonSummary[]> {
  return apiJson<LessonSummary[]>(`/courses/${path(courseId)}/lessons`, { token });
}

/** All lessons of a course with file details: the administrator's token only. */
export function getAdminLessons(courseId: string, token: string): Promise<AdminLesson[]> {
  return apiJson<AdminLesson[]>(`/courses/${path(courseId)}/lessons`, { token });
}

export type LessonAccess =
  | { state: "open"; lesson: LessonDetail }
  | { state: "enrollment-required" }
  | { state: "not-found" };

/**
 * One lesson for the signed-in user, or why it is closed to them. Cached for the
 * request: the page and its metadata ask for the same lesson.
 */
export const getLesson = cache(async (lessonId: string, token: string): Promise<LessonAccess> => {
  if (!/^\d+$/.test(lessonId)) return { state: "not-found" };
  try {
    return { state: "open", lesson: await apiJson<LessonDetail>(`/lessons/${lessonId}`, { token }) };
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return { state: "enrollment-required" };
    if (err instanceof ApiError && err.status === 404) return { state: "not-found" };
    throw err;
  }
});

/** The current user's progress in a course; zeros when not enrolled. */
export function getProgress(courseId: string, token: string): Promise<CourseProgress> {
  return apiJson<CourseProgress>(`/courses/${path(courseId)}/progress`, { token });
}

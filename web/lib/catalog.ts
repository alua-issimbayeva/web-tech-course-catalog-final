import "server-only";
import { ApiError, apiJson, apiFetch } from "@/lib/api";

export type Level = "beginner" | "intermediate" | "advanced";
export const LEVELS: Level[] = ["beginner", "intermediate", "advanced"];
export type Sort = "popular" | "title";

export type Course = {
  id: string;
  title: string;
  description: string;
  credits: number;
  isElective: boolean;
  likes: number;
  level: Level;
  enrolledCount: number;
  /** lessons with a video; drafts are not counted */
  lessonsCount: number;
  durationSeconds: number;
};

export type CatalogQuery = {
  level?: Level;
  sort: Sort;
  electiveOnly: boolean;
  page: number;
  pageSize: number;
};

/** The URL search params of /courses, checked against the allowlists. */
export function parseCatalogQuery(params: Record<string, string | string[] | undefined>): CatalogQuery {
  const one = (key: string) => (typeof params[key] === "string" ? params[key] : undefined);
  const level = LEVELS.find((l) => l === one("level"));
  const sort: Sort = one("sort") === "title" ? "title" : "popular";
  const page = Math.max(1, Math.floor(Number(one("page")) || 1));
  return { level, sort, electiveOnly: one("elective") === "1", page, pageSize: 12 };
}

export async function getCourses(query: CatalogQuery): Promise<{ courses: Course[]; total: number }> {
  const params = new URLSearchParams({
    sort: query.sort,
    page: String(query.page),
    page_size: String(query.pageSize),
  });
  if (query.level) params.set("level", query.level);
  if (query.electiveOnly) params.set("is_elective", "true");

  const res = await apiFetch(`/courses?${params}`);
  if (!res.ok) throw new ApiError(res.status, null);
  const total = Number(res.headers.get("X-Total-Count") ?? "0");
  return { courses: (await res.json()) as Course[], total };
}

/** One course, or null if it does not exist (the page then calls notFound()). */
export async function getCourse(id: string): Promise<Course | null> {
  try {
    return await apiJson<Course>(`/courses/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

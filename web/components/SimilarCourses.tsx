import Link from "next/link";
import { apiFetch } from "@/lib/api";
import type { Level } from "@/lib/catalog";

type Similar = { courseId: string; title: string; level: Level; score: number };

/**
 * Extra feature "Similar courses": the closest courses by their embeddings
 * (GET /courses/{id}/similar, open to everyone, no AI model is called). A failure
 * here is shown as text and never breaks the course page.
 */
export async function SimilarCourses({ courseId }: { courseId: string }) {
  let courses: Similar[] | null = null;
  try {
    const res = await apiFetch(`/courses/${encodeURIComponent(courseId)}/similar?limit=4`);
    if (res.ok) courses = (await res.json()) as Similar[];
  } catch {
    courses = null;
  }

  return (
    <section aria-labelledby="similar" className="flex flex-col gap-3">
      <h2 id="similar" className="text-xl font-semibold">
        Similar courses
      </h2>
      {courses === null ? (
        <p className="text-sm text-slate-600">Similar courses could not be loaded right now.</p>
      ) : courses.length === 0 ? (
        <p className="text-sm text-slate-600">
          No similar courses yet.{" "}
          <Link href="/courses" className="underline">
            Browse the catalog
          </Link>
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {courses.map((course) => (
            <li key={course.courseId} className="rounded-lg border p-3">
              <Link
                href={`/courses/${encodeURIComponent(course.courseId)}`}
                className="font-medium underline"
              >
                {course.title}
              </Link>
              <p className="text-sm capitalize text-slate-600">{course.level}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

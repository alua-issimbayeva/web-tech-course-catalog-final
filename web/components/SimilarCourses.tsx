import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CourseIcon } from "@/components/CourseIcon";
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
    <section aria-labelledby="similar" className="flex flex-col gap-4">
      <h2 id="similar" className="section-title">
        Similar courses
      </h2>
      {courses === null ? (
        <p className="text-sm text-muted-foreground">Similar courses could not be loaded right now.</p>
      ) : courses.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No similar courses yet.{" "}
          <Link href="/courses" className="link">
            Browse the catalog
          </Link>
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {courses.map((course) => (
            <li
              key={course.courseId}
              className="group relative flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-[0_18px_36px_-22px_oklch(0.53_0.2_266/0.5)]"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                <CourseIcon title={course.title} id={course.courseId} className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <Link
                  href={`/courses/${encodeURIComponent(course.courseId)}`}
                  // the whole card is the click target
                  className="leading-snug font-medium text-primary after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-primary"
                >
                  {course.title}
                </Link>
                <span className="text-sm text-muted-foreground capitalize">{course.level}</span>
              </span>
              <ArrowUpRight
                aria-hidden
                className="size-5 shrink-0 text-primary/40 transition group-hover:text-primary"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

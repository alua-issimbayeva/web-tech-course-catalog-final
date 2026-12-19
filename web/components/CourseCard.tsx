import Link from "next/link";
import { Clock, Heart, Users } from "lucide-react";
import { CourseIcon } from "@/components/CourseIcon";
import type { Course } from "@/lib/catalog";
import { duration, plural } from "@/lib/format";

export default function CourseCard({ course }: { course: Course }) {
  return (
    <Link
      href={`/courses/${course.id}`}
      className="group block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex h-full flex-col gap-5 rounded-2xl border border-border bg-card p-5 transition duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/70 group-hover:shadow-[0_22px_44px_-24px_oklch(0.53_0.2_266/0.55)]">
        <div className="flex flex-col gap-4">
          <div className="text-[1.35rem] leading-[1.12] tracking-[-0.025em] text-balance text-primary">
            {course.title}
          </div>
          <CourseIcon title={course.title} id={course.id} className="size-8 text-primary" />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <span className="chip capitalize">{course.level}</span>
          {course.isElective && <span className="chip bg-muted text-muted-foreground">elective</span>}
        </div>

        {/* user text is rendered as text, never as HTML (SEC-05) */}
        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{course.description}</p>

        <div className="mt-auto flex flex-col gap-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock aria-hidden className="size-3.5" />
            {course.lessonsCount > 0
              ? `${plural(course.lessonsCount, "lesson")} · ${duration(course.durationSeconds)}`
              : "No lessons yet"}
          </p>
          <dl className="flex items-end justify-between gap-3 border-t border-dashed border-border pt-3">
            <div className="flex items-baseline gap-1.5">
              <dt className="order-2 text-xs text-muted-foreground">credits</dt>
              <dd className="order-1 text-3xl leading-none tracking-[-0.04em] text-primary tabular-nums">
                {course.credits}
              </dd>
            </div>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <div className="flex items-center gap-1">
                <dt>
                  <Users aria-hidden className="size-4" />
                  <span className="sr-only">Enrolled</span>
                </dt>
                <dd className="tabular-nums">{course.enrolledCount}</dd>
              </div>
              <div className="flex items-center gap-1">
                <dt>
                  <Heart aria-hidden className="size-4" />
                  <span className="sr-only">Likes</span>
                </dt>
                <dd className="tabular-nums">{course.likes}</dd>
              </div>
            </div>
          </dl>
        </div>
      </div>
    </Link>
  );
}

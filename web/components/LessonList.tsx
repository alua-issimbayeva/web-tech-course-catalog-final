import Link from "next/link";
import { CircleCheck, Lock, CirclePlay } from "lucide-react";
import { clock } from "@/lib/format";
import type { LessonSummary } from "@/lib/lessons";

type Props = {
  courseId: string;
  lessons: LessonSummary[];
  /** enrolled students and the administrator open every lesson */
  fullAccess: boolean;
  signedIn: boolean;
  completed: number[];
  current?: number;
};

/**
 * VID-07: lessons in order with their length, a lock on closed ones and a mark on
 * completed ones. A guest's preview link leads through sign-in to the lesson.
 */
export function LessonList({ courseId, lessons, fullAccess, signedIn, completed, current }: Props) {
  if (lessons.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-input bg-card/60 p-6 text-center text-muted-foreground">
        This course has no lessons yet. Check back later.
      </p>
    );
  }
  const done = new Set(completed);
  return (
    <ol className="surface flex flex-col divide-y divide-border overflow-hidden">
      {lessons.map((lesson) => {
        const open = fullAccess || lesson.isPreview;
        const isDone = done.has(lesson.id);
        const icon = isDone ? (
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <CircleCheck aria-hidden className="size-5" />
          </span>
        ) : open ? (
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-primary">
            <CirclePlay aria-hidden className="size-5" />
          </span>
        ) : (
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground/70">
            <Lock aria-hidden className="size-4" />
          </span>
        );
        const title = (
          <>
            <span className="mr-1 text-muted-foreground tabular-nums">{lesson.position}.</span> {lesson.title}
          </>
        );
        const status = [
          lesson.isPreview && !fullAccess && "preview",
          isDone && "completed",
          !open && "enroll to watch",
        ]
          .filter(Boolean)
          .join(", ");
        return (
          <li
            key={lesson.id}
            aria-current={lesson.id === current ? "page" : undefined}
            className="relative flex items-center gap-4 px-4 py-3.5 transition-colors sm:px-5 has-[a:hover]:bg-accent/60 aria-[current=page]:bg-secondary/80 aria-[current=page]:shadow-[inset_3px_0_0_var(--primary)]"
          >
            {icon}
            <span className="flex flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              {open ? (
                <Link
                  href={`/courses/${encodeURIComponent(courseId)}/lessons/${lesson.id}`}
                  // the whole row is the click target
                  className="font-medium text-foreground transition-colors after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:rounded-sm focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
                >
                  {title}
                </Link>
              ) : (
                <span className="text-muted-foreground">{title}</span>
              )}
              {status && (
                <span className={isDone ? "chip bg-emerald-50 text-emerald-800" : "chip"}>
                  {status}
                  {lesson.isPreview && !signedIn && ", sign in to watch"}
                </span>
              )}
            </span>
            <span className="text-sm text-muted-foreground tabular-nums">
              {clock(lesson.durationSeconds)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

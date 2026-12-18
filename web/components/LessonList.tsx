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
    return <p className="text-slate-600">This course has no lessons yet. Check back later.</p>;
  }
  const done = new Set(completed);
  return (
    <ol className="flex flex-col divide-y rounded-lg border">
      {lessons.map((lesson) => {
        const open = fullAccess || lesson.isPreview;
        const isDone = done.has(lesson.id);
        const icon = isDone ? (
          <CircleCheck aria-hidden className="text-green-600" />
        ) : open ? (
          <CirclePlay aria-hidden className="text-blue-600" />
        ) : (
          <Lock aria-hidden className="text-slate-400" />
        );
        const title = (
          <>
            <span className="text-slate-500">{lesson.position}.</span> {lesson.title}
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
            className="flex items-center gap-3 px-4 py-3 aria-[current=page]:bg-blue-50"
          >
            {icon}
            <span className="flex-1">
              {open ? (
                <Link
                  href={`/courses/${encodeURIComponent(courseId)}/lessons/${lesson.id}`}
                  className="underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  {title}
                </Link>
              ) : (
                title
              )}
              {status && (
                <span className="ml-2 text-xs text-slate-600">
                  ({status}
                  {lesson.isPreview && !signedIn && ", sign in to watch"})
                </span>
              )}
            </span>
            <span className="text-sm tabular-nums text-slate-600">
              {clock(lesson.durationSeconds)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

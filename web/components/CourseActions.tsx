"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CircleCheck, Heart, Users } from "lucide-react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Button } from "@/components/ui/button";
import { useCourseEvents, type LiveStatus } from "@/components/useCourseEvents";
import { cancelEnrollment, enrollInCourse, likeCourse } from "@/app/courses/[id]/actions";

type Props = {
  courseId: string;
  initialLikes: number;
  initialEnrolledCount: number;
  enrollmentId: number | null;
  canEnroll: boolean;
  /** live counters over WebSocket: only with a session (RT-02) */
  live: boolean;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

const STATUS_TEXT: Record<LiveStatus, string> = {
  off: "",
  connecting: "connecting…",
  online: "online",
  reconnecting: "reconnecting…",
};

/** Like, enroll and cancel without reloading; counters update live (FR-02, FR-06, RT-04). */
export function CourseActions({
  courseId,
  initialLikes,
  initialEnrolledCount,
  enrollmentId: initialEnrollmentId,
  canEnroll,
  live,
}: Props) {
  const router = useRouter();
  const [likes, setLikes] = useState(initialLikes);
  const [enrolledCount, setEnrolledCount] = useState(initialEnrolledCount);
  const [enrollmentId, setEnrollmentId] = useState(initialEnrollmentId);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [liking, startLike] = useTransition();
  const [enrolling, startEnroll] = useTransition();

  const status = useCourseEvents(courseId, live, {
    onEvent(event) {
      if (event.type === "course.liked") setLikes(event.likes);
      else if (event.type === "enrollment.created" || event.type === "enrollment.deleted") {
        setEnrolledCount(event.enrolled);
      } else if (event.type === "course.updated") router.refresh();
      else if (event.type === "course.deleted") setDeleted(true);
    },
    // events sent while the connection was down are lost: read the numbers again,
    // straight from the API, which the browser may call for public reads
    async onRecovered() {
      try {
        const res = await fetch(`${API_URL}/courses/${encodeURIComponent(courseId)}`);
        if (res.status === 404) return setDeleted(true);
        if (!res.ok) return;
        const course = (await res.json()) as { likes: number; enrolledCount: number };
        setLikes(course.likes);
        setEnrolledCount(course.enrolledCount);
      } catch {
        // the next event or reconnect will bring the numbers
      }
    },
  });

  if (deleted) {
    return (
      <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        This course has just been deleted. <Link href="/courses" className="font-medium underline underline-offset-4">Back to the catalog</Link>
      </p>
    );
  }

  function like() {
    setError(null);
    startLike(async () => {
      const result = await likeCourse(courseId);
      if (!result.ok) return setError(result.error);
      // the server's numbers, not likes + 1
      if (result.likes !== undefined) setLikes(result.likes);
      if (result.enrolledCount !== undefined) setEnrolledCount(result.enrolledCount);
    });
  }

  function enroll() {
    setError(null);
    startEnroll(async () => {
      const result = await enrollInCourse(courseId);
      if (!result.ok) return setError(result.error);
      if (result.enrollmentId !== undefined) setEnrollmentId(result.enrollmentId);
      if (result.enrolledCount !== undefined) setEnrolledCount(result.enrolledCount);
      // the lesson list and progress are rendered on the server: unlock them
      router.refresh();
    });
  }

  function cancel() {
    if (enrollmentId === null) return;
    setError(null);
    startEnroll(async () => {
      const result = await cancelEnrollment(courseId, enrollmentId);
      if (!result.ok) return setError(result.error);
      setEnrollmentId(null);
      if (result.enrolledCount !== undefined) setEnrolledCount(result.enrolledCount);
      router.refresh();
    });
  }

  return (
    <div className="surface flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <dl className="flex flex-wrap gap-3" aria-live="polite">
          <div className="min-w-36 rounded-xl bg-secondary/70 px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Heart aria-hidden className="size-3.5" />
              Likes
            </dt>
            <dd className="mt-1 text-3xl leading-none tracking-[-0.04em] text-primary tabular-nums">
              {likes}
            </dd>
          </div>
          <div className="min-w-36 rounded-xl bg-secondary/70 px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Users aria-hidden className="size-3.5" />
              Enrolled students
            </dt>
            <dd className="mt-1 text-3xl leading-none tracking-[-0.04em] text-primary tabular-nums">
              {enrolledCount}
            </dd>
          </div>
        </dl>
        {status !== "off" && (
          <p
            role="status"
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
              status === "online"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${
                status === "online" ? "animate-pulse bg-emerald-500" : "bg-amber-500"
              }`}
            />
            Live updates: {STATUS_TEXT[status]}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="lg" onClick={like} disabled={liking}>
          <Heart aria-hidden />
          {liking ? "Liking…" : "Like"}
        </Button>
        {enrollmentId === null ? (
          canEnroll && (
            <Button size="lg" onClick={enroll} disabled={enrolling}>
              {enrolling ? "Enrolling…" : "Enroll"}
            </Button>
          )
        ) : (
          <>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800">
              <CircleCheck aria-hidden className="size-4" />
              You are enrolled
            </p>
            <ConfirmButton
              label="Cancel enrollment"
              question="Cancel your enrollment? Your progress is kept."
              confirmLabel="Yes, cancel"
              pending={enrolling}
              pendingLabel="Cancelling…"
              onConfirm={cancel}
            />
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

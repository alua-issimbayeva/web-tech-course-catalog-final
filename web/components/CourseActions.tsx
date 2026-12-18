"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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
  online: "● online",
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
      <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-900">
        This course has just been deleted. <Link href="/courses" className="underline">Back to the catalog</Link>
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
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-6">
        <dl className="flex gap-6" aria-live="polite">
          <div>
            <dt className="text-sm text-slate-600">Likes</dt>
            <dd className="text-xl font-semibold">{likes}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-600">Enrolled students</dt>
            <dd className="text-xl font-semibold">{enrolledCount}</dd>
          </div>
        </dl>
        {status !== "off" && (
          <p
            role="status"
            className={`text-xs ${status === "online" ? "text-green-700" : "text-amber-700"}`}
          >
            Live updates: {STATUS_TEXT[status]}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={like} disabled={liking}>
          {liking ? "Liking…" : "❤ Like"}
        </Button>
        {enrollmentId === null ? (
          canEnroll && (
            <Button onClick={enroll} disabled={enrolling}>
              {enrolling ? "Enrolling…" : "Enroll"}
            </Button>
          )
        ) : (
          <>
            <p className="text-sm font-medium text-green-700">You are enrolled</p>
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

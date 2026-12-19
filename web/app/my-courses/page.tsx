import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CancelEnrollment } from "@/components/CancelEnrollment";
import { Loading } from "@/components/Loading";
import { ProgressBar } from "@/components/ProgressBar";
import { verifySession } from "@/lib/dal";
import { clock } from "@/lib/format";
import { gql } from "@/lib/graphql";
import { lessonHref } from "@/lib/lessons";

export const metadata: Metadata = { title: "My courses" };

// One GraphQL query for everything on the page (FR-05). There is no student id
// in it: "me" is the owner of the token, so other people's enrollments cannot
// be asked for.
const MY_COURSES = `
  query MyCourses {
    me {
      student {
        name
        enrollments {
          id
          enrolledAt
          course { id title level credits lessonsCount }
          progress { completedLessons totalLessons percent nextLessonId resumeLessonId resumeSeconds }
        }
      }
    }
  }
`;

type MyCourses = {
  me: {
    student: {
      name: string;
      enrollments: {
        id: string;
        enrolledAt: string;
        course: { id: string; title: string; level: string; credits: number; lessonsCount: number };
        progress: {
          completedLessons: number;
          totalLessons: number;
          percent: number;
          nextLessonId: string | null;
          resumeLessonId: string | null;
          resumeSeconds: number;
        };
      }[];
    } | null;
  };
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export default async function MyCoursesPage() {
  // before any streaming: a missing or expired session is a real 307 redirect
  const { token } = await verifySession("/my-courses");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">My courses</h1>
      <Suspense fallback={<Loading label="Loading your courses…" />}>
        <MyCoursesList token={token} />
      </Suspense>
    </div>
  );
}

async function MyCoursesList({ token }: { token: string }) {
  const { me } = await gql<MyCourses>(MY_COURSES, undefined, token);
  const enrollments = me.student?.enrollments ?? [];

  return (
    <>
      {!me.student ? (
        <p>This account has no student profile, so it has no enrollments.</p>
      ) : enrollments.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center">
          <p>You are not enrolled in any course yet.</p>
          <Link href="/courses" className="underline">
            Browse the catalog
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {enrollments.map(({ id, enrolledAt, course, progress }) => {
            const courseHref = `/courses/${encodeURIComponent(course.id)}`;
            const next = progress.nextLessonId;
            // resume where you left off: the lesson watched last, at its second
            const resume = progress.resumeLessonId;
            return (
              <li key={id} className="flex flex-col gap-3 rounded-lg border p-4">
                <div>
                  <Link href={courseHref} className="text-lg font-semibold underline">
                    {course.title}
                  </Link>
                  <p className="text-sm capitalize text-slate-600">
                    {course.level} · {course.credits} credits · enrolled on{" "}
                    {dateFormat.format(new Date(enrolledAt))}
                  </p>
                </div>
                {progress.totalLessons > 0 ? (
                  <ProgressBar
                    percent={progress.percent}
                    completed={progress.completedLessons}
                    total={progress.totalLessons}
                  />
                ) : (
                  <p className="text-sm text-slate-600">No lessons yet.</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {resume && (
                    <Link
                      href={lessonHref(course.id, Number(resume), progress.resumeSeconds)}
                      className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/80 focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      {progress.resumeSeconds > 0
                        ? `Continue from ${clock(progress.resumeSeconds)}`
                        : progress.completedLessons === 0
                          ? "Start"
                          : "Continue"}
                    </Link>
                  )}
                  {!next && progress.totalLessons > 0 && (
                    <p className="text-sm font-medium text-green-700">All lessons completed</p>
                  )}
                  <CancelEnrollment
                    courseId={course.id}
                    enrollmentId={Number(id)}
                    title={course.title}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, CirclePlay, Inbox } from "lucide-react";
import { CancelEnrollment } from "@/components/CancelEnrollment";
import { Loading } from "@/components/Loading";
import { CourseIcon } from "@/components/CourseIcon";
import { ProgressBar } from "@/components/ProgressBar";
import { buttonVariants } from "@/components/ui/button";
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
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <p className="eyebrow">Your learning</p>
        <h1 className="text-5xl leading-none font-normal tracking-[-0.05em] text-primary sm:text-7xl">
          My courses
        </h1>
      </header>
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
        <p className="surface p-6 text-muted-foreground">
          This account has no student profile, so it has no enrollments.
        </p>
      ) : enrollments.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-input bg-card/60 px-6 py-14 text-center">
          <Inbox aria-hidden className="size-10 text-primary/60" strokeWidth={1.5} />
          <p>You are not enrolled in any course yet.</p>
          <Link href="/courses" className={buttonVariants({ size: "lg" })}>
            Browse the catalog
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {enrollments.map(({ id, enrolledAt, course, progress }) => {
            const courseHref = `/courses/${encodeURIComponent(course.id)}`;
            const next = progress.nextLessonId;
            // resume where you left off: the lesson watched last, at its second
            const resume = progress.resumeLessonId;
            return (
              <li key={id} className="surface flex flex-col gap-5 p-5 sm:p-6">
                <div className="flex items-start gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-secondary text-primary">
                    <CourseIcon title={course.title} id={course.id} className="size-6" />
                  </span>
                  <div className="flex flex-col gap-1">
                    <Link
                      href={courseHref}
                      className="text-xl leading-tight tracking-[-0.025em] text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      {course.title}
                    </Link>
                    <p className="text-sm text-muted-foreground capitalize">
                      {course.level} · {course.credits} credits · enrolled on{" "}
                      {dateFormat.format(new Date(enrolledAt))}
                    </p>
                  </div>
                </div>
                {progress.totalLessons > 0 ? (
                  <ProgressBar
                    percent={progress.percent}
                    completed={progress.completedLessons}
                    total={progress.totalLessons}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">No lessons yet.</p>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-4">
                  {resume && (
                    <Link
                      href={lessonHref(course.id, Number(resume), progress.resumeSeconds)}
                      className={buttonVariants()}
                    >
                      <CirclePlay aria-hidden />
                      {progress.resumeSeconds > 0
                        ? `Continue from ${clock(progress.resumeSeconds)}`
                        : progress.completedLessons === 0
                          ? "Start"
                          : "Continue"}
                    </Link>
                  )}
                  {!next && progress.totalLessons > 0 && (
                    <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800">
                      <CircleCheck aria-hidden className="size-4" />
                      All lessons completed
                    </p>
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

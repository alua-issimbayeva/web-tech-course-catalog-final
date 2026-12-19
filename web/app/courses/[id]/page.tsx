import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CourseActions } from "@/components/CourseActions";
import { LessonList } from "@/components/LessonList";
import { Loading } from "@/components/Loading";
import { ProgressBar } from "@/components/ProgressBar";
import { getCourse, type Course } from "@/lib/catalog";
import { sessionToken } from "@/lib/dal";
import { myEnrollmentId } from "@/lib/enrollments";
import { clock, duration, plural } from "@/lib/format";
import { getLessons, getProgress, lessonHref, type CourseProgress } from "@/lib/lessons";
import { SimilarCourses } from "@/components/SimilarCourses";

export async function generateMetadata({ params }: PageProps<"/courses/[id]">): Promise<Metadata> {
  const course = await getCourse((await params).id);
  return { title: course?.title ?? "Course not found" };
}

export default async function CoursePage({ params }: PageProps<"/courses/[id]">) {
  const { id } = await params;
  const course = await getCourse(id);
  // before any streaming, so the status is a real 404
  if (!course) notFound();

  return (
    <article className="flex max-w-3xl flex-col gap-4">
      <Link href="/courses" className="text-sm underline">
        ← All courses
      </Link>
      <h1 className="text-3xl font-bold">{course.title}</h1>
      <p className="text-sm capitalize text-slate-600">
        {course.level} · {course.credits} credits{course.isElective && " · elective"}
        {course.lessonsCount > 0 &&
          ` · ${plural(course.lessonsCount, "lesson")}, ${duration(course.durationSeconds)}`}
      </p>
      {/* rendered as text: <script> in a description shows up as characters (SEC-05) */}
      <p className="whitespace-pre-line">{course.description}</p>
      <Suspense fallback={<Loading />}>
        <PersonalSection course={course} />
      </Suspense>
      <Suspense fallback={<Loading label="Looking for similar courses…" />}>
        <SimilarCourses courseId={course.id} />
      </Suspense>
    </article>
  );
}

async function PersonalSection({ course }: { course: Course }) {
  const session = await sessionToken();
  const [enrollmentId, lessons] = await Promise.all([
    myEnrollmentId(course.id),
    getLessons(course.id),
  ]);
  const enrolled = enrollmentId !== null;
  const isAdmin = session?.user.role === "admin";
  const progress = enrolled && session ? await getProgress(course.id, session.token) : null;
  // a guest sees the button too: pressing it leads to /login?next=...
  const canEnroll = !session || session.user.studentId !== null;

  return (
    <>
      <CourseActions
        courseId={course.id}
        initialLikes={course.likes}
        initialEnrolledCount={course.enrolledCount}
        enrollmentId={enrollmentId}
        canEnroll={canEnroll}
        live={session !== null}
      />
      {progress && lessons.length > 0 && (
        <ContinueBlock courseId={course.id} progress={progress} firstLessonId={lessons[0].id} />
      )}
      <section aria-labelledby="lessons" className="flex flex-col gap-3">
        <h2 id="lessons" className="text-xl font-semibold">
          Lessons
        </h2>
        <LessonList
          courseId={course.id}
          lessons={lessons}
          fullAccess={enrolled || isAdmin}
          signedIn={session !== null}
          completed={progress?.completedLessonIds ?? []}
        />
      </section>
    </>
  );
}

function ContinueBlock({
  courseId,
  progress,
  firstLessonId,
}: {
  courseId: string;
  progress: CourseProgress;
  firstLessonId: number;
}) {
  // resume where you left off: the lesson watched last and its second
  const target = progress.resumeLessonId ?? firstLessonId;
  const seconds = progress.resumeLessonId ? progress.resumeSeconds : 0;
  const label =
    seconds > 0
      ? `Continue from ${clock(seconds)}`
      : progress.completedLessons === 0
        ? "Start"
        : progress.nextLessonId
          ? "Continue"
          : "Watch again";
  return (
    <section aria-label="Your progress" className="flex flex-col gap-3 rounded-lg border p-4">
      <ProgressBar
        percent={progress.percent}
        completed={progress.completedLessons}
        total={progress.totalLessons}
      />
      <Link
        href={lessonHref(courseId, target, seconds)}
        className="self-start rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {label}
      </Link>
    </section>
  );
}

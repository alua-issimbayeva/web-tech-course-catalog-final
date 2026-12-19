import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Award, CirclePlay, Clock } from "lucide-react";
import { CourseActions } from "@/components/CourseActions";
import { CourseIcon } from "@/components/CourseIcon";
import { LessonList } from "@/components/LessonList";
import { Loading } from "@/components/Loading";
import { ProgressBar } from "@/components/ProgressBar";
import { buttonVariants } from "@/components/ui/button";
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
    <article className="flex max-w-4xl flex-col gap-8">
      <Link href="/courses" className="link inline-flex items-center gap-1.5 self-start text-sm">
        <ArrowLeft aria-hidden className="size-4" /> All courses
      </Link>
      <header className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl border border-border bg-card text-primary">
            <CourseIcon title={course.title} id={course.id} className="size-6" />
          </span>
          <span className="chip capitalize">{course.level}</span>
          {course.isElective && <span className="chip bg-muted text-muted-foreground">elective</span>}
        </div>
        <h1 className="text-4xl leading-[1.02] font-normal tracking-[-0.05em] text-balance text-primary sm:text-6xl">
          {course.title}
        </h1>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <Award aria-hidden className="size-4 text-primary" />
            {course.credits} credits
          </li>
          {course.lessonsCount > 0 && (
            <>
              <li className="flex items-center gap-1.5">
                <CirclePlay aria-hidden className="size-4 text-primary" />
                {plural(course.lessonsCount, "lesson")}
              </li>
              <li className="flex items-center gap-1.5">
                <Clock aria-hidden className="size-4 text-primary" />
                {duration(course.durationSeconds)}
              </li>
            </>
          )}
        </ul>
      </header>
      {/* rendered as text: <script> in a description shows up as characters (SEC-05) */}
      <p className="surface p-6 leading-7 whitespace-pre-line sm:p-7">{course.description}</p>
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
      <section aria-labelledby="lessons" className="flex flex-col gap-4">
        <h2 id="lessons" className="section-title">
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
    <section
      aria-label="Your progress"
      className="surface flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-6"
    >
      <div className="flex-1">
        <ProgressBar
          percent={progress.percent}
          completed={progress.completedLessons}
          total={progress.totalLessons}
        />
      </div>
      <Link
        href={lessonHref(courseId, target, seconds)}
        className={buttonVariants({ size: "lg", className: "self-start sm:self-center" })}
      >
        <CirclePlay aria-hidden />
        {label}
      </Link>
    </section>
  );
}

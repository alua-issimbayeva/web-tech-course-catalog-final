import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CompletedToggle } from "@/components/CompletedToggle";
import { EnrollPrompt } from "@/components/EnrollPrompt";
import { LessonList } from "@/components/LessonList";
import { LessonPlayer } from "@/components/LessonPlayer";
import { Loading } from "@/components/Loading";
import { ProgressBar } from "@/components/ProgressBar";
import { getCourse, type Course } from "@/lib/catalog";
import { verifySession, type CurrentUser } from "@/lib/dal";
import { myEnrollmentId } from "@/lib/enrollments";
import { clock } from "@/lib/format";
import { getLesson, getLessons, getProgress, type LessonDetail } from "@/lib/lessons";

type Props = PageProps<"/courses/[id]/lessons/[lessonId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id, lessonId } = await params;
  const { token } = await verifySession(`/courses/${encodeURIComponent(id)}/lessons/${lessonId}`);
  const access = await getLesson(lessonId, token);
  return { title: access.state === "open" ? access.lesson.title : "Lesson" };
}

export default async function LessonPage({ params, searchParams }: Props) {
  const { id, lessonId } = await params;
  const { t } = await searchParams;
  // the real check (proxy.ts only redirects when there is no cookie at all)
  const { user, token } = await verifySession(
    `/courses/${encodeURIComponent(id)}/lessons/${lessonId}`,
  );
  // everything that decides the status comes before streaming: a real 404
  const course = await getCourse(id);
  if (!course) notFound();
  const access = await getLesson(lessonId, token);
  if (access.state === "not-found") notFound();
  if (access.state === "enrollment-required") {
    return <EnrollmentRequired course={course} user={user} />;
  }
  const { lesson } = access;
  if (lesson.courseId !== course.id) notFound();

  return (
    <article className="flex max-w-4xl flex-col gap-4">
      <Link href={`/courses/${encodeURIComponent(course.id)}`} className="text-sm underline">
        ← {course.title}
      </Link>
      <h1 className="text-2xl font-bold">
        {lesson.position}. {lesson.title}
      </h1>
      <p className="text-sm text-slate-600">
        {clock(lesson.durationSeconds)}
        {lesson.isPreview && " · free preview"}
      </p>
      {lesson.hasVideo ? (
        <LessonPlayer
          // a new lesson gets a new player, with its own place
          key={lesson.id}
          lessonId={lesson.id}
          title={lesson.title}
          startAt={startSecond(t, lesson)}
          track={lesson.tracksPosition}
        />
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-center text-slate-600">
          This lesson is a draft: it has no video yet.
        </p>
      )}
      {/* user text is rendered as text, never as HTML (SEC-05) */}
      {lesson.description && <p className="whitespace-pre-line">{lesson.description}</p>}
      <Suspense fallback={<Loading />}>
        <LessonNavigation course={course} lesson={lesson} user={user} token={token} />
      </Suspense>
    </article>
  );
}

async function LessonNavigation({
  course,
  lesson,
  user,
  token,
}: {
  course: Course;
  lesson: LessonDetail;
  user: CurrentUser;
  token: string;
}) {
  const [lessons, enrollmentId] = await Promise.all([
    // the administrator's token lists drafts too, so a draft has neighbours
    getLessons(course.id, token),
    myEnrollmentId(course.id),
  ]);
  const enrolled = enrollmentId !== null;
  const progress = enrolled ? await getProgress(course.id, token) : null;
  const index = lessons.findIndex((item) => item.id === lesson.id);
  const previous = index > 0 ? lessons[index - 1] : null;
  const next = index >= 0 && index < lessons.length - 1 ? lessons[index + 1] : null;
  const href = (target: number) => `/courses/${encodeURIComponent(course.id)}/lessons/${target}`;

  return (
    <>
      {enrolled && progress ? (
        <CompletedToggle
          // a new lesson starts from its own state, not the previous lesson's
          key={lesson.id}
          courseId={course.id}
          lessonId={lesson.id}
          initial={progress.completedLessonIds.includes(lesson.id)}
        />
      ) : (
        user.role !== "admin" && (
          <div className="flex flex-col gap-2 rounded-lg border p-4">
            <p>This is a free preview. Enroll to watch every lesson and track your progress.</p>
            <EnrollPrompt courseId={course.id} />
          </div>
        )
      )}
      <nav aria-label="Lessons" className="flex flex-wrap justify-between gap-2">
        {previous ? (
          <Link href={href(previous.id)} className="underline" rel="prev">
            ← {previous.title}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link href={href(next.id)} className="underline" rel="next">
            {next.title} →
          </Link>
        )}
      </nav>
      <section aria-labelledby="all-lessons" className="flex flex-col gap-3">
        <h2 id="all-lessons" className="text-lg font-semibold">
          All lessons
        </h2>
        {progress && (
          <ProgressBar
            percent={progress.percent}
            completed={progress.completedLessons}
            total={progress.totalLessons}
          />
        )}
        <LessonList
          courseId={course.id}
          lessons={lessons}
          fullAccess={enrolled || user.role === "admin"}
          signedIn
          completed={progress?.completedLessonIds ?? []}
          current={lesson.id}
        />
      </section>
    </>
  );
}

/**
 * Resume where you left off: ?t= from a "Continue" link wins, else the place the
 * student saved; anything that is not a second inside the lesson means the start.
 */
function startSecond(t: string | string[] | undefined, lesson: LessonDetail): number {
  const asked = typeof t === "string" && /^\d{1,5}$/.test(t) ? Number(t) : null;
  const second = asked ?? lesson.positionSeconds ?? 0;
  return second > 0 && second < lesson.durationSeconds ? second : 0;
}

/** UI table 5.4: a closed lesson offers to enroll instead of showing an error. */
function EnrollmentRequired({ course, user }: { course: Course; user: CurrentUser }) {
  return (
    <section className="flex max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold">Enrollment required</h1>
      <p>
        This lesson belongs to <strong>{course.title}</strong>. Enroll in the course to watch it
        and track your progress.
      </p>
      {user.studentId !== null ? (
        <EnrollPrompt courseId={course.id} />
      ) : (
        <p className="text-slate-600">This account has no student profile, so it cannot enroll.</p>
      )}
      <Link href={`/courses/${encodeURIComponent(course.id)}`} className="underline">
        Back to the course
      </Link>
    </section>
  );
}

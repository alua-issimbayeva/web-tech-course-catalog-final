import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ArrowRight, Clock, Lock } from "lucide-react";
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

const lessonNavClass =
  "flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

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
    <article className="flex max-w-5xl flex-col gap-6">
      <Link
        href={`/courses/${encodeURIComponent(course.id)}`}
        className="link inline-flex items-center gap-1.5 self-start text-sm"
      >
        <ArrowLeft aria-hidden className="size-4" /> {course.title}
      </Link>
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl leading-[1.05] font-normal tracking-[-0.045em] text-balance text-primary sm:text-5xl">
          {lesson.position}. {lesson.title}
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Clock aria-hidden className="size-4 text-primary" />
          {clock(lesson.durationSeconds)}
          {lesson.isPreview && <span className="chip">free preview</span>}
        </p>
      </header>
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
        <p className="grid aspect-video place-items-center rounded-2xl border border-dashed border-input bg-card/60 p-6 text-center text-muted-foreground">
          This lesson is a draft: it has no video yet.
        </p>
      )}
      {/* user text is rendered as text, never as HTML (SEC-05) */}
      {lesson.description && (
        <p className="surface p-6 leading-7 whitespace-pre-line">{lesson.description}</p>
      )}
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
          <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-secondary/60 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-secondary-foreground">
              This is a free preview. Enroll to watch every lesson and track your progress.
            </p>
            <EnrollPrompt courseId={course.id} />
          </div>
        )
      )}
      <nav aria-label="Lessons" className="grid gap-3 sm:grid-cols-2">
        {previous ? (
          <Link href={href(previous.id)} className={lessonNavClass} rel="prev">
            <span className="eyebrow flex items-center gap-1.5">
              <ArrowLeft aria-hidden className="size-3.5" /> Previous
            </span>
            <span className="font-medium text-primary">{previous.title}</span>
          </Link>
        ) : (
          <span className="hidden sm:block" />
        )}
        {next && (
          <Link href={href(next.id)} className={`${lessonNavClass} sm:items-end sm:text-right`} rel="next">
            <span className="eyebrow flex items-center gap-1.5">
              Next <ArrowRight aria-hidden className="size-3.5" />
            </span>
            <span className="font-medium text-primary">{next.title}</span>
          </Link>
        )}
      </nav>
      <section aria-labelledby="all-lessons" className="flex flex-col gap-4">
        <h2 id="all-lessons" className="section-title">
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
    <section className="surface mx-auto flex max-w-xl flex-col items-start gap-4 p-8">
      <span className="grid size-12 place-items-center rounded-2xl bg-secondary text-primary">
        <Lock aria-hidden className="size-6" strokeWidth={1.5} />
      </span>
      <h1 className="page-title text-3xl sm:text-4xl">Enrollment required</h1>
      <p className="text-muted-foreground">
        This lesson belongs to <strong>{course.title}</strong>. Enroll in the course to watch it
        and track your progress.
      </p>
      {user.studentId !== null ? (
        <EnrollPrompt courseId={course.id} />
      ) : (
        <p className="text-muted-foreground">This account has no student profile, so it cannot enroll.</p>
      )}
      <Link href={`/courses/${encodeURIComponent(course.id)}`} className="link text-sm">
        Back to the course
      </Link>
    </section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@/components/Forbidden";
import { getCourse } from "@/lib/catalog";
import { verifyAdmin } from "@/lib/dal";
import { clock, fileSize } from "@/lib/format";
import { getAdminLessons } from "@/lib/lessons";
import { maxVideoMb } from "@/lib/route-guard";
import { DeleteLesson } from "./DeleteLesson";
import { LessonForm } from "./LessonForm";
import { VideoUpload } from "./VideoUpload";

type Props = PageProps<"/admin/courses/[id]/lessons">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const course = await getCourse((await params).id);
  return { title: course ? `Lessons: ${course.title}` : "Course not found" };
}

export default async function AdminLessonsPage({ params, searchParams }: Props) {
  const { id } = await params;
  const here = `/admin/courses/${encodeURIComponent(id)}/lessons`;
  const session = await verifyAdmin(here);
  if (!session) return <Forbidden />;
  const course = await getCourse(id);
  if (!course) notFound();

  const lessons = await getAdminLessons(course.id, session.token);
  const edit = (await searchParams).edit;
  const editing = typeof edit === "string" ? lessons.find((l) => String(l.id) === edit) : undefined;
  if (edit !== undefined && !editing) notFound();
  const maxMb = maxVideoMb();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/courses" className="text-sm underline">
          ← All courses
        </Link>
        <h1 className="text-2xl font-bold">Lessons: {course.title}</h1>
        <p className="text-sm text-slate-600">
          Videos: MP4 or WebM, at most {maxMb} MB. A lesson without a video is a draft that only
          the administrator sees.
        </p>
      </div>

      <LessonForm
        key={editing?.id ?? "new"}
        courseId={course.id}
        maxMb={maxMb}
        lesson={
          editing && {
            id: editing.id,
            title: editing.title,
            description: editing.description,
            durationSeconds: editing.durationSeconds,
            position: editing.position,
            isPreview: editing.isPreview,
          }
        }
      />

      {lessons.length === 0 ? (
        <p className="text-slate-600">No lessons yet: add the first one with the form above.</p>
      ) : (
        <div className="relative overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Lessons of {course.title}</caption>
            <thead className="bg-slate-50">
              <tr>
                <th scope="col" className="px-3 py-2">#</th>
                <th scope="col" className="px-3 py-2">Title</th>
                <th scope="col" className="px-3 py-2">Duration</th>
                <th scope="col" className="px-3 py-2">Video</th>
                <th scope="col" className="px-3 py-2">Preview</th>
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {lessons.map((lesson) => (
                <tr key={lesson.id} className="align-top">
                  <td className="px-3 py-2 tabular-nums">{lesson.position}</td>
                  <td className="px-3 py-2">
                    {lesson.hasVideo ? (
                      <Link
                        href={`/courses/${encodeURIComponent(course.id)}/lessons/${lesson.id}`}
                        className="underline"
                      >
                        {lesson.title}
                      </Link>
                    ) : (
                      lesson.title
                    )}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{clock(lesson.durationSeconds)}</td>
                  <td className="px-3 py-2">
                    {lesson.hasVideo && lesson.videoSize !== null ? (
                      `${lesson.videoType?.toUpperCase()}, ${fileSize(lesson.videoSize)}`
                    ) : (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                        no video
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">{lesson.isPreview ? "yes" : "no"}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-start gap-2">
                      <Link
                        href={`${here}?edit=${lesson.id}`}
                        className="rounded-lg border px-2.5 py-1.5 hover:bg-slate-50"
                      >
                        Edit
                      </Link>
                      <VideoUpload lessonId={lesson.id} hasVideo={lesson.hasVideo} maxMb={maxMb} />
                      <DeleteLesson courseId={course.id} lessonId={lesson.id} title={lesson.title} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

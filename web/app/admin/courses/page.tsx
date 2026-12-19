import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Forbidden } from "@/components/Forbidden";
import { Loading } from "@/components/Loading";
import { getCourse, getCourses } from "@/lib/catalog";
import { verifyAdmin } from "@/lib/dal";
import { duration } from "@/lib/format";
import { CourseForm } from "./CourseForm";
import { DeleteCourse } from "./DeleteCourse";

export const metadata: Metadata = { title: "Manage courses" };

const PAGE_SIZE = 50;

export default async function AdminCoursesPage({ searchParams }: PageProps<"/admin/courses">) {
  // a guest goes to sign-in, a student sees "Insufficient permissions"
  if (!(await verifyAdmin("/admin/courses"))) return <Forbidden />;
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? params[key] : undefined);
  const page = Math.max(1, Math.floor(Number(one("page")) || 1));
  const editId = one("edit");
  const editing = editId ? await getCourse(editId) : null;
  if (editId && !editing) notFound();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Manage courses</h1>
      {one("saved") && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">
          The course “{one("saved")}” is saved.
        </p>
      )}
      <CourseForm
        key={editing?.id ?? "new"}
        course={
          editing
            ? {
                id: editing.id,
                title: editing.title,
                description: editing.description,
                credits: editing.credits,
                level: editing.level,
                isElective: editing.isElective,
              }
            : undefined
        }
      />
      <Suspense fallback={<Loading label="Loading courses…" />}>
        <CourseTable page={page} />
      </Suspense>
    </div>
  );
}

async function CourseTable({ page }: { page: number }) {
  const { courses, total } = await getCourses({
    sort: "title",
    electiveOnly: false,
    page,
    pageSize: PAGE_SIZE,
  });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (courses.length === 0) {
    return <p className="text-slate-600">No courses yet: create the first one with the form above.</p>;
  }

  return (
    <section aria-labelledby="course-table" className="flex flex-col gap-3">
      <h2 id="course-table" className="text-lg font-semibold">
        All courses ({total})
      </h2>
      <div className="relative overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className="px-3 py-2">Title</th>
              <th scope="col" className="px-3 py-2">Level</th>
              <th scope="col" className="px-3 py-2">Credits</th>
              <th scope="col" className="px-3 py-2">Lessons</th>
              <th scope="col" className="px-3 py-2">Enrolled</th>
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {courses.map((course) => (
              <tr key={course.id} className="align-top">
                <td className="px-3 py-2">
                  <Link href={`/courses/${encodeURIComponent(course.id)}`} className="font-medium underline">
                    {course.title}
                  </Link>
                  <div className="text-xs text-slate-600">
                    {course.id}
                    {course.isElective && " · elective"}
                  </div>
                </td>
                <td className="px-3 py-2 capitalize">{course.level}</td>
                <td className="px-3 py-2">{course.credits}</td>
                <td className="px-3 py-2">
                  {course.lessonsCount}
                  {course.lessonsCount > 0 && (
                    <span className="text-slate-600"> · {duration(course.durationSeconds)}</span>
                  )}
                </td>
                <td className="px-3 py-2">{course.enrolledCount}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap items-start gap-2">
                    <Link
                      href={`/admin/courses?edit=${encodeURIComponent(course.id)}`}
                      className="rounded-lg border px-2.5 py-1.5 hover:bg-slate-50"
                    >
                      Edit
                    </Link>
                    <Link
                      href={`/admin/courses/${encodeURIComponent(course.id)}/lessons`}
                      className="rounded-lg border px-2.5 py-1.5 hover:bg-slate-50"
                    >
                      Lessons
                    </Link>
                    <DeleteCourse courseId={course.id} title={course.title} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav aria-label="Pages" className="flex gap-3 text-sm">
          {page > 1 && <Link href={`/admin/courses?page=${page - 1}`} className="underline">← Previous</Link>}
          <span>
            Page {page} of {pages}
          </span>
          {page < pages && <Link href={`/admin/courses?page=${page + 1}`} className="underline">Next →</Link>}
        </nav>
      )}
    </section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Forbidden } from "@/components/Forbidden";
import { buttonVariants } from "@/components/ui/button";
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
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <p className="eyebrow">Administration</p>
        <h1 className="text-5xl leading-none font-normal tracking-[-0.05em] text-primary sm:text-6xl">
          Manage courses
        </h1>
      </header>
      {one("saved") && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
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
    return <p className="text-muted-foreground">No courses yet: create the first one with the form above.</p>;
  }

  return (
    <section aria-labelledby="course-table" className="flex flex-col gap-4">
      <h2 id="course-table" className="section-title">
        All courses ({total})
      </h2>
      <div className="surface relative overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/70 text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Title</th>
              <th scope="col" className="px-4 py-3 font-medium">Level</th>
              <th scope="col" className="px-4 py-3 font-medium">Credits</th>
              <th scope="col" className="px-4 py-3 font-medium">Lessons</th>
              <th scope="col" className="px-4 py-3 font-medium">Enrolled</th>
              <th scope="col" className="px-4 py-3 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {courses.map((course) => (
              <tr key={course.id} className="align-top transition-colors hover:bg-accent/40">
                <td className="px-4 py-3">
                  <Link href={`/courses/${encodeURIComponent(course.id)}`} className="link">
                    {course.title}
                  </Link>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {course.id}
                    {course.isElective && " · elective"}
                  </div>
                </td>
                <td className="px-4 py-3 capitalize">{course.level}</td>
                <td className="px-4 py-3">{course.credits}</td>
                <td className="px-4 py-3">
                  {course.lessonsCount}
                  {course.lessonsCount > 0 && (
                    <span className="text-muted-foreground"> · {duration(course.durationSeconds)}</span>
                  )}
                </td>
                <td className="px-4 py-3">{course.enrolledCount}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-start gap-2">
                    <Link
                      href={`/admin/courses?edit=${encodeURIComponent(course.id)}`}
                      className={buttonVariants({ variant: "outline" })}
                    >
                      Edit
                    </Link>
                    <Link
                      href={`/admin/courses/${encodeURIComponent(course.id)}/lessons`}
                      className={buttonVariants({ variant: "outline" })}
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
        <nav aria-label="Pages" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link href={`/admin/courses?page=${page - 1}`} className="link">← Previous</Link>}
          <span>
            Page {page} of {pages}
          </span>
          {page < pages && <Link href={`/admin/courses?page=${page + 1}`} className="link">Next →</Link>}
        </nav>
      )}
    </section>
  );
}

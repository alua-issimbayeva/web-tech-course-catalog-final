import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import CourseCard from "@/components/CourseCard";
import { CatalogFilters } from "@/components/CatalogFilters";
import { Loading } from "@/components/Loading";
import { getCourses, parseCatalogQuery, type CatalogQuery } from "@/lib/catalog";

export const metadata: Metadata = { title: "Courses" };

function pageHref(query: CatalogQuery, page: number): string {
  const params = new URLSearchParams();
  if (query.level) params.set("level", query.level);
  if (query.sort !== "popular") params.set("sort", query.sort);
  if (query.electiveOnly) params.set("elective", "1");
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `/courses?${search}` : "/courses";
}

// The page is a Server Component: the first page of the catalog is read on the
// server (FR-01). CatalogFilters is the Client Component that changes the URL.
export default async function CoursesPage({ searchParams }: PageProps<"/courses">) {
  const query = parseCatalogQuery(await searchParams);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Courses</h1>
      <CatalogFilters level={query.level} sort={query.sort} electiveOnly={query.electiveOnly} />
      {/* a new key per query: the fallback shows again while the next page loads */}
      <Suspense key={pageHref(query, query.page)} fallback={<Loading label="Loading courses…" />}>
        <CourseGrid query={query} />
      </Suspense>
    </div>
  );
}

async function CourseGrid({ query }: { query: CatalogQuery }) {
  const { courses, total } = await getCourses(query);
  const pages = Math.max(1, Math.ceil(total / query.pageSize));

  return (
    <>
      <p className="text-sm text-slate-600" aria-live="polite">
        {total} {total === 1 ? "course" : "courses"} found
      </p>

      {courses.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center">
          <p>No courses match these filters.</p>
          <Link href="/courses" className="underline">
            Show all courses
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <li key={course.id}>
              <CourseCard course={course} />
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-4">
          {query.page > 1 ? (
            <Link href={pageHref(query, query.page - 1)} className="underline">
              ← Previous
            </Link>
          ) : (
            <span className="text-slate-400">← Previous</span>
          )}
          <span>
            Page {query.page} of {pages}
          </span>
          {query.page < pages ? (
            <Link href={pageHref(query, query.page + 1)} className="underline">
              Next →
            </Link>
          ) : (
            <span className="text-slate-400">Next →</span>
          )}
        </nav>
      )}
    </>
  );
}

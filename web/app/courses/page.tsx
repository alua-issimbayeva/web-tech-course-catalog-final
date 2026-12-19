import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ArrowRight, SearchX } from "lucide-react";
import CourseCard from "@/components/CourseCard";
import { CatalogFilters } from "@/components/CatalogFilters";
import { Loading } from "@/components/Loading";
import { buttonVariants } from "@/components/ui/button";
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

const pagerClass = buttonVariants({ variant: "outline", className: "rounded-full px-4" });
const pagerOffClass =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-border px-4 text-sm text-muted-foreground/70";

// The page is a Server Component: the first page of the catalog is read on the
// server (FR-01). CatalogFilters is the Client Component that changes the URL.
export default async function CoursesPage({ searchParams }: PageProps<"/courses">) {
  const query = parseCatalogQuery(await searchParams);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <p className="eyebrow">Catalog</p>
        <h1 className="text-5xl leading-none font-normal tracking-[-0.05em] text-primary sm:text-7xl">
          Courses
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Video courses for every level. Filter, sort and pick what to learn next.
        </p>
      </header>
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
      <p className="-mt-2 text-sm text-muted-foreground" aria-live="polite">
        {total} {total === 1 ? "course" : "courses"} found
      </p>

      {courses.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-input bg-card/60 px-6 py-14 text-center">
          <SearchX aria-hidden className="size-10 text-primary/60" strokeWidth={1.5} />
          <p>No courses match these filters.</p>
          <Link href="/courses" className="link text-sm">
            Show all courses
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {courses.map((course) => (
            <li key={course.id}>
              <CourseCard course={course} />
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3 pt-2 text-sm">
          {query.page > 1 ? (
            <Link href={pageHref(query, query.page - 1)} className={pagerClass}>
              <ArrowLeft aria-hidden /> Previous
            </Link>
          ) : (
            <span className={pagerOffClass}>
              <ArrowLeft aria-hidden className="size-4" /> Previous
            </span>
          )}
          <span className="px-2 text-muted-foreground tabular-nums">
            Page {query.page} of {pages}
          </span>
          {query.page < pages ? (
            <Link href={pageHref(query, query.page + 1)} className={pagerClass}>
              Next <ArrowRight aria-hidden />
            </Link>
          ) : (
            <span className={pagerOffClass}>
              Next <ArrowRight aria-hidden className="size-4" />
            </span>
          )}
        </nav>
      )}
    </>
  );
}

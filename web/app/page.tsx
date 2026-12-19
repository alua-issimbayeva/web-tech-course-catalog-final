import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import CourseCard from "@/components/CourseCard";
import { Loading } from "@/components/Loading";
import { buttonVariants } from "@/components/ui/button";
import { getCourses, type Course } from "@/lib/catalog";

export default function Home() {
  return (
    <div className="flex flex-col gap-16 sm:gap-24">
      <section className="grid gap-10 pt-2 lg:grid-cols-[1.35fr_1fr] lg:items-end lg:gap-16">
        <div className="flex flex-col gap-6">
          <p className="eyebrow">Video courses · learn at your own pace</p>
          <h1 className="text-5xl leading-[0.95] font-normal tracking-[-0.055em] text-balance text-primary sm:text-7xl lg:text-[5.5rem]">
            Learn with video courses
          </h1>
        </div>
        <div className="flex flex-col gap-6 lg:pb-2">
          <p className="text-lg leading-relaxed text-muted-foreground">
            Browse the catalog, enroll in a course, watch its video lessons and keep track of
            your progress. Not sure where to start? Ask the assistant for a recommendation.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/courses" className={buttonVariants({ size: "lg" })}>
              Browse courses
              <ArrowUpRight aria-hidden />
            </Link>
            <Link href="/register" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Create an account
            </Link>
          </div>
        </div>
      </section>

      <Suspense fallback={<Loading label="Loading featured courses…" />}>
        <FeaturedCourses />
      </Suspense>
    </div>
  );
}

/** The most popular courses; left out quietly when the catalog cannot be read. */
async function FeaturedCourses() {
  let courses: Course[];
  let total: number;
  try {
    ({ courses, total } = await getCourses({
      sort: "popular",
      electiveOnly: false,
      page: 1,
      pageSize: 4,
    }));
  } catch {
    return null;
  }
  if (courses.length === 0) return null;

  return (
    <section aria-labelledby="featured" className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2
          id="featured"
          className="text-5xl leading-none font-normal tracking-[-0.05em] text-primary sm:text-6xl lg:text-7xl"
        >
          Featured courses
        </h2>
        <Link href="/courses" className="link inline-flex items-center gap-1.5 text-sm">
          All courses <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <li>
          <CatalogCard total={total} />
        </li>
        {courses.map((course) => (
          <li key={course.id}>
            <CourseCard course={course} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The big-number card at the start of the featured row. */
function CatalogCard({ total }: { total: number }) {
  return (
    <div className="flex h-full flex-col gap-5 rounded-2xl border-[1.5px] border-primary bg-card p-5 shadow-[0_22px_44px_-26px_oklch(0.53_0.2_266/0.6)]">
      <div className="flex items-start gap-2">
        <span className="text-7xl leading-[0.85] font-light tracking-[-0.06em] text-primary tabular-nums">
          {total}
        </span>
        <span className="pt-1 text-sm text-primary">{total === 1 ? "course" : "courses"}</span>
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Video lessons for every level, from beginner to advanced. Enroll and track your progress.
      </p>
      <Link
        href="/courses"
        className={buttonVariants({ variant: "secondary", className: "mt-auto self-start rounded-full px-4" })}
      >
        Browse all
        <ArrowRight aria-hidden />
      </Link>
    </div>
  );
}

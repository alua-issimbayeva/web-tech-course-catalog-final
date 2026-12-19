import type { Metadata } from "next";

export const metadata: Metadata = { title: "About" };

const STACK = ["Next.js", "FastAPI", "REST", "GraphQL", "PostgreSQL", "Docker Compose"];

export default function AboutPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-4">
        <p className="eyebrow">The project</p>
        <h1 className="text-5xl leading-none font-normal tracking-[-0.05em] text-balance text-primary sm:text-7xl">
          About this project
        </h1>
      </header>
      <div className="surface flex flex-col gap-5 p-6 text-[1.05rem] leading-8 sm:p-8">
        <p>
          The course catalog is the final project of the Advanced Web Technologies course. A
          course is a series of video lessons: students enroll, watch the lessons and mark them
          as completed, and the counters on a course page update live.
        </p>
        <p>
          The frontend is built with Next.js; the backend is FastAPI with REST and GraphQL on
          PostgreSQL. Everything runs in Docker Compose.
        </p>
        <ul aria-label="Technologies" className="flex flex-wrap gap-2 border-t border-dashed border-border pt-5">
          {STACK.map((name) => (
            <li key={name} className="chip px-3 py-1 text-sm">
              {name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

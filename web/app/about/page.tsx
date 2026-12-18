import type { Metadata } from "next";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <h1 className="text-2xl font-bold">About this project</h1>
      <p>
        The course catalog is the final project of the Advanced Web Technologies course. A
        course is a series of video lessons: students enroll, watch the lessons and mark them
        as completed, and the counters on a course page update live.
      </p>
      <p>
        The frontend is built with Next.js; the backend is FastAPI with REST and GraphQL on
        PostgreSQL. Everything runs in Docker Compose.
      </p>
    </div>
  );
}

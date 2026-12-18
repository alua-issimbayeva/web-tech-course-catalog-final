import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Course } from "@/lib/catalog";
import { duration, plural } from "@/lib/format";

export default function CourseCard({ course }: { course: Course }) {
  return (
    <Link
      href={`/courses/${course.id}`}
      className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <Card className="h-full transition hover:border-blue-300 hover:shadow-md">
        <CardHeader>
          <CardTitle className="text-lg">{course.title}</CardTitle>
          <p className="text-sm capitalize text-slate-600">
            {course.level}
            {course.isElective && " · elective"}
          </p>
          <p className="text-sm text-slate-600">
            {course.lessonsCount > 0
              ? `${plural(course.lessonsCount, "lesson")} · ${duration(course.durationSeconds)}`
              : "No lessons yet"}
          </p>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-3">
          {/* user text is rendered as text, never as HTML (SEC-05) */}
          <p className="line-clamp-3 text-muted-foreground">{course.description}</p>
          <dl className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <div className="flex gap-1">
              <dt>Credits:</dt>
              <dd>{course.credits}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Enrolled:</dt>
              <dd>{course.enrolledCount}</dd>
            </div>
            <div className="flex gap-1">
              <dt aria-label="Likes">❤</dt>
              <dd>{course.likes}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </Link>
  );
}

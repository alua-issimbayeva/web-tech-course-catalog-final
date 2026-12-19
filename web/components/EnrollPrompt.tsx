"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { enrollInCourse } from "@/app/courses/[id]/actions";
import { Button } from "@/components/ui/button";

/** The "Enrollment required" offer on a closed lesson: enroll, then the lesson opens. */
export function EnrollPrompt({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function enroll() {
    setError(null);
    start(async () => {
      const result = await enrollInCourse(courseId);
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Button size="lg" onClick={enroll} disabled={pending} className="self-start">
        {pending ? "Enrolling…" : "Enroll"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

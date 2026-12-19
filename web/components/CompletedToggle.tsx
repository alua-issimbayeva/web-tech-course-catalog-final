"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Circle, CircleCheck } from "lucide-react";
import { setLessonCompleted } from "@/app/courses/[id]/lessons/[lessonId]/actions";
import { Button } from "@/components/ui/button";

/** VID-07: the "Completed" toggle under a lesson. */
export function CompletedToggle({
  courseId,
  lessonId,
  initial,
}: {
  courseId: string;
  lessonId: number;
  initial: boolean;
}) {
  const router = useRouter();
  const [completed, setCompleted] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle() {
    setError(null);
    start(async () => {
      const result = await setLessonCompleted(courseId, lessonId, !completed);
      if (!result.ok) return setError(result.error);
      setCompleted(result.completed);
      // the marks in the lesson list are rendered on the server
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <Button
        variant={completed ? "secondary" : "outline"}
        aria-pressed={completed}
        onClick={toggle}
        disabled={pending}
        size="lg"
        className={`self-start ${completed ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : ""}`}
      >
        {completed ? <CircleCheck aria-hidden /> : <Circle aria-hidden />}
        {pending ? "Saving…" : completed ? "Completed" : "Mark as completed"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

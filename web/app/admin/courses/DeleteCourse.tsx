"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteCourse } from "./actions";

/** Deletion with confirmation; a course with enrollments is refused (409). */
export function DeleteCourse({ courseId, title }: { courseId: string; title: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function remove() {
    setError(null);
    start(async () => {
      const result = await deleteCourse(courseId);
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <ConfirmButton
        label="Delete"
        question={`Delete “${title}” with its lessons and videos?`}
        confirmLabel="Delete"
        pending={pending}
        pendingLabel="Deleting…"
        onConfirm={remove}
      />
      {error && (
        <p role="alert" className="max-w-xs text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

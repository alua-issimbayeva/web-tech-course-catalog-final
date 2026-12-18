"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteLesson } from "./actions";

export function DeleteLesson({
  courseId,
  lessonId,
  title,
}: {
  courseId: string;
  lessonId: number;
  title: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function remove() {
    setError(null);
    start(async () => {
      const result = await deleteLesson(courseId, lessonId);
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <ConfirmButton
        label="Delete"
        question={`Delete “${title}”, its video and progress marks?`}
        confirmLabel="Delete"
        pending={pending}
        pendingLabel="Deleting…"
        onConfirm={remove}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

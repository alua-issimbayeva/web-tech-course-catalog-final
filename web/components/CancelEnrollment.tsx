"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelEnrollment } from "@/app/courses/[id]/actions";
import { ConfirmButton } from "@/components/ConfirmButton";

/** FR-06 on "My courses": cancel with a confirmation, then the list is read again. */
export function CancelEnrollment({
  courseId,
  enrollmentId,
  title,
}: {
  courseId: string;
  enrollmentId: number;
  title: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function cancel() {
    setError(null);
    start(async () => {
      const result = await cancelEnrollment(courseId, enrollmentId);
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <ConfirmButton
        label="Cancel enrollment"
        question={`Cancel your enrollment in ${title}? Your progress is kept.`}
        confirmLabel="Yes, cancel"
        pending={pending}
        pendingLabel="Cancelling…"
        onConfirm={cancel}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

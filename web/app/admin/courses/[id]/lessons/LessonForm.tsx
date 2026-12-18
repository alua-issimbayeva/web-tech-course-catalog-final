"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import { checkVideoFile, uploadVideo, VIDEO_ACCEPT } from "@/lib/upload-video";
import { saveLesson } from "./actions";

export type LessonValues = {
  id: number;
  title: string;
  description: string;
  durationSeconds: number;
  position: number;
  isPreview: boolean;
};

type Props = {
  courseId: string;
  lesson?: LessonValues;
  maxMb: number;
};

const inputClass =
  "rounded-md border border-slate-300 px-3 py-2 focus-visible:outline-2 focus-visible:outline-blue-600 aria-invalid:border-red-600";

/**
 * VID-06: create or edit a lesson. The lesson is saved first; the chosen video goes
 * in a second request, so a refused file (413, 415) leaves a draft to upload again.
 */
export function LessonForm({ courseId, lesson, maxMb }: Props) {
  const router = useRouter();
  const editing = lesson !== undefined;
  const [stage, setStage] = useState<"idle" | "saving" | "uploading">("idle");
  const [progress, setProgress] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; kind: "error" | "done" } | null>(null);
  const listUrl = `/admin/courses/${encodeURIComponent(courseId)}/lessons`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const minutes = Number(form.get("minutes") || 0);
    const seconds = Number(form.get("seconds") || 0);
    const position = String(form.get("position") ?? "").trim();
    const file = form.get("video");
    const video = file instanceof File && file.size > 0 ? file : null;

    setErrors({});
    setMessage(null);
    const duration = minutes * 60 + seconds;
    if (duration < 1) return setErrors({ durationSeconds: "The lesson must last at least one second." });
    const fileProblem = video && checkVideoFile(video, maxMb);
    if (fileProblem) return setErrors({ video: fileProblem });

    setStage("saving");
    const saved = await saveLesson(courseId, lesson?.id ?? null, {
      title: String(form.get("title") ?? ""),
      description: String(form.get("description") ?? ""),
      durationSeconds: duration,
      position: position ? Number(position) : null,
      isPreview: form.get("isPreview") === "on",
    });
    if (!saved.ok) {
      setStage("idle");
      setErrors(saved.errors);
      if (saved.message) setMessage({ text: saved.message, kind: "error" });
      return;
    }

    if (video) {
      setStage("uploading");
      setProgress(0);
      const uploaded = await uploadVideo(saved.lessonId, video, maxMb, setProgress);
      if (!uploaded.ok) {
        setStage("idle");
        setMessage({
          text: `The lesson is saved as a draft, but the video was refused: ${uploaded.error} Use “Upload video” in the table.`,
          kind: "error",
        });
        router.refresh();
        return;
      }
    }
    setStage("idle");
    if (editing) {
      router.push(listUrl);
    } else {
      formElement.reset();
      setMessage({ text: video ? "The lesson is saved with its video." : "The lesson is saved as a draft.", kind: "done" });
    }
    router.refresh();
  }

  const busy = stage !== "idle";
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-lg border p-4"
      aria-labelledby="lesson-form-title"
      aria-busy={busy}
    >
      <h2 id="lesson-form-title" className="text-lg font-semibold">
        {editing ? `Edit “${lesson.title}”` : "New lesson"}
      </h2>
      <FormField
        name="title"
        label="Title"
        defaultValue={lesson?.title}
        required
        minLength={3}
        maxLength={120}
        error={errors.title}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="field-description" className="text-sm font-medium">
          Description
        </label>
        <textarea
          id="field-description"
          name="description"
          rows={3}
          maxLength={2000}
          defaultValue={lesson?.description}
          aria-invalid={errors.description ? true : undefined}
          className={inputClass}
        />
        {errors.description && (
          <p role="alert" className="text-sm text-red-700">
            {errors.description}
          </p>
        )}
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-4">
        <legend className="sr-only">Duration and order</legend>
        <FormField
          name="minutes"
          label="Minutes"
          type="number"
          min={0}
          max={360}
          defaultValue={lesson ? Math.floor(lesson.durationSeconds / 60) : undefined}
          error={errors.durationSeconds}
        />
        <FormField
          name="seconds"
          label="Seconds"
          type="number"
          min={0}
          max={59}
          defaultValue={lesson ? lesson.durationSeconds % 60 : undefined}
        />
        <FormField
          name="position"
          label="Order"
          type="number"
          min={1}
          defaultValue={lesson?.position}
          hint={editing ? undefined : "Empty: goes last."}
          error={errors.position}
        />
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
          <input type="checkbox" name="isPreview" defaultChecked={lesson?.isPreview} className="size-4" />
          Free preview
        </label>
      </fieldset>
      {!editing && (
        <FormField
          name="video"
          label="Video (optional)"
          type="file"
          accept={VIDEO_ACCEPT}
          hint={`MP4 or WebM, at most ${maxMb} MB. Without a video the lesson is a draft that only you see.`}
          error={errors.video}
        />
      )}
      {stage === "uploading" && (
        <div role="status" className="flex flex-col gap-1">
          <progress max={100} value={progress} aria-label="Upload progress" className="w-full" />
          <span className="text-sm text-slate-600">Uploading the video: {progress}%</span>
        </div>
      )}
      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={`text-sm ${message.kind === "error" ? "text-red-700" : "text-green-700"}`}
        >
          {message.text}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {stage === "saving" ? "Saving…" : stage === "uploading" ? "Uploading…" : editing ? "Save changes" : "Create lesson"}
        </Button>
        {editing && (
          <Link href={listUrl} className="self-center text-sm underline">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}

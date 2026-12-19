"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { checkVideoFile, uploadVideo, VIDEO_ACCEPT } from "@/lib/upload-video";

/** "Upload video" for a draft, "Replace video" for a lesson that has one. */
export function VideoUpload({
  lessonId,
  hasVideo,
  maxMb,
}: {
  lessonId: number;
  hasVideo: boolean;
  maxMb: number;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(file: File) {
    setError(null);
    const problem = checkVideoFile(file, maxMb);
    if (problem) return setError(problem);
    setProgress(0);
    const result = await uploadVideo(lessonId, file, maxMb, setProgress);
    setProgress(null);
    if (!result.ok) return setError(result.error);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        ref={input}
        id={id}
        type="file"
        accept={VIDEO_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label={hasVideo ? "Replace video" : "Upload video"}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ""; // the same file can be chosen again after an error
          if (file) void send(file);
        }}
      />
      <Button
        variant="outline"
        disabled={progress !== null}
        onClick={() => input.current?.click()}
      >
        {progress !== null ? "Uploading…" : hasVideo ? "Replace video" : "Upload video"}
      </Button>
      {progress !== null && (
        <p role="status" className="text-xs text-muted-foreground">
          Uploading: {progress}%
        </p>
      )}
      {error && (
        <p role="alert" className="max-w-xs text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

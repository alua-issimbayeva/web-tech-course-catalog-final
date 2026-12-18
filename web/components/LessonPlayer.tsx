"use client";

import { useState } from "react";

/**
 * VID-07: the browser's own player. The address is this site's Route Handler, which
 * adds the token on the server and passes Range on, so seeking works.
 */
export function LessonPlayer({ lessonId, title }: { lessonId: number; title: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        The video could not be loaded. Your session may have expired: reload the page, or sign
        in again.
      </p>
    );
  }
  return (
    <video
      controls
      preload="metadata"
      src={`/api/lessons/${lessonId}/video`}
      aria-label={`Video: ${title}`}
      onError={() => setFailed(true)}
      className="aspect-video w-full rounded-lg bg-black"
    >
      Your browser cannot play this video.
    </video>
  );
}

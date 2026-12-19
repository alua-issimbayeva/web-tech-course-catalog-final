"use client";

import { useEffect, useRef, useState } from "react";
import { saveLessonPosition } from "@/app/courses/[id]/lessons/[lessonId]/actions";

// the player reports its place no more often than this, and on every pause
const REPORT_EVERY_MS = 15_000;

type Props = {
  lessonId: number;
  title: string;
  /** The second to open at (resume where you left off). */
  startAt?: number;
  /** Save the place: only for a student enrolled in the course. */
  track?: boolean;
};

/**
 * VID-07: the browser's own player. The address is this site's Route Handler, which
 * adds the token on the server and passes Range on, so seeking works.
 */
export function LessonPlayer({ lessonId, title, startAt = 0, track = false }: Props) {
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const lastReport = useRef({ at: 0, second: -1 });

  function report(force: boolean) {
    const element = video.current;
    if (!track || !element) return;
    const second = Math.floor(element.currentTime);
    const now = Date.now();
    if (second === lastReport.current.second) return;
    if (!force && now - lastReport.current.at < REPORT_EVERY_MS) return;
    lastReport.current = { at: now, second };
    void saveLessonPosition(lessonId, second);
  }

  // leaving the page (another lesson, another page) saves the place too
  useEffect(() => {
    const element = video.current;
    return () => {
      if (!track || !element || element.currentTime === 0) return;
      const second = Math.floor(element.currentTime);
      if (second !== lastReport.current.second) void saveLessonPosition(lessonId, second);
    };
  }, [lessonId, track]);

  if (failed) {
    return (
      <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">
        The video could not be loaded. Your session may have expired: reload the page, or sign
        in again.
      </p>
    );
  }
  return (
    <video
      ref={video}
      controls
      preload="metadata"
      src={`/api/lessons/${lessonId}/video`}
      aria-label={`Video: ${title}`}
      onError={() => setFailed(true)}
      onLoadedMetadata={(event) => {
        const element = event.currentTarget;
        // open at the saved second, unless it is the very end of the clip
        if (startAt > 0 && startAt < element.duration - 1) element.currentTime = startAt;
        lastReport.current = { at: Date.now(), second: Math.floor(element.currentTime) };
      }}
      onTimeUpdate={() => report(false)}
      onPause={() => report(true)}
      className="aspect-video w-full rounded-2xl bg-black shadow-[0_30px_60px_-30px_oklch(0.2_0.1_268/0.7)] ring-1 ring-black/5"
    >
      Your browser cannot play this video.
    </video>
  );
}

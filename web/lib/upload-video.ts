// Browser side of the video upload (VID-06). The file goes to this site's Route
// Handler, which adds the token and streams it to the API: the JWT never reaches
// the browser. XMLHttpRequest rather than fetch, because it reports upload progress.

export type UploadResult = { ok: true } | { ok: false; error: string };

export const VIDEO_ACCEPT = "video/mp4,video/webm,.mp4,.webm";

/** Checks in the browser before sending; the API checks the file's bytes again. */
export function checkVideoFile(file: File, maxMb: number): string | null {
  if (!/\.(mp4|webm)$/i.test(file.name)) return "Choose an MP4 or WebM file.";
  if (file.size === 0) return "The file is empty.";
  if (file.size > maxMb * 1024 * 1024) return `The file is larger than ${maxMb} MB.`;
  return null;
}

export function uploadVideo(
  lessonId: number,
  file: File,
  maxMb: number,
  onProgress: (percent: number) => void,
): Promise<UploadResult> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/lessons/${lessonId}/video`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      const messages: Record<number, string> = {
        401: "Your session has expired: sign in again, then upload the file.",
        403: "Only the administrator can upload videos.",
        404: "This lesson no longer exists.",
        413: `The file is larger than ${maxMb} MB.`,
        415: "This is not an MP4 or WebM video.",
      };
      if (xhr.status >= 200 && xhr.status < 300) resolve({ ok: true });
      else resolve({ ok: false, error: messages[xhr.status] ?? "The upload failed. Try again." });
    };
    xhr.onerror = () => resolve({ ok: false, error: "The connection dropped. Try again." });
    xhr.send(file);
  });
}

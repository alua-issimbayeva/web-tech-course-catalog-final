"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

// UI-01: a failed request (for example, the API is stopped) shows a message and
// a way to try again, not a blank screen.
export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex max-w-xl flex-col items-start gap-3">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p>
        We could not load this page. The service may be temporarily unavailable. Please try
        again in a moment.
      </p>
      <Button onClick={() => retry()}>Retry</Button>
    </div>
  );
}

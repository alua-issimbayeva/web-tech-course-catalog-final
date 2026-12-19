"use client";

import { useEffect } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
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
    <div role="alert" className="surface mx-auto flex max-w-xl flex-col items-start gap-4 p-8">
      <span className="grid size-12 place-items-center rounded-2xl bg-amber-50 text-amber-600">
        <TriangleAlert aria-hidden className="size-6" strokeWidth={1.5} />
      </span>
      <h1 className="page-title text-3xl sm:text-4xl">Something went wrong</h1>
      <p className="text-muted-foreground">
        We could not load this page. The service may be temporarily unavailable. Please try
        again in a moment.
      </p>
      <Button size="lg" onClick={() => retry()}>
        <RotateCw aria-hidden />
        Retry
      </Button>
    </div>
  );
}

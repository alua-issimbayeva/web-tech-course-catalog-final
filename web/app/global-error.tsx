"use client";

// The last resort: an error in the root layout itself. It replaces the layout,
// so it renders its own <html> and <body>.
export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
        <div role="alert">
          <h1>Something went wrong</h1>
          <p>The service may be temporarily unavailable. Please try again in a moment.</p>
          <button type="button" onClick={() => retry()}>
            Retry
          </button>
        </div>
      </body>
    </html>
  );
}

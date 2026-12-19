/** The loading state of a page section (UI-01), used as a Suspense fallback. */
export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 py-8 text-muted-foreground">
      <span
        aria-hidden="true"
        className="size-5 animate-spin rounded-full border-2 border-primary/20 border-t-primary"
      />
      <span>{label}</span>
    </div>
  );
}

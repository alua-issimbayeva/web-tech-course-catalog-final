/** Lesson progress as a bar with its numbers, readable by a screen reader too. */
export function ProgressBar({
  percent,
  completed,
  total,
}: {
  percent: number;
  completed: number;
  total: number;
}) {
  const label = `${completed} of ${total} lessons completed`;
  return (
    <div className="flex flex-col gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2.5 w-full overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-linear-to-r from-primary to-[oklch(0.66_0.16_250)] transition-[width] duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="flex justify-between gap-3 text-sm text-muted-foreground">
        <span>{label}</span>
        <span className="font-medium text-primary tabular-nums">{percent}%</span>
      </p>
    </div>
  );
}

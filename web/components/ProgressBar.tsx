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
    <div className="flex flex-col gap-1">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div className="h-full rounded-full bg-green-600" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-sm text-slate-600">
        {label} · {percent}%
      </p>
    </div>
  );
}

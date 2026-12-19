"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

type Props = {
  level?: string;
  sort: string;
  electiveOnly: boolean;
};

const selectClass = "field min-w-44 cursor-pointer";

// A Client Component: it only changes the URL; the Server Component of the page
// reads the new search params and fetches the data again (FR-01).
export function CatalogFilters({ level, sort, electiveOnly }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function update(changes: Record<string, string | null>) {
    const params = new URLSearchParams();
    const current = { level: level ?? null, sort: sort === "popular" ? null : sort, elective: electiveOnly ? "1" : null };
    // any change of a filter starts again from page 1
    for (const [key, value] of Object.entries({ ...current, ...changes })) {
      if (value) params.set(key, value);
    }
    const search = params.toString();
    startTransition(() => router.push(search ? `${pathname}?${search}` : pathname));
  }

  return (
    <form
      className="flex flex-wrap items-end gap-4 rounded-2xl border border-border bg-card/80 p-4 backdrop-blur-sm sm:p-5"
      aria-busy={pending}
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="filter-level" className="eyebrow">
          Level
        </label>
        <select
          id="filter-level"
          className={selectClass}
          value={level ?? ""}
          onChange={(e) => update({ level: e.target.value || null })}
        >
          <option value="">Any level</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="filter-sort" className="eyebrow">
          Sort by
        </label>
        <select
          id="filter-sort"
          className={selectClass}
          value={sort}
          onChange={(e) => update({ sort: e.target.value === "popular" ? null : e.target.value })}
        >
          <option value="popular">Most popular</option>
          <option value="title">Title</option>
        </select>
      </div>
      <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm transition select-none hover:border-primary/40 has-checked:border-primary has-checked:bg-secondary has-checked:text-secondary-foreground has-focus-visible:ring-4 has-focus-visible:ring-primary/15">
        <input
          type="checkbox"
          className="size-4"
          checked={electiveOnly}
          onChange={(e) => update({ elective: e.target.checked ? "1" : null })}
        />
        Electives only
      </label>
      {pending && (
        <span className="flex items-center gap-2 py-2.5 text-sm text-muted-foreground">
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-primary/20 border-t-primary"
          />
          Updating…
        </span>
      )}
    </form>
  );
}

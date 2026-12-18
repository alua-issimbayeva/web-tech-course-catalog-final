"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import { saveCourse, type FormState } from "./actions";

export type CourseValues = {
  id: string;
  title: string;
  description: string;
  credits: number;
  level: string;
  isElective: boolean;
};

const inputClass =
  "rounded-md border border-slate-300 px-3 py-2 focus-visible:outline-2 focus-visible:outline-blue-600 aria-invalid:border-red-600";

/** Create a course, or edit one (its id never changes). */
export function CourseForm({ course }: { course?: CourseValues }) {
  const editing = course !== undefined;
  const [state, action, pending] = useActionState<FormState, FormData>(saveCourse, {
    ok: false,
    errors: {},
  });
  // after a refusal show what was typed; otherwise the stored course
  const value = (name: keyof CourseValues): string =>
    state.values?.[name] ?? (course ? String(course[name]) : "");
  const elective = state.values ? state.values.isElective === "on" : (course?.isElective ?? false);

  return (
    <form
      action={action}
      // a new key per result resets the uncontrolled inputs to the returned values
      key={JSON.stringify(state.values ?? course?.id ?? "new")}
      className="flex flex-col gap-4 rounded-lg border p-4"
      aria-labelledby="course-form-title"
    >
      <h2 id="course-form-title" className="text-lg font-semibold">
        {editing ? `Edit “${course.title}”` : "New course"}
      </h2>
      <input type="hidden" name="mode" value={editing ? "edit" : "create"} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          name="id"
          label="Id (part of the address)"
          defaultValue={value("id")}
          readOnly={editing}
          required
          maxLength={64}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          hint={editing ? "The id never changes." : "Lower-case letters, digits and hyphens."}
          error={state.errors.id}
        />
        <FormField
          name="title"
          label="Title"
          defaultValue={value("title")}
          required
          minLength={3}
          maxLength={120}
          error={state.errors.title}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="field-description" className="text-sm font-medium">
          Description
        </label>
        <textarea
          id="field-description"
          name="description"
          rows={4}
          maxLength={2000}
          defaultValue={value("description")}
          aria-invalid={state.errors.description ? true : undefined}
          aria-describedby={state.errors.description ? "field-description-error" : undefined}
          className={inputClass}
        />
        {state.errors.description && (
          <p id="field-description-error" role="alert" className="text-sm text-red-700">
            {state.errors.description}
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          name="credits"
          label="Credits"
          type="number"
          min={1}
          max={60}
          defaultValue={value("credits") || "3"}
          required
          error={state.errors.credits}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="field-level" className="text-sm font-medium">
            Level
          </label>
          <select
            id="field-level"
            name="level"
            defaultValue={value("level") || "beginner"}
            className={inputClass}
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
          {state.errors.level && (
            <p role="alert" className="text-sm text-red-700">
              {state.errors.level}
            </p>
          )}
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
          <input type="checkbox" name="isElective" defaultChecked={elective} className="size-4" />
          Elective
        </label>
      </div>
      {state.message && (
        <p role="alert" className="text-sm text-red-700">
          {state.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : editing ? "Save changes" : "Create course"}
        </Button>
        {editing && (
          <Link href="/admin/courses" className="self-center text-sm underline">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}

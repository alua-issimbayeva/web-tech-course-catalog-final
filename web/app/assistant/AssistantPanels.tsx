"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  ask,
  recommend,
  search,
  type AskState,
  type RecommendState,
  type SearchState,
  type Source,
} from "./actions";

// Everything the model wrote is rendered as plain text by React: no HTML, no
// Markdown, so an answer cannot inject markup (SEC-05).

function courseHref(courseId: string): string {
  return `/courses/${encodeURIComponent(courseId)}`;
}

type PanelProps = {
  id: string;
  title: string;
  description: string;
  name: string;
  label: string;
  placeholder: string;
  minLength: number;
  maxLength: number;
  button: string;
  pendingLabel: string;
  action: (form: FormData) => void;
  pending: boolean;
  value: string;
  error?: string;
  fieldError?: string;
  children: ReactNode;
};

/** One tool: a form that sends on the button or Enter, then its result below. */
function Panel(props: PanelProps) {
  const field = `${props.id}-${props.name}`;
  const hint = `${field}-hint`;
  const fieldError = `${field}-error`;
  return (
    <section aria-labelledby={`${props.id}-title`} className="flex flex-col gap-3 rounded-lg border p-4">
      <div>
        <h2 id={`${props.id}-title`} className="text-lg font-semibold">
          {props.title}
        </h2>
        <p className="text-sm text-slate-600">{props.description}</p>
      </div>
      <form action={props.action} className="flex flex-col gap-2">
        <label htmlFor={field} className="text-sm font-medium">
          {props.label}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={field}
            name={props.name}
            // the value survives the round trip, also without JavaScript
            defaultValue={props.value}
            key={props.value}
            required
            minLength={props.minLength}
            maxLength={props.maxLength}
            placeholder={props.placeholder}
            autoComplete="off"
            aria-invalid={props.fieldError ? true : undefined}
            aria-describedby={[hint, props.fieldError && fieldError].filter(Boolean).join(" ")}
            className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 focus-visible:outline-2 focus-visible:outline-blue-600 aria-invalid:border-red-600"
          />
          <Button type="submit" size="lg" disabled={props.pending} className="px-4">
            {props.pending ? props.pendingLabel : props.button}
          </Button>
        </div>
        <p id={hint} className="text-xs text-slate-600">
          {props.minLength}–{props.maxLength} characters.
        </p>
        {props.fieldError && (
          <p id={fieldError} className="sr-only">
            {props.fieldError}
          </p>
        )}
      </form>
      <div aria-live="polite" aria-busy={props.pending}>
        {props.pending ? (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-700">
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600"
            />
            {props.pendingLabel}
          </p>
        ) : props.error ? (
          <p role="alert" className="text-sm text-red-700">
            {props.error}
          </p>
        ) : (
          props.children
        )}
      </div>
    </section>
  );
}

function SourceList({ sources, label }: { sources: Source[]; label: string }) {
  return (
    <div>
      <h3 className="text-sm font-medium">{label}</h3>
      <ul className="mt-1 flex flex-col gap-1">
        {sources.map((source) => (
          <li key={source.courseId} className="flex flex-wrap items-baseline gap-2">
            <Link href={courseHref(source.courseId)} className="underline">
              {source.title}
            </Link>
            <span className="text-xs text-slate-600">similarity {source.score.toFixed(2)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Recommendations() {
  const [state, action, pending] = useActionState<RecommendState, FormData>(recommend, {
    status: "idle",
    value: "",
  });
  return (
    <Panel
      id="recommend"
      title="Recommendations"
      description="Describe what you want to learn; courses you already take are left out."
      name="interests"
      label="Your interests"
      placeholder="e.g. building web APIs in Python"
      minLength={3}
      maxLength={500}
      button="Recommend"
      pendingLabel="Choosing courses…"
      action={action}
      pending={pending}
      value={state.value}
      error={state.status === "error" ? state.error : undefined}
      fieldError={state.status === "error" ? state.fieldError : undefined}
    >
      {state.status === "done" && (
        <div className="flex flex-col gap-2">
          <ol className="flex flex-col gap-3">
            {state.items.map((item) => (
              <li key={item.courseId}>
                <Link href={courseHref(item.courseId)} className="font-medium underline">
                  {item.title}
                </Link>
                <p className="text-sm text-slate-700">{item.reason}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs text-slate-600">
            {state.mode === "mock" ? "Demo mode: no AI model was called." : `Model: ${state.model}`}
          </p>
        </div>
      )}
    </Panel>
  );
}

function Question() {
  const [state, action, pending] = useActionState<AskState, FormData>(ask, {
    status: "idle",
    value: "",
  });
  return (
    <Panel
      id="ask"
      title="Ask about the catalog"
      description="The answer is built only from courses in the catalog."
      name="question"
      label="Your question"
      placeholder="e.g. Which course covers Docker?"
      minLength={3}
      maxLength={500}
      button="Ask"
      pendingLabel="Looking for an answer…"
      action={action}
      pending={pending}
      value={state.value}
      error={state.status === "error" ? state.error : undefined}
      fieldError={state.status === "error" ? state.fieldError : undefined}
    >
      {state.status === "done" && (
        <div className="flex flex-col gap-3">
          <p className="whitespace-pre-line">{state.answer}</p>
          {state.sources.length > 0 && <SourceList sources={state.sources} label="Sources" />}
        </div>
      )}
    </Panel>
  );
}

function Search() {
  const [state, action, pending] = useActionState<SearchState, FormData>(search, {
    status: "idle",
    value: "",
  });
  return (
    <Panel
      id="search"
      title="Search by meaning"
      description="Finds courses by what they are about, not only by exact words."
      name="q"
      label="Search"
      placeholder="e.g. containers and deployment"
      minLength={2}
      maxLength={200}
      button="Search"
      pendingLabel="Searching…"
      action={action}
      pending={pending}
      value={state.value}
      error={state.status === "error" ? state.error : undefined}
      fieldError={state.status === "error" ? state.fieldError : undefined}
    >
      {state.status === "done" &&
        (state.results.length === 0 ? (
          <p className="text-sm">Nothing in the catalog is close enough to this query.</p>
        ) : (
          <SourceList sources={state.results} label={`Found ${state.results.length}`} />
        ))}
    </Panel>
  );
}

export function AssistantPanels() {
  return (
    <div className="flex flex-col gap-6">
      <Recommendations />
      <Question />
      <Search />
    </div>
  );
}
